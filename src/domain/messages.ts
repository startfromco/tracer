// Port protocol between a panel and the background (#7). Port messages share these
// types and are not re-checked at runtime.
import type { CapturedRequest } from './captured-request'

const MONITOR_PORT = /^tracer:monitor:(\d+)$/

export const monitorPortName = (tabId: number) => `tracer:monitor:${tabId}`

export function tabIdFromPortName(name: string): number | undefined {
  const match = MONITOR_PORT.exec(name)
  return match ? Number(match[1]) : undefined
}

export const PING_INTERVAL_MS = 20_000

/** Panel → background. `LIST_IN_FLIGHT` asks for an `IN_FLIGHT_CHANGED` on this port; `DELETE_CAPTURED_REQUESTS` clears the history. */
export type PanelMessage =
  | { type: 'PING' }
  | { type: 'LIST_IN_FLIGHT' }
  | { type: 'DELETE_CAPTURED_REQUESTS' }

/** Background → panel. `REQUEST_CAPTURED` and `REQUESTS_DELETED` go to every panel; `IN_FLIGHT_CHANGED` carries every In-flight Request of the panel's tab; `DELETE_FAILED` goes to the panel that asked. */
export type BackgroundMessage =
  | { type: 'REQUEST_CAPTURED'; id: string }
  | { type: 'IN_FLIGHT_CHANGED'; requests: CapturedRequest[] }
  | { type: 'REQUESTS_DELETED'; ids: string[] }
  | { type: 'DELETE_FAILED' }
