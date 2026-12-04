// The Recordings list (SOURCE.md §11.2): grouped by day, searchable.

import type { CapturedRequest } from './captured-request'
import { dayLabel } from './history'
import { filterHistory } from './history-search'
import { urlHost } from './page-visits'
import { type Recording, twoDigits } from './recording'
import type { SnapshotRef } from './snapshot'

/** Groups Recordings by the local day they started, newest first. */
export function groupRecordings(recordings: Recording[], now: number) {
  const days = new Map<string, Recording[]>()
  for (const recording of [...recordings].sort((a, b) => b.startedAt - a.startedAt)) {
    const label = dayLabel(recording.startedAt, now)
    days.set(label, [...(days.get(label) ?? []), recording])
  }
  return [...days].map(([label, recordings]) => ({ label, recordings }))
}

/** Recordings whose name (hostname and start date), Snapshot URLs or Captured Requests hold `search`, ignoring case. */
export function filterRecordings(
  recordings: Recording[],
  search: string,
  { requests, snapshots }: { requests: CapturedRequest[]; snapshots: SnapshotRef[] },
): Recording[] {
  const needle = search.trim().toLowerCase()
  if (!needle) return recordings
  const hits = new Set([
    ...filterHistory(requests, needle).map((request) => request.recordingId),
    ...snapshots
      .filter((snapshot) => snapshot.url?.toLowerCase().includes(needle))
      .map((snapshot) => snapshot.recordingId),
  ])
  return recordings.filter(
    (recording) => hits.has(recording.id) || recording.name.toLowerCase().includes(needle),
  )
}

/** The Recording's hostname at Start. */
export const recordingHost = ({ url }: Recording) => urlHost(url)

/** How long the Recording ran, or `Recording…` while it is active. */
export const recordingLength = ({ startedAt, stoppedAt }: Recording) =>
  stoppedAt === undefined ? 'Recording…' : recordingDuration(stoppedAt - startedAt)

/** Elapsed time as MM:SS; minutes keep counting past 59. */
export function recordingElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${twoDigits(Math.floor(seconds / 60))}:${twoDigits(seconds % 60)}`
}

/** `38s`, `2m 5s` or `1h 2m`. */
export function recordingDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`
}

/** A timeline item's offset from the Recording's start: `+00:12.3`, or `+1:02:03.4` past an hour. */
export function recordingOffset(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  const seconds = Math.floor(tenths / 10)
  const hours = Math.floor(seconds / 3600)
  const rest = `${twoDigits(Math.floor(seconds / 60) % 60)}:${twoDigits(seconds % 60)}.${tenths % 10}`
  return `+${hours ? `${hours}:` : ''}${rest}`
}
