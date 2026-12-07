import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage, RecordingCommand } from '../domain/messages'
import {
  activeOnTab,
  isActive,
  isRecorded,
  type Recording,
  recordBlockedReason,
  recordingName,
} from '../domain/recording'
import { deleteRecording, listRecordings, putRecording } from '../storage/db'
import { readFocusModeState } from '../storage/focus-mode'
import { readRecordingSettings } from '../storage/recording-settings'
import { engageFocusMode, forgetPendingRestore, releaseFocusMode } from './focus-mode'
import { createSnapshots } from './snapshots'

/** A resumed Recording whose panel has not reconnected by then is stopped (SOURCE.md §11.1). */
export const PANEL_RECONNECT_GRACE_MS = 15_000

/**
 * The Recording lifecycle: resuming after a worker restart, Start, Stop, auto-stop, delete,
 * tagging requests, Snapshots, and Focus Mode with its Pending Restore badge.
 */
export function createRecordings(deps: {
  /** Sends a message to every open panel. */
  tellAll: (message: BackgroundMessage) => void
  /** Whether the tab has an open panel. */
  isMonitored: (tabId: number) => boolean
  /** The Page Visit a tab was on at a time; handed to Snapshots. */
  visitAt: Parameters<typeof createSnapshots>[0]
}) {
  // Recordings this worker started or resumed, so a request sent before Stop that completes later is still tagged.
  const recordings: Recording[] = []
  const snapshots = createSnapshots(
    deps.visitAt,
    ({ id, recordingId }) => deps.tellAll({ type: 'SNAPSHOT_SAVED', id, recordingId }),
    (id, snapshotsUnavailable) => {
      const at = recordings.findIndex((recording) => recording.id === id)
      if (at < 0) return
      recordings[at] = { ...recordings[at], snapshotsUnavailable }
      putRecording(recordings[at]).then(
        () => deps.tellAll({ type: 'RECORDING_CHANGED', id }),
        (err) => console.error('saving why Snapshots stopped failed', err),
      )
    },
  )
  const workerStartedAt = Date.now()
  // A restarted worker resumes open Recordings whose tab still exists (SOURCE.md §11.1).
  const restored = listRecordings()
    .then((stored) =>
      Promise.all(
        stored.filter(isActive).map(async (recording) => {
          recordings.push(recording)
          const tabExists = await chrome.tabs.get(recording.tabId).then(
            () => true,
            () => false,
          )
          if (!tabExists) return autoStop(recording.tabId, workerStartedAt)
          snapshots.start(recording, true)
          setTimeout(() => {
            if (!deps.isMonitored(recording.tabId)) autoStop(recording.tabId)
          }, PANEL_RECONNECT_GRACE_MS)
        }),
      ),
    )
    .catch((err) => console.error('resuming Recordings failed', err))
  // Engaging and releasing run one at a time, in the order Recordings start and stop.
  let focusModeQueue: Promise<unknown> = Promise.resolve()
  const focusMode = <T>(change: () => Promise<T>): Promise<T> => {
    const next = focusModeQueue.then(change).finally(showPendingRestore)
    focusModeQueue = next
    return next
  }
  const live = () => recordings.some(isActive)
  /** The toolbar badge says "!" while a Pending Restore exists (#9). */
  async function showPendingRestore() {
    try {
      const { disabledExtensionIds } = await readFocusModeState()
      const pending = !live() && disabledExtensionIds.length > 0
      await chrome.action.setBadgeText({ text: pending ? '!' : '' })
    } catch (err) {
      console.error('updating the badge failed', err)
    }
  }
  // A Pending Restore exists only while no Recording is live; checked when its turn comes.
  const restoreUnlessLive = () =>
    focusMode(async () => {
      if (!live()) await releaseFocusMode()
    })
  void restored.then(restoreUnlessLive)
  const activeOnOtherTab = (tabId: number) => (recording: Recording) =>
    isActive(recording) && recording.tabId !== tabId
  const tagged = (request: CapturedRequest): CapturedRequest => {
    const recording = recordings.find((recording) => isRecorded(recording, request))
    return recording ? { ...request, recordingId: recording.id } : request
  }
  // Start, Stop and auto-stop run one at a time, so each sees the last one's result.
  let recordingQueue: Promise<unknown> = restored
  const queueRecording = <T>(change: () => Promise<T>): Promise<T> => {
    const next = recordingQueue.then(change)
    recordingQueue = next.catch(() => {})
    return next
  }
  async function startRecording(
    tabId: number,
    tellFocusMode: (message: BackgroundMessage) => void,
  ) {
    if (recordings.some(activeOnTab(tabId))) throw new Error('this tab is already recording')
    const { url } = await chrome.tabs.get(tabId)
    const blocked = recordBlockedReason(url)
    if (blocked || !url) throw new Error(blocked)
    // Read once at Start (SOURCE §11.3); a resumed Recording keeps what it was started with.
    const { snapshots: snapshotsOn } = await readRecordingSettings().catch((err) => {
      console.error('reading Record Snapshots failed', err)
      return { snapshots: false }
    })
    const startedAt = Date.now()
    const recording: Recording = {
      id: crypto.randomUUID(),
      tabId,
      url,
      name: recordingName(url, startedAt),
      startedAt,
      ...(snapshotsOn && { snapshots: true }),
    }
    await putRecording(recording)
    recordings.push(recording)
    snapshots.start(recording)
    if (!recordings.some(activeOnOtherTab(tabId)))
      void focusMode(engageFocusMode).then(
        (summary) => summary && tellFocusMode({ type: 'FOCUS_MODE_ENGAGED', ...summary }),
      )
    return recording.id
  }
  async function stopRecording(tabId: number, stoppedAt = Date.now()) {
    const at = recordings.findIndex(activeOnTab(tabId))
    if (at < 0) throw new Error('this tab is not recording')
    // Marked before the write, so a second stop of the same tab (panel and tab closing together) finds nothing.
    const stopped = { ...recordings[at], stoppedAt }
    recordings[at] = stopped
    snapshots.stop(tabId)
    if (!live()) void restoreUnlessLive()
    await putRecording(stopped)
    return stopped.id
  }
  /** Stops the tab's active Recording, if any, without an asking panel. */
  function autoStop(tabId: number, stoppedAt = Date.now()) {
    queueRecording(async () =>
      recordings.some(activeOnTab(tabId)) ? stopRecording(tabId, stoppedAt) : undefined,
    ).then(
      (id) => id && deps.tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => console.error('auto-stopping a Recording failed', err),
    )
  }
  async function removeRecording(id: string) {
    await restored
    if (recordings.some((recording) => recording.id === id && isActive(recording)))
      throw new Error('stop the Recording before deleting it')
    await deleteRecording(id)
    // A late-completing request must not be tagged with a Recording that is gone.
    const at = recordings.findIndex((recording) => recording.id === id)
    if (at >= 0) recordings.splice(at, 1)
  }

  return {
    /** Resolves once Recordings left open by a previous worker are resumed or stopped. */
    restored,
    /** The Snapshot taker, fed request and Route events. */
    snapshots,
    /** Adds `recordingId` to a request sent during a Recording. */
    tagged,
    /** Runs a Start or Stop in the Recording queue; resolves with the Recording's id. */
    run: (
      command: RecordingCommand,
      tabId: number,
      tellFocusMode: (message: BackgroundMessage) => void,
    ) =>
      queueRecording(() =>
        command === 'START_RECORDING' ? startRecording(tabId, tellFocusMode) : stopRecording(tabId),
      ),
    /** Stops the tab's active Recording, if any, without an asking panel. */
    autoStop,
    /** Deletes a stopped Recording. */
    remove: removeRecording,
    /** Releases Focus Mode, in its queue, unless a Recording is live. */
    restoreUnlessLive,
    /** Drops extensions from the Pending Restore, in Focus Mode's queue (ADR-0004). */
    forgetPendingRestore: (ids: string[]) => focusMode(() => forgetPendingRestore(ids)),
  }
}
