// Port protocol between a panel and the background (#7). Port messages share these
// types and are not re-checked at runtime.
import type { CapturedRequest } from './captured-request'
import type { ConsoleEntry } from './console'
import type { FocusModeSummary } from './focus-mode'

const MONITOR_PORT = /^tracer:monitor:(\d+)$/

export const monitorPortName = (tabId: number) => `tracer:monitor:${tabId}`

export function tabIdFromPortName(name: string): number | undefined {
  const match = MONITOR_PORT.exec(name)
  return match ? Number(match[1]) : undefined
}

export const PING_INTERVAL_MS = 20_000

/**
 * Panel → background. `LIST_IN_FLIGHT` asks for an `IN_FLIGHT_CHANGED` on this port; `DELETE_CAPTURED_REQUESTS` clears the history; `DELETE_RECORDING` is answered by `RECORDING_CHANGED` or `DELETE_FAILED`; `SAVE_MANUAL_PASTE` asks for a `MANUAL_PASTE_*` reply;
 * `START_RECORDING` and `STOP_RECORDING` act on the port's tab and are answered by `RECORDING_CHANGED` or `RECORDING_FAILED`;
 * `LIST_CONSOLE` is answered by `CONSOLE_LISTED`; `CLEAR_CONSOLE` empties the tab's Console and sends every panel of the tab an empty `CONSOLE_LISTED`;
 * `FORGET_PENDING_RESTORE` names extensions the panel turned back on or the user chose to leave off, which the background drops from the Pending Restore in Focus Mode's queue (ADR-0004).
 */
export type PanelMessage =
  | { type: 'PING' }
  | { type: RecordingCommand }
  | { type: 'LIST_IN_FLIGHT' }
  | { type: 'DELETE_CAPTURED_REQUESTS' }
  | { type: 'DELETE_RECORDING'; id: string }
  | SaveManualPaste
  | { type: 'LIST_CONSOLE' }
  | { type: 'CLEAR_CONSOLE' }
  | { type: 'FORGET_PENDING_RESTORE'; ids: string[] }

export type RecordingCommand = 'START_RECORDING' | 'STOP_RECORDING'

export type SaveManualPaste = { type: 'SAVE_MANUAL_PASTE'; text: string }

/** Manual Paste input is checked at runtime, unlike the rest of the protocol (#32). */
export function isSaveManualPaste(message: unknown): message is SaveManualPaste {
  const { type, text } = (message ?? {}) as Record<string, unknown>
  return type === 'SAVE_MANUAL_PASTE' && typeof text === 'string' && text.trim() !== ''
}

/**
 * Background → panel. `REQUEST_CAPTURED`, `REQUESTS_DELETED`, `RECORDING_CHANGED` (a Recording started, stopped or was deleted) and `SNAPSHOT_SAVED` go to every panel; `IN_FLIGHT_CHANGED` answers `LIST_IN_FLIGHT` with every In-flight Request of the panel's tab;
 * `IN_FLIGHT_UPSERTED` adds or replaces one, and `IN_FLIGHT_REMOVED` drops one, when it was saved, expired or its pattern was removed; both go to every panel of the request's tab;
 * `DELETE_FAILED`, `MANUAL_PASTE_*`, `RECORDING_FAILED` and `FOCUS_MODE_ENGAGED` (after a Start that engaged Focus Mode) go to the panel that asked.
 * `CONSOLE_ENTRY_ADDED` (a new entry, or a counted duplicate with the same id) goes to every panel of the entry's tab.
 */
export type BackgroundMessage =
  | { type: 'REQUEST_CAPTURED'; id: string }
  | { type: 'IN_FLIGHT_CHANGED'; requests: CapturedRequest[] }
  | { type: 'IN_FLIGHT_UPSERTED'; request: CapturedRequest }
  | { type: 'IN_FLIGHT_REMOVED'; id: string }
  | { type: 'REQUESTS_DELETED'; ids: string[] }
  /** With `recordingId` when deleting that Recording failed, otherwise clearing the history. */
  | { type: 'DELETE_FAILED'; recordingId?: string }
  | { type: 'MANUAL_PASTE_SAVED'; id: string }
  | { type: 'MANUAL_PASTE_FAILED' }
  | { type: 'RECORDING_CHANGED'; id: string }
  | { type: 'RECORDING_FAILED'; command: RecordingCommand }
  | { type: 'SNAPSHOT_SAVED'; id: string; recordingId: string }
  | ({ type: 'FOCUS_MODE_ENGAGED' } & FocusModeSummary)
  | { type: 'CONSOLE_ENTRY_ADDED'; entry: ConsoleEntry; truncated: boolean }
  | { type: 'CONSOLE_LISTED'; entries: ConsoleEntry[]; truncated: boolean }
