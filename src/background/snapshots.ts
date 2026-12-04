// Snapshots during a Recording (SOURCE §11.3, ADR-0003). The one owner of chrome.debugger sessions.
import type { PageVisitRef } from '../domain/page-visits'
import type { Recording, SnapshotsUnavailable } from '../domain/recording'
import { pngSize, ROUTE_CLOCK_SKEW_MS, type Snapshot } from '../domain/snapshot'
import { createSnapshotScheduler } from '../domain/snapshot-scheduler'
import { putSnapshot } from '../storage/db'

const PROTOCOL_VERSION = '1.3'
/** Waits before each retry when Chrome refuses an attach, e.g. while a password-manager overlay is up. */
const ATTACH_RETRY_MS = [250, 500, 750]
/** Waits before re-attaching after Chrome detaches, e.g. on a renderer swap. */
const REATTACH_DELAY_MS = 500

/** The top-level URL a Snapshot waits to take, and when it was reported. */
type Route = { url: string; reportedAt: number }

/** Sorts a failed attach by Chrome's error message. */
function causeOf(err: unknown): SnapshotsUnavailable {
  const message = err instanceof Error ? err.message : String(err)
  if (/already attached/i.test(message)) return 'debugger_attached'
  if (/cannot (access|attach)/i.test(message)) return 'restricted_page'
  return 'chrome_error'
}

/** Chrome will not debug a page holding a frame of another extension (e.g. a password-manager overlay). */
const isOtherExtensionFrame = (err: unknown) =>
  err instanceof Error && /chrome-extension:\/\/ URL of different extension/i.test(err.message)

async function fullPagePng(tabId: number) {
  const { data } = (await chrome.debugger.sendCommand({ tabId }, 'Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
  })) as { data: string }
  return data
}

/** Base64 PNG of the tab's visible area; undefined unless the tab is active, as captureVisibleTab needs. */
async function visibleAreaPng(tabId: number) {
  const { active, windowId } = await chrome.tabs.get(tabId)
  if (!active) return undefined
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
  return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

/**
 * `visitAt` gives the tab's Page Visit at a time; `saved` hears of each Snapshot once it is stored;
 * `unavailable` hears once when a Recording's Snapshots stop for good.
 */
export function createSnapshots(
  visitAt: (tabId: number, at: number) => Promise<PageVisitRef | undefined>,
  saved: (snapshot: Snapshot) => void,
  unavailable: (recordingId: string, cause: SnapshotsUnavailable) => void,
) {
  type Session = {
    recordingId: string
    scheduler: ReturnType<typeof createSnapshotScheduler<Route>>
    /** Settles once the debugger is attached: false when only the visible area can be captured. */
    ready: Promise<boolean>
  }
  /** Tabs with a debugger session, by tab id. */
  const sessions = new Map<number, Session>()
  // Timers are looked up per call so tests can swap in fake time after start.
  const timers = {
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
  }

  const delay = (ms: number) => new Promise<void>((resolve) => timers.setTimeout(resolve, ms))

  /**
   * Attaches `session`'s tab after `wait` ms, retrying refusals; giving up ends the session with a cause.
   * `release` first lets go of a session Chrome may have kept from before a worker restart.
   */
  function connect(tabId: number, session: Session, wait = 0, release = false) {
    const current = () => sessions.get(tabId) === session
    session.ready = (async () => {
      if (wait) await delay(wait)
      if (release) await chrome.debugger.detach({ tabId }).catch(() => {})
      for (const retry of [...ATTACH_RETRY_MS, undefined]) {
        if (!current()) return false
        try {
          await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION)
          // Stopped while attaching: let go again.
          if (!current()) chrome.debugger.detach({ tabId }).catch(() => {})
          return true
        } catch (err) {
          // shortcut: stays visible-area only for the Recording once the frame blocks every retry; re-try attach per Snapshot if users need full pages back.
          if (retry === undefined && isOtherExtensionFrame(err)) return false
          if (retry === undefined) throw err
          await delay(retry)
        }
      }
      return false
    })()
    session.ready.catch((err) => {
      if (!current()) return
      console.error('Snapshots unavailable', err)
      end(tabId, causeOf(err))
    })
  }

  function stop(tabId: number) {
    const session = sessions.get(tabId)
    if (!session) return
    session.scheduler.cancel()
    sessions.delete(tabId)
    chrome.debugger.detach({ tabId }).catch(() => {})
  }

  /** Ends the tab's session for the rest of its Recording. */
  function end(tabId: number, cause: SnapshotsUnavailable) {
    const session = sessions.get(tabId)
    if (!session) return
    stop(tabId)
    unavailable(session.recordingId, cause)
  }

  chrome.debugger.onDetach.addListener(({ tabId }, reason) => {
    const session = tabId === undefined ? undefined : sessions.get(tabId)
    if (tabId === undefined || !session) return
    // Chrome's debugging bar is browser-wide: its Cancel ends every session (#42).
    if (reason === 'canceled_by_user') for (const id of [...sessions.keys()]) end(id, reason)
    else connect(tabId, session, REATTACH_DELAY_MS)
  })

  async function capture(
    tabId: number,
    { recordingId, ready }: Session,
    { url, reportedAt }: Route,
  ) {
    let fullPage = await ready
    const at = Date.now()
    // The frame can also block the capture itself, after the attach went through.
    const data = fullPage
      ? await fullPagePng(tabId).catch((err) => {
          if (!isOtherExtensionFrame(err)) throw err
          fullPage = false
          return visibleAreaPng(tabId)
        })
      : await visibleAreaPng(tabId)
    if (data === undefined) return
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
    const size = pngSize(bytes)
    if (!size) throw new Error('Page.captureScreenshot returned no PNG')
    // The page's clock may run ahead of ours; its Route's landing must still count.
    const page = await visitAt(tabId, Math.max(at, reportedAt))
    const snapshot: Snapshot = {
      id: crypto.randomUUID(),
      recordingId,
      url,
      at,
      ...(page && { page }),
      ...size,
      ...(!fullPage && { visibleAreaOnly: true as const }),
      png: new Blob([bytes], { type: 'image/png' }),
    }
    await putSnapshot(snapshot)
    saved(snapshot)
  }

  return {
    /** Attaches to the tab of a Recording with Snapshots on; a `resumed` one waits for its next Route. Requests are recorded regardless. */
    start(recording: Recording, resumed = false) {
      const { tabId, id: recordingId } = recording
      if (!recording.snapshots || recording.snapshotsUnavailable) return
      const session: Session = {
        recordingId,
        scheduler: createSnapshotScheduler<Route>(
          (route) =>
            capture(tabId, session, route).catch((err) =>
              console.error('taking a Snapshot failed', err),
            ),
          timers,
        ),
        ready: Promise.resolve(false),
      }
      sessions.set(tabId, session)
      connect(tabId, session, 0, resumed)
      if (resumed) return
      session.ready.then(
        () => session.scheduler.schedule({ url: recording.url, reportedAt: recording.startedAt }),
        () => {},
      )
    },
    /** A top-level load or Route change the tab's bridge reported at `at`. */
    routeChanged(tabId: number, url: string, at: number) {
      if (Math.abs(Date.now() - at) <= ROUTE_CLOCK_SKEW_MS)
        sessions.get(tabId)?.scheduler.schedule({ url, reportedAt: at })
    },
    /** Every network request of a tab, so a Snapshot waits for the page to settle. */
    requestStarted(tabId: number, requestId: string) {
      sessions.get(tabId)?.scheduler.requestStarted(requestId)
    },
    requestEnded(tabId: number, requestId: string) {
      sessions.get(tabId)?.scheduler.requestEnded(requestId)
    },
    stop,
  }
}
