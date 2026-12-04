// Snapshots during a Recording (SOURCE §11.3, ADR-0003). The one owner of chrome.debugger sessions.
import type { PageVisitRef } from '../domain/page-visits'
import type { Recording } from '../domain/recording'
import { pngSize, type Snapshot } from '../domain/snapshot'
import { createSnapshotScheduler } from '../domain/snapshot-scheduler'
import { putSnapshot } from '../storage/db'
import { readRecordingSettings } from '../storage/recording-settings'

const PROTOCOL_VERSION = '1.3'

/** `visitAt` gives the tab's Page Visit at a time; `saved` hears of each Snapshot once it is stored. */
export function createSnapshots(
  visitAt: (tabId: number, at: number) => Promise<PageVisitRef | undefined>,
  saved: (snapshot: Snapshot) => void,
) {
  /** Tabs with a debugger session, by tab id. */
  const sessions = new Map<
    number,
    { recordingId: string; scheduler: ReturnType<typeof createSnapshotScheduler<string>> }
  >()
  // Timers are looked up per call so tests can swap in fake time after start.
  const timers = {
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
  }

  async function capture(tabId: number, recordingId: string, url: string) {
    const at = Date.now()
    const { data } = (await chrome.debugger.sendCommand({ tabId }, 'Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
    })) as { data: string }
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
    const size = pngSize(bytes)
    if (!size) throw new Error('Page.captureScreenshot returned no PNG')
    const page = await visitAt(tabId, at)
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
        await chrome.debugger.attach({ tabId }, PROTOCOL_VERSION)
      } catch (err) {
        return console.error('Snapshots unavailable', err)
      }
      const scheduler = createSnapshotScheduler<string>(
        (url) =>
          capture(tabId, recordingId, url).catch((err) =>
            console.error('taking a Snapshot failed', err),
          ),
        timers,
      )
      sessions.set(tabId, { recordingId, scheduler })
      scheduler.schedule(recording.url)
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
