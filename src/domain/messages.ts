// Port protocol between a panel and the background (#7). Port messages share these
// types and are not re-checked at runtime.

const MONITOR_PORT = /^tracer:monitor:(\d+)$/

export const monitorPortName = (tabId: number) => `tracer:monitor:${tabId}`

export function tabIdFromPortName(name: string): number | undefined {
  const match = MONITOR_PORT.exec(name)
  return match ? Number(match[1]) : undefined
}

export const PING_INTERVAL_MS = 20_000

/** Panel → background. */
export type PanelMessage = { type: 'PING' }

/** Background → panel. */
export type BackgroundMessage = { type: 'REQUEST_CAPTURED'; id: string }
