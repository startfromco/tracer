// The Analytics Data Export (SOURCE.md §12.4, ADR-0005): every GA4 and Adobe Event as versioned JSON.

import type { CapturedRequest } from './captured-request'
import type { Recording } from './recording'
import { recordingHost } from './recording-list'

export interface AnalyticsExportInput {
  recording: Recording
  /** Saved Captured Requests only: In-flight Requests are never exported. */
  requests: CapturedRequest[]
  exportedAt: number
}

const iso = (ms: number) => new Date(ms).toISOString()

/** The Analytics Data Export as pretty-printed JSON. */
export function analyticsJson({ recording, exportedAt }: AnalyticsExportInput): string {
  const { startedAt, stoppedAt } = recording
  return JSON.stringify(
    {
      format: 'tracer.analytics',
      version: 1,
      exportedAt: iso(exportedAt),
      recording: {
        hostname: recordingHost(recording),
        startedAt: iso(startedAt),
        stoppedAt: stoppedAt === undefined ? null : iso(stoppedAt),
        durationMs: stoppedAt === undefined ? null : stoppedAt - startedAt,
      },
      pages: [],
    },
    null,
    2,
  )
}
