// The Timeline Export (SOURCE.md §12.1, §12.2): a Recording as one offline HTML file.

import { type Recording, twoDigits } from './recording'
import { recordingHost } from './recording-list'

/** `tracer-<host>-<YYYY-MM-DD>-<HHMM><suffix>`, from the Recording's local start time (SOURCE.md §12.1). */
export function exportFilename(recording: Recording, suffix = '.html'): string {
  const host = recordingHost(recording).replace(/[^a-z0-9.-]+/gi, '-')
  const at = new Date(recording.startedAt)
  const date = `${at.getFullYear()}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())}`
  return `tracer-${host}-${date}-${twoDigits(at.getHours())}${twoDigits(at.getMinutes())}${suffix}`
}
