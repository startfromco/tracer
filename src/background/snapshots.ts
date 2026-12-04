// Snapshots during a Recording (SOURCE §11.3, ADR-0003). The one owner of chrome.debugger sessions.
import type { PageVisitRef } from '../domain/page-visits'
import type { Recording, SnapshotsUnavailable } from '../domain/recording'
import { pngSize, ROUTE_CLOCK_SKEW_MS, type Snapshot } from '../domain/snapshot'
import { createSnapshotScheduler } from '../domain/snapshot-scheduler'
import { putSnapshot } from '../storage/db'
import { readRecordingSettings } from '../storage/recording-settings'

const PROTOCOL_VERSION = '1.3'
/** Waits before each retry when Chrome refuses an attach, e.g. while a password-manager overlay is up. */
const ATTACH_RETRY_MS = [250, 500, 750]

/** The top-level URL a Snapshot waits to take, and when it was reported. */
type Route = { url: string; reportedAt: number }

/** Sorts a failed attach by Chrome's error message. */
function causeOf(err: unknown): SnapshotsUnavailable {
  const message = err instanceof Error ? err.message : String(err)
  if (/already attached/i.test(message)) return 'debugger_attached'
  if (/cannot (access|attach)/i.test(message)) return 'restricted_page'
  return 'chrome_error'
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
  /** Tabs with a debugger session, by tab id. */
  const sessions = new Map<
    number,
    { recordingId: string; scheduler: ReturnType<typeof createSnapshotScheduler<Route>> }
  >()
  // Timers are looked up per call so tests can swap in fake time after start.
  const timers = {
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
  }

  const delay = (ms: number) => new Promise<void>((resolve) => timers.setTimeout(resolve, ms))

  /** Attaches, retrying a refusal; rethrows the last refusal. */
  async function attach(tabId: number) {
    for (const wait of ATTACH_RETRY_MS) {
      try {
        return await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION)
      } catch {
        await delay(wait)
      }
    }
    await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION)
  }

  async function capture(tabId: number, recordingId: string, { url, reportedAt }: Route) {
    const at = Date.now()
    const { data } = (await chrome.debugger.sendCommand({ tabId }, 'Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
    })) as { data: string }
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
      png: new Blob([bytes], { type: 'image/png' }),
    }
    await putSnapshot(snapshot)
    saved(snapshot)
  }

  return {
    /** Reads Record Snapshots once; when on, attaches to the Recording's tab. Never throws: requests are recorded regardless. */
    async start(recording: Recording) {
      const { tabId, id: recordingId } = recording
      try {
        if (!(await readRecordingSettings()).snapshots) return
        await attach(tabId)
      } catch (err) {
        console.error('Snapshots unavailable', err)
        return unavailable(recordingId, causeOf(err))
      }
      const scheduler = createSnapshotScheduler<Route>(
        (route) =>
          capture(tabId, recordingId, route).catch((err) =>
            console.error('taking a Snapshot failed', err),
          ),
        timers,
      )
      sessions.set(tabId, { recordingId, scheduler })
      scheduler.schedule({ url: recording.url, reportedAt: recording.startedAt })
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
    stop(tabId: number) {
      const session = sessions.get(tabId)
      if (!session) return
      session.scheduler.cancel()
      sessions.delete(tabId)
      chrome.debugger.detach({ tabId }).catch(() => {})
    },
  }
}
