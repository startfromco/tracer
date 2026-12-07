import type { CapturedRequest } from '../domain/captured-request'
import { addConsoleEntry, type ConsoleBuffer, EMPTY_CONSOLE } from '../domain/console'
import { createCorrelator } from '../domain/correlator'
import { manualPaste } from '../domain/manual-paste'
import { firstMatch } from '../domain/match'
import {
  type BackgroundMessage,
  isSaveManualPaste,
  type PanelMessage,
  type RecordingCommand,
  tabIdFromPortName,
} from '../domain/messages'
import {
  isConsoleObserved,
  isPageRequestObserved,
  isRouteChanged,
  REQUEST_BODY_LIMIT,
  type TabMonitoringMessage,
} from '../domain/page-messages'
import { addLanding, type PageLanding, visitAt } from '../domain/page-visits'
import {
  activeOnTab,
  isActive,
  isRecorded,
  type Recording,
  recordBlockedReason,
  recordingName,
} from '../domain/recording'
import bridgePath from '../page/bridge.ts?script'
import pageHookPath from '../page/page-hook.ts?script'
import {
  deleteHistory,
  deleteRecording,
  listRecordings,
  putCapturedRequest,
  putRecording,
} from '../storage/db'
import { readFocusModeState } from '../storage/focus-mode'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'
import { readPageLandings, writePageLandings } from '../storage/page-tracker'
import { readRecordingSettings } from '../storage/recording-settings'
import { engageFocusMode, forgetPendingRestore, releaseFocusMode } from './focus-mode'
import { createSnapshots } from './snapshots'

const PANEL_PATH = 'src/sidepanel/index.html'

/** A resumed Recording whose panel has not reconnected by then is stopped (SOURCE.md §11.1). */
export const PANEL_RECONNECT_GRACE_MS = 15_000

/** An In-flight Request not completed by then is dropped (SOURCE.md §5.4). */
export const IN_FLIGHT_EXPIRY_MS = 15_000

const PAGE_SCRIPTS = [
  { id: 'tracer-page-hook', js: [pageHookPath], world: 'MAIN' },
  { id: 'tracer-bridge', js: [bridgePath], world: 'ISOLATED' },
] as const

/** Registers every listener synchronously, so a restarted service worker still hears its wake-up event. */
export function startBackground(): void {
  const monitored = new Map<number, Set<chrome.runtime.Port>>()
  let patterns: string[] = []
  let patternsChanged = false
  onActivePatternsChanged((next) => {
    patterns = next
    patternsChanged = true
    for (const { request } of inFlight.values())
      if (!firstMatch(request.url, patterns)) untrack(request)
  })
  readActivePatterns().then((initial) => {
    if (!patternsChanged) patterns = initial
  })

  // Page Visit landings (SOURCE §10.1): changes chain on the read, so each write sees the last.
  let landings: Promise<PageLanding[]> = readPageLandings().catch(() => [])
  const updateLandings = (change: (current: PageLanding[]) => PageLanding[]) => {
    landings = landings.then(async (current) => {
      const next = change(current)
      await writePageLandings(next).catch((err) => console.error('saving landings failed', err))
      return next
    })
  }
  const land = (tabId: number, url: string, at: number) =>
    updateLandings((current) => addLanding(current, { tabId, url, at }, () => crypto.randomUUID()))

  const disableGlobally = () => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
    chrome.sidePanel.setOptions({ enabled: false })
  }
  chrome.runtime.onInstalled.addListener(disableGlobally)
  chrome.runtime.onStartup.addListener(disableGlobally)

  chrome.action.onClicked.addListener((tab) => {
    if (tab.id === undefined) return
    // open() must run in this turn to keep the user gesture; awaiting setOptions loses it (#4).
    chrome.sidePanel.setOptions({
      tabId: tab.id,
      path: `${PANEL_PATH}?tabId=${tab.id}`,
      enabled: true,
    })
    chrome.sidePanel
      .open({ tabId: tab.id })
      .catch((err) => console.error('sidePanel.open failed', err))
  })

  // Console Entries live only here, per tab, never in IndexedDB (SOURCE §13.2).
  const consoles = new Map<number, ConsoleBuffer>()
  const consoleListed = (tabId: number): BackgroundMessage => ({
    type: 'CONSOLE_LISTED',
    ...(consoles.get(tabId) ?? EMPTY_CONSOLE),
  })

  // Timers are looked up per call so tests can swap in fake time after start.
  const correlator = createCorrelator(
    save,
    {
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (handle) => clearTimeout(handle),
    },
    track,
  )

  // In-flight Requests live only here, never in IndexedDB (SOURCE.md §5.4).
  const inFlight = new Map<
    string,
    { request: CapturedRequest; expiry: ReturnType<typeof setTimeout> }
  >()
  const tell = (tabId: number, message: BackgroundMessage) => {
    for (const port of monitored.get(tabId) ?? []) port.postMessage(message)
  }
  const tellAll = (message: BackgroundMessage) => {
    for (const ports of monitored.values()) for (const port of ports) port.postMessage(message)
  }
  /** Answers the asking panel, unless it closed meanwhile. */
  const replyIfOpen = (port: chrome.runtime.Port, tabId: number, message: BackgroundMessage) => {
    if (monitored.get(tabId)?.has(port)) port.postMessage(message)
  }
  const inFlightChanged = (tabId: number): BackgroundMessage => ({
    type: 'IN_FLIGHT_CHANGED',
    requests: [...inFlight.values()]
      .map(({ request }) => tagged(request))
      .filter((request) => request.tabId === tabId),
  })
  function track(request: CapturedRequest) {
    const expiry =
      inFlight.get(request.id)?.expiry ?? setTimeout(() => untrack(request), IN_FLIGHT_EXPIRY_MS)
    inFlight.set(request.id, { request, expiry })
    tell(request.tabId, inFlightChanged(request.tabId))
  }
  function untrack(request: CapturedRequest) {
    const entry = inFlight.get(request.id)
    if (!entry) return
    clearTimeout(entry.expiry)
    inFlight.delete(request.id)
    tell(request.tabId, inFlightChanged(request.tabId))
  }

  const onBeforeRequest = (details: chrome.webRequest.OnBeforeRequestDetails): undefined => {
    if (!monitored.has(details.tabId)) return
    if (details.type === 'main_frame') land(details.tabId, details.url, details.timeStamp)
    snapshots.requestStarted(details.tabId, details.requestId)
    const matchedPattern = firstMatch(details.url, patterns)
    if (!matchedPattern) return
    correlator.webRequestStarted({
      requestId: details.requestId,
      tabId: details.tabId,
      method: details.method,
      url: details.url,
      sentAt: details.timeStamp,
      matchedPattern,
      resourceType: details.type,
      initiator: details.initiator,
      requestBody: bodyText(details.requestBody),
    })
  }
  const onSendHeaders = (details: chrome.webRequest.OnSendHeadersDetails) =>
    correlator.webRequestHeaders(details.requestId, details.requestHeaders ?? [])
  const onCompleted = (details: chrome.webRequest.OnCompletedDetails) => {
    snapshots.requestEnded(details.tabId, details.requestId)
    correlator.webRequestSettled(details.requestId, {
      statusCode: details.statusCode,
      statusLine: details.statusLine,
      responseHeaders: details.responseHeaders,
    })
  }
  const onErrorOccurred = (details: chrome.webRequest.OnErrorOccurredDetails) => {
    snapshots.requestEnded(details.tabId, details.requestId)
    correlator.webRequestSettled(details.requestId, { error: details.error })
  }

  async function save(request: CapturedRequest) {
    // Its pattern was removed while it was in flight.
    if (!firstMatch(request.url, patterns)) return untrack(request)
    try {
      await restored // so a request captured after a resume is tagged
      // Iframe requests share the tab id, so they land in the top-level Page Visit too.
      const page = visitAt(await landings, request.tabId, request.sentAt)
      await putCapturedRequest(tagged(page ? { ...request, page } : request))
    } catch (err) {
      console.error('saving a Captured Request failed', err)
      return untrack(request)
    }
    // Every panel lists every tab's history. Announced before the in-flight copy goes, so a panel swaps it in place.
    tellAll({ type: 'REQUEST_CAPTURED', id: request.id })
    untrack(request)
  }
  // Recordings this worker started or resumed, so a request sent before Stop that completes later is still tagged.
  const recordings: Recording[] = []
  const snapshots = createSnapshots(
    async (tabId, at) => visitAt(await landings, tabId, at),
    ({ id, recordingId }) => tellAll({ type: 'SNAPSHOT_SAVED', id, recordingId }),
    (id, snapshotsUnavailable) => {
      const at = recordings.findIndex((recording) => recording.id === id)
      if (at < 0) return
      recordings[at] = { ...recordings[at], snapshotsUnavailable }
      putRecording(recordings[at]).then(
        () => tellAll({ type: 'RECORDING_CHANGED', id }),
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
            if (!monitored.has(recording.tabId)) autoStop(recording.tabId)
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
      (id) => id && tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => console.error('auto-stopping a Recording failed', err),
    )
  }
  chrome.tabs.onRemoved.addListener((tabId) => autoStop(tabId))
  async function removeRecording(id: string) {
    await restored
    if (recordings.some((recording) => recording.id === id && isActive(recording)))
      throw new Error('stop the Recording before deleting it')
    await deleteRecording(id)
    // A late-completing request must not be tagged with a Recording that is gone.
    const at = recordings.findIndex((recording) => recording.id === id)
    if (at >= 0) recordings.splice(at, 1)
  }
  function runRecordingCommand(
    port: chrome.runtime.Port,
    tabId: number,
    command: RecordingCommand,
  ) {
    const run =
      command === 'START_RECORDING'
        ? (tabId: number) => startRecording(tabId, (message) => replyIfOpen(port, tabId, message))
        : stopRecording
    queueRecording(() => run(tabId)).then(
      (id) => tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => {
        console.error(`${command} failed`, err)
        replyIfOpen(port, tabId, { type: 'RECORDING_FAILED', command })
      },
    )
  }
  async function saveManualPaste(port: chrome.runtime.Port, tabId: number, text: string) {
    const request = manualPaste(text, { id: crypto.randomUUID(), tabId, sentAt: Date.now() })
    const reply = (message: BackgroundMessage) => replyIfOpen(port, tabId, message)
    try {
      await putCapturedRequest(request)
    } catch (err) {
      console.error('saving a Manual Paste failed', err)
      return reply({ type: 'MANUAL_PASTE_FAILED' })
    }
    tellAll({ type: 'REQUEST_CAPTURED', id: request.id })
    reply({ type: 'MANUAL_PASTE_SAVED', id: request.id })
  }

  // No `types` in the filter: every resource type and method is observed.
  const ALL = { urls: ['<all_urls>'] }
  function observeWebRequests() {
    chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, ALL, ['requestBody'])
    chrome.webRequest.onSendHeaders.addListener(onSendHeaders, ALL, [
      'requestHeaders',
      'extraHeaders',
    ])
    chrome.webRequest.onCompleted.addListener(onCompleted, ALL, ['responseHeaders', 'extraHeaders'])
    chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, ALL)
  }
  function stopObservingWebRequests() {
    chrome.webRequest.onBeforeRequest.removeListener(onBeforeRequest)
    chrome.webRequest.onSendHeaders.removeListener(onSendHeaders)
    chrome.webRequest.onCompleted.removeListener(onCompleted)
    chrome.webRequest.onErrorOccurred.removeListener(onErrorOccurred)
    // Their completion events will never arrive.
    correlator.clear()
    for (const { expiry } of inFlight.values()) clearTimeout(expiry)
    inFlight.clear()
  }

  // Serialised so an unregister never races a register of the same ids.
  let pageScripts = Promise.resolve()
  const queuePageScripts = (change: () => Promise<void>) => {
    pageScripts = pageScripts.then(change).catch((err) => console.error('page scripts', err))
  }

  chrome.runtime.onConnect.addListener((port) => {
    const tabId = tabIdFromPortName(port.name)
    if (tabId === undefined) return
    if (!isExtensionPage(port.sender)) return port.disconnect()
    void restored.then(restoreUnlessLive)
    if (monitored.size === 0) {
      observeWebRequests()
      queuePageScripts(() =>
        chrome.scripting.registerContentScripts(
          PAGE_SCRIPTS.map((script) => ({
            ...script,
            js: [...script.js],
            matches: ['<all_urls>'],
            allFrames: true,
            matchOriginAsFallback: true,
            runAt: 'document_start',
            persistAcrossSessions: false,
          })),
        ),
      )
    }
    if (!monitored.has(tabId)) void startMonitoringTab(tabId)
    monitored.set(tabId, (monitored.get(tabId) ?? new Set()).add(port))
    port.onMessage.addListener((message: PanelMessage) => {
      switch (message.type) {
        case 'PING':
          // Its arrival alone keeps the worker awake.
          break
        case 'LIST_IN_FLIGHT':
          port.postMessage(inFlightChanged(tabId))
          break
        case 'LIST_CONSOLE':
          port.postMessage(consoleListed(tabId))
          break
        case 'CLEAR_CONSOLE': {
          consoles.delete(tabId)
          tell(tabId, consoleListed(tabId))
          break
        }
        case 'DELETE_CAPTURED_REQUESTS':
          deleteHistory().then(
            (ids) => tellAll({ type: 'REQUESTS_DELETED', ids }),
            (err) => {
              console.error('clearing the history failed', err)
              replyIfOpen(port, tabId, { type: 'DELETE_FAILED' })
            },
          )
          break
        case 'DELETE_RECORDING':
          removeRecording(message.id).then(
            () => tellAll({ type: 'RECORDING_CHANGED', id: message.id }),
            (err) => {
              console.error('deleting a Recording failed', err)
              replyIfOpen(port, tabId, { type: 'DELETE_FAILED', recordingId: message.id })
            },
          )
          break
        case 'FORGET_PENDING_RESTORE':
          void focusMode(() => forgetPendingRestore(message.ids))
          break
        case 'SAVE_MANUAL_PASTE':
          if (isSaveManualPaste(message)) void saveManualPaste(port, tabId, message.text)
          break
        case 'START_RECORDING':
        case 'STOP_RECORDING':
          runRecordingCommand(port, tabId, message.type)
          break
        default:
          // A new PanelMessage type fails to compile here until it is handled.
          message satisfies never
      }
    })
    port.onDisconnect.addListener(() => {
      const ports = monitored.get(tabId)
      ports?.delete(port)
      if (ports?.size === 0) {
        monitored.delete(tabId)
        consoles.delete(tabId)
        autoStop(tabId)
        updateLandings((current) => current.filter((landing) => landing.tabId !== tabId))
        tellTab(tabId, { type: 'TAB_MONITORING_STOPPED' })
      }
      if (monitored.size === 0) {
        stopObservingWebRequests()
        queuePageScripts(() =>
          chrome.scripting.unregisterContentScripts({ ids: PAGE_SCRIPTS.map(({ id }) => id) }),
        )
      }
    })
  })

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const tabId = sender.tab?.id
    if (sender.id !== chrome.runtime.id || tabId === undefined) return
    if (message?.type === 'IS_TAB_MONITORED') sendResponse(monitored.has(tabId))
    else if (monitored.has(tabId) && sender.frameId === 0 && isRouteChanged(message)) {
      land(tabId, message.url, message.at)
      snapshots.routeChanged(tabId, message.url, message.at)
    } else if (monitored.has(tabId) && isConsoleObserved(message)) {
      const { type: _, ...entry } = message
      const buffer = addConsoleEntry(consoles.get(tabId) ?? EMPTY_CONSOLE, {
        ...entry,
        id: crypto.randomUUID(),
      })
      consoles.set(tabId, buffer)
      const added = buffer.entries.at(-1)
      if (added)
        tell(tabId, { type: 'CONSOLE_ENTRY_ADDED', entry: added, truncated: buffer.truncated })
    } else if (monitored.has(tabId) && isPageRequestObserved(message)) {
      // The page-hook filters too, but it runs in the page and is not trusted.
      const matchedPattern = firstMatch(message.url, patterns)
      if (matchedPattern) correlator.pageObserved(tabId, message, matchedPattern)
    }
  })
}

/** Hooks documents already open in the tab (registration covers only new ones), then wakes their bridges. */
async function startMonitoringTab(tabId: number) {
  // Restricted pages (chrome://, the Web Store) reject injection; that is expected.
  for (const { js, world } of PAGE_SCRIPTS) {
    await chrome.scripting
      .executeScript({
        target: { tabId, allFrames: true },
        files: [...js],
        world,
        injectImmediately: true,
      })
      .catch(() => {})
  }
  tellTab(tabId, { type: 'TAB_MONITORING_STARTED' })
}

function tellTab(tabId: number, message: TabMonitoringMessage) {
  chrome.tabs.sendMessage(tabId, message).catch(() => {})
}

// A content script of this extension shares its id but reports the page's URL.
function isExtensionPage(sender: chrome.runtime.MessageSender | undefined): boolean {
  return sender?.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''))
}

function bodyText(body: chrome.webRequest.OnBeforeRequestDetails['requestBody']) {
  if (body?.formData) {
    const fields = Object.entries(body.formData).flatMap(([key, values]) =>
      values.map((value) => [
        key,
        typeof value === 'string' ? value : new TextDecoder().decode(value),
      ]),
    )
    return new URLSearchParams(fields).toString()
  }
  // Parts given as a `file` path have no bytes to read.
  const parts = (body?.raw ?? []).flatMap((part) =>
    part.bytes ? [new Uint8Array(part.bytes)] : [],
  )
  if (parts.length === 0) return undefined
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return new TextDecoder().decode(bytes.subarray(0, REQUEST_BODY_LIMIT))
}
