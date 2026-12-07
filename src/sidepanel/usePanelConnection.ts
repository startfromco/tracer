import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { CapturedRequest } from '../domain/captured-request'
import { type ConsoleBuffer, EMPTY_CONSOLE, mergeConsoleEntry } from '../domain/console'
import { focusModeMessage } from '../domain/focus-mode'
import {
  type BackgroundMessage,
  monitorPortName,
  type PanelMessage,
  PING_INTERVAL_MS,
  type RecordingCommand,
} from '../domain/messages'
import type { Recording } from '../domain/recording'
import type { SnapshotRef } from '../domain/snapshot'
import {
  getCapturedRequest,
  getRecording,
  listCapturedRequests,
  listRecordedRequests,
  listRecordings,
  listSnapshotRefs,
} from '../storage/db'

/** `saved` with `request` put in Sent Time order, replacing any earlier copy. */
const withSaved = (saved: CapturedRequest[], request: CapturedRequest) =>
  [...saved.filter((row) => row.id !== request.id), request].sort((a, b) => b.sentAt - a.sentAt)

/** The panel's link to the background: the stored history, live updates over the port, and commands back. */
export function usePanelConnection(tabId: number, onHistoryCleared: () => void) {
  const [saved, setSaved] = useState<CapturedRequest[]>([])
  const [inFlight, setInFlight] = useState<CapturedRequest[]>([])
  const port = useRef<chrome.runtime.Port>(undefined)
  // Settles the save in progress when the background replies.
  const pasteReply = useRef<(message: BackgroundMessage) => void>(undefined)
  const [recordings, setRecordings] = useState<Recording[]>([])
  // Every request saved into a Recording.
  const [recorded, setRecorded] = useState<CapturedRequest[]>([])
  // Re-read on SNAPSHOT_SAVED; IndexedDB hands back Blob handles without reading the PNGs.
  const [snapshots, setSnapshots] = useState<SnapshotRef[]>([])
  // The lists say they are empty only once the history has loaded.
  const [loaded, setLoaded] = useState(false)
  const [fault, setFault] = useState<'history' | 'connection'>()
  const [failedCommand, setFailedCommand] = useState<RecordingCommand>()
  const [consoleBuffer, setConsoleBuffer] = useState<ConsoleBuffer>(EMPTY_CONSOLE)

  useEffect(() => {
    const handle = async (message: BackgroundMessage) => {
      switch (message.type) {
        case 'IN_FLIGHT_CHANGED':
          setInFlight(message.requests)
          break
        case 'IN_FLIGHT_UPSERTED':
          setInFlight((current) => [
            ...current.filter(({ id }) => id !== message.request.id),
            message.request,
          ])
          break
        case 'IN_FLIGHT_REMOVED':
          setInFlight((current) => current.filter(({ id }) => id !== message.id))
          break
        case 'DELETE_FAILED':
          toast.error(
            message.recordingId ? "Couldn't delete the recording" : "Couldn't clear the history",
          )
          break
        case 'REQUESTS_DELETED': {
          const gone = new Set(message.ids)
          setSaved((current) => current.filter((request) => !gone.has(request.id)))
          // Clear history clears every request pin (#38), not just the deleted ones.
          onHistoryCleared()
          break
        }
        case 'MANUAL_PASTE_SAVED':
        case 'MANUAL_PASTE_FAILED':
          pasteReply.current?.(message)
          break
        case 'REQUEST_CAPTURED': {
          const request = await getCapturedRequest(message.id)
          if (!request) return
          if (request.recordingId === undefined) setSaved((current) => withSaved(current, request))
          else setRecorded((current) => withSaved(current, request))
          break
        }
        case 'RECORDING_CHANGED': {
          const recording = await getRecording(message.id)
          // A Recording that is gone was deleted, with everything in it.
          const kept = <T extends { recordingId?: string }>(items: T[]) =>
            items.filter(({ recordingId }) => recordingId !== message.id)
          if (!recording) {
            setRecorded(kept)
            setSnapshots(kept)
          }
          setRecordings((current) =>
            [
              ...current.filter(({ id }) => id !== message.id),
              ...(recording ? [recording] : []),
            ].sort((a, b) => b.startedAt - a.startedAt),
          )
          break
        }
        case 'RECORDING_FAILED':
          setFailedCommand(message.command)
          break
        case 'SNAPSHOT_SAVED':
          setSnapshots(await listSnapshotRefs())
          break
        case 'FOCUS_MODE_ENGAGED': {
          const text = focusModeMessage(message)
          if (message.failed.length > 0) toast.warning(text)
          else toast(text)
          break
        }
        case 'CONSOLE_LISTED':
          setConsoleBuffer(message)
          break
        case 'CONSOLE_ENTRY_ADDED': {
          const { entry, truncated } = message
          setConsoleBuffer((buffer) => mergeConsoleEntry(buffer, entry, truncated))
          break
        }
        default:
          // A new BackgroundMessage type fails to compile here until it is handled.
          message satisfies never
      }
    }
    // Reads and messages that settle after cleanup must not set state on an unmounted panel.
    let live = true
    const whileLive =
      <T>(set: (value: T) => void) =>
      (value: T) => {
        if (live) set(value)
      }
    // In arrival order, after the history loads, so a saved record replaces its in-flight copy before that copy is dropped.
    let queue = Promise.all([
      listCapturedRequests().then(
        whileLive((history: CapturedRequest[]) =>
          setSaved((current) => current.reduce(withSaved, history)),
        ),
      ),
      listRecordings().then(whileLive(setRecordings)),
      listRecordedRequests().then(
        whileLive((stored: CapturedRequest[]) =>
          setRecorded((current) => current.reduce(withSaved, stored)),
        ),
      ),
      listSnapshotRefs().then(whileLive(setSnapshots)),
    ])
      .then(whileLive(() => setLoaded(true)))
      .catch((err) => {
        console.error('reading the history failed', err)
        if (live) setFault('history')
      })
    const onMessage = (message: BackgroundMessage) => {
      queue = queue
        .then(() => (live ? handle(message) : undefined))
        .catch((err) => console.error('panel message failed', err))
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      try {
        // The old port took any unanswered paste with it.
        pasteReply.current?.({ type: 'MANUAL_PASTE_FAILED' })
        const next = chrome.runtime.connect({ name: monitorPortName(tabId) })
        port.current = next
        next.onMessage.addListener(onMessage)
        next.onDisconnect.addListener(connect)
        const list: PanelMessage = { type: 'LIST_IN_FLIGHT' }
        next.postMessage(list)
        // The rail's error dot needs the Console before it is opened.
        const listConsole: PanelMessage = { type: 'LIST_CONSOLE' }
        next.postMessage(listConsole)
      } catch (err) {
        // For example "Extension context invalidated" after an update; only a reload recovers.
        console.error('connecting to the background failed', err)
        setFault('connection')
      }
    }
    connect()
    // An open port alone no longer keeps the service worker alive; messages do.
    const ping: PanelMessage = { type: 'PING' }
    const timer = setInterval(() => port.current?.postMessage(ping), PING_INTERVAL_MS)
    return () => {
      live = false
      clearInterval(timer)
      port.current?.onDisconnect.removeListener(connect)
      port.current?.disconnect()
    }
  }, [tabId, onHistoryCleared])

  const send = (message: PanelMessage) => port.current?.postMessage(message)
  /** Saves a Manual Paste; resolves with its id, rejects if the background could not save it. */
  const savePaste = (text: string) =>
    new Promise<string>((resolve, reject) => {
      pasteReply.current = (message) => {
        pasteReply.current = undefined
        if (message.type === 'MANUAL_PASTE_SAVED') resolve(message.id)
        else reject()
      }
      send({ type: 'SAVE_MANUAL_PASTE', text })
    })

  return {
    saved,
    inFlight,
    recordings,
    recorded,
    snapshots,
    loaded,
    fault,
    consoleBuffer,
    failedCommand,
    dismissFailure: () => setFailedCommand(undefined),
    send,
    savePaste,
  }
}
