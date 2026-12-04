// Snapshots during a Recording (SOURCE §11.3, ADR-0003). The one owner of chrome.debugger sessions.
import type { Recording } from '../domain/recording'
import { readRecordingSettings } from '../storage/recording-settings'

const PROTOCOL_VERSION = '1.3'

export function createSnapshots() {
  /** Tabs with a debugger session, by tab id. */
  const sessions = new Map<number, { recordingId: string }>()

  return {
    /** Reads Record Snapshots once; when on, attaches to the Recording's tab. Never throws: requests are recorded regardless. */
    async start(recording: Recording) {
      try {
        if (!(await readRecordingSettings()).snapshots) return
        await chrome.debugger.attach({ tabId: recording.tabId }, PROTOCOL_VERSION)
        sessions.set(recording.tabId, { recordingId: recording.id })
      } catch (err) {
        console.error('Snapshots unavailable', err)
      }
    },
    stop(tabId: number) {
      if (!sessions.delete(tabId)) return
      chrome.debugger.detach({ tabId }).catch(() => {})
    },
  }
}
