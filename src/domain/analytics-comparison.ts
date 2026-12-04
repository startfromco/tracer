// The Analytics Comparison export (SOURCE.md §12.1, §12.3): every Adobe Hit side by side.

import type { CapturedRequest } from './captured-request'
import { requestPayload } from './captured-request'
import type { Recording } from './recording'
import { recordingHost } from './recording-list'
import { esc, STYLES } from './timeline-export'
import type { DecodedEvent } from './vendor'
import { requestVendor } from './vendors'

export interface AnalyticsComparisonInput {
  recording: Recording
  /** Saved Captured Requests only: In-flight Requests are never exported. */
  requests: CapturedRequest[]
  exportedAt: number
}

interface Column {
  event: DecodedEvent
}

/** The Analytics Comparison: no script, no external resource, every interpolated value escaped. */
export function analyticsComparisonHtml({
  recording,
  requests,
  exportedAt,
}: AnalyticsComparisonInput): string {
  const columns: Column[] = [...requests]
    .sort((a, b) => a.sentAt - b.sentAt)
    .filter((request) => requestVendor(request)?.id === 'adobe')
    .flatMap((request) =>
      requestVendor(request)!
        .decode(requestPayload(request))
        .map((event) => ({ event })),
    )
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`Tracer – ${recording.name} – Analytics`)}</title>
<style>${STYLES}${COMPARISON_STYLES}</style>
</head>
<body>
<header>
<h1>${esc(recordingHost(recording))}</h1>
<p class="muted">${esc(`Adobe Hits compared · Exported ${new Date(exportedAt).toLocaleString()}`)}</p>
<p class="notice">GA4 comparison is not yet supported.</p>
</header>
${columns.length === 0 ? '<p class="card">No Adobe Hits in this Recording.</p>' : tableHtml(columns)}
</body>
</html>
`
}

function tableHtml(columns: Column[]) {
  const keys = [
    ...new Set(columns.flatMap(({ event }) => event.params.map((p) => p.displayKey))),
  ].sort()
  const head = columns.map(({ event }, i) => `<th>#${i + 1} ${esc(event.name)}</th>`).join('')
  const rows = keys
    .map(
      (key) =>
        `<tr data-key="${esc(key)}"><th>${esc(key)}</th>${columns
          .map(({ event }) => {
            const value = event.params.find((p) => p.displayKey === key)?.decodedValue
            return `<td>${value === undefined ? '—' : esc(value)}</td>`
          })
          .join('')}</tr>`,
    )
    .join('')
  return `<table><thead><tr><th>Parameter</th>${head}</tr></thead><tbody>${rows}</tbody></table>`
}

const COMPARISON_STYLES = `
body{max-width:none}
.card{margin-top:8px;padding:12px;border:1px solid var(--border);color:var(--text-muted)}
table{margin-top:8px;border-collapse:collapse;font-size:12px}
th,td{border:1px solid var(--border);padding:2px 6px;text-align:left;vertical-align:top;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:320px;word-break:break-all}
thead th{background:var(--surface-sunken)}
`
