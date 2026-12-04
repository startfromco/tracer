// The Timeline Export (SOURCE.md §12.1, §12.2): a Recording as one offline HTML file.

import { type CapturedRequest, requestPayload, requestTitle } from './captured-request'
import { isSnapshotItem, type SnapshotItem, timelineSections } from './history'
import { type Recording, twoDigits } from './recording'
import { recordingHost, recordingLength, recordingOffset } from './recording-list'
import type { Snapshot } from './snapshot'
import { requestVendor } from './vendors'

/** `tracer-<host>-<YYYY-MM-DD>-<HHMM><suffix>`, from the Recording's local start time (SOURCE.md §12.1). */
export function exportFilename(recording: Recording, suffix = '.html'): string {
  const host = recordingHost(recording).replace(/[^a-z0-9.-]+/gi, '-')
  const at = new Date(recording.startedAt)
  const date = `${at.getFullYear()}-${twoDigits(at.getMonth() + 1)}-${twoDigits(at.getDate())}`
  return `tracer-${host}-${date}-${twoDigits(at.getHours())}${twoDigits(at.getMinutes())}${suffix}`
}

export interface TimelineExportInput {
  recording: Recording
  /** Saved Captured Requests only: In-flight Requests are never exported. */
  requests: CapturedRequest[]
  snapshots: Snapshot[]
  /** Each Snapshot's PNG, base64-encoded, by Snapshot id. */
  pngBase64: Record<string, string>
  /** Lower-cased display keys, as the Payload view pins them. */
  pinnedKeys: readonly string[]
  includeCredentials: boolean
  exportedAt: number
}

/** The Timeline Export: no script, no external resource, every interpolated value escaped. */
export function timelineHtml(input: TimelineExportInput): string {
  const { recording, requests, snapshots, includeCredentials, exportedAt } = input
  const host = recordingHost(recording)
  const facts = [
    new Date(recording.startedAt).toLocaleString(),
    recordingLength(recording),
    plural(requests.length, 'request'),
    plural(snapshots.length, 'Snapshot'),
    `Exported ${new Date(exportedAt).toLocaleString()}`,
  ]
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`Tracer – ${recording.name}`)}</title>
<style>${STYLES}</style>
</head>
<body>
<header>
<h1>${esc(host)}</h1>
<p class="muted">${facts.map(esc).join(' · ')}</p>
<p class="notice">${
    includeCredentials
      ? 'Credentials are included: cookie, auth, token and session headers are shown as captured.'
      : 'Credentials are hidden: cookie, auth, token and session header values read [hidden].'
  }</p>
</header>
${timelineSections(requests, snapshots)
  .map((section) => sectionHtml(section, input))
  .join('')}
</body>
</html>
`
}

function sectionHtml(
  { visit, requests }: ReturnType<typeof timelineSections>[number],
  input: TimelineExportInput,
) {
  const items = requests
    .map((item) => (isSnapshotItem(item) ? snapshotHtml(item, input) : requestHtml(item, input)))
    .join('')
  if (!visit)
    return `<details class="visit" open><summary>No Page Visit</summary>${items}</details>\n`
  const facts = `${visit.hostname} · ${visit.analytics} analytics · ${visit.api} API`
  return `<details class="visit" open><summary>${esc(visit.path)} <span class="muted">${esc(facts)}</span></summary>${items}</details>\n`
}

function snapshotHtml({ snapshot, sentAt }: SnapshotItem, input: TimelineExportInput) {
  const base64 = input.pngBase64[snapshot.id]
  const badge = snapshot.visibleAreaOnly ? ' <span class="badge grey">Visible area only</span>' : ''
  return `<figure><figcaption>${offset(sentAt, input)} Snapshot${badge} <span class="muted">${esc(snapshot.url)}</span></figcaption>${
    base64 === undefined
      ? '<p class="muted">Image unavailable.</p>'
      : `<img alt="Snapshot of ${esc(snapshot.url)}" src="data:image/png;base64,${esc(base64)}">`
  }</figure>`
}

function requestHtml(request: CapturedRequest, input: TimelineExportInput) {
  const payload = requestPayload(request)
  const vendor = requestVendor(request)
  const events = vendor?.decode(payload) ?? []
  const label = requestTitle(request, events) ?? 'Pasted payload'
  const summary = [
    offset(request.sentAt, input),
    `<span class="badge">${esc(vendor?.shortName ?? 'API')}</span>`,
    `<span class="mono">${esc(request.method)}</span>`,
    `<span class="mono">${esc(label)}</span>`,
    statusBadge(request),
  ]
  const metadata: [string, string | undefined][] = [
    ['URL', request.url],
    ['Matched pattern', request.matchedPattern],
    [
      'Observed via',
      request.requestHeadersSource === 'pageHook'
        ? `${request.resourceType} (page hook only)`
        : request.resourceType,
    ],
    ['Page', request.page?.url],
    ['Sent', new Date(request.sentAt).toLocaleString()],
  ]
  const payloadHtml = vendor
    ? events
        .map(
          (event, i) =>
            `${events.length > 1 ? `<p class="mono">${i + 1}. ${esc(event.name)}</p>` : ''}${pairs(
              pinnedFirst(event.params, input.pinnedKeys).map((param) => [
                param.displayKey,
                param.prettyValue ?? param.decodedValue,
                input.pinnedKeys.includes(param.displayKey.toLowerCase()),
              ]),
            )}`,
        )
        .join('')
    : `<pre>${esc(payload)}</pre>`
  return `<details class="request"><summary>${summary.filter(Boolean).join(' ')}</summary>${pairs(
    metadata.filter((entry): entry is [string, string] => entry[1] !== undefined),
  )}<details open><summary>Payload</summary>${payloadHtml}</details><details><summary>Headers</summary>${headersHtml(request, input.includeCredentials)}</details><details><summary>Response</summary>${responseHtml(request)}</details></details>`
}

/** Pinned parameters first, each group keeping the Vendor's reading order. */
const pinnedFirst = <T extends { displayKey: string }>(params: T[], keys: readonly string[]) => {
  const pinned = (param: T) => keys.includes(param.displayKey.toLowerCase())
  return [...params.filter(pinned), ...params.filter((param) => !pinned(param))]
}

function statusBadge({ statusCode, error }: CapturedRequest) {
  if (statusCode !== undefined && error === undefined)
    return `<span class="badge${statusCode >= 400 ? ' error' : statusCode >= 300 ? ' grey' : ''}">${statusCode}</span>`
  return error === undefined ? '' : '<span class="badge error">Failed</span>'
}

/** Header names whose values are credentials (SOURCE.md §12.2). */
const CREDENTIAL_HEADER = /cookie|auth|token|api[-_]?key|secret|csrf|xsrf|session/i

function headersHtml(request: CapturedRequest, includeCredentials: boolean) {
  return (['Request', 'Response'] as const)
    .map((side) => {
      const headers = (side === 'Request' ? request.requestHeaders : request.responseHeaders) ?? []
      return `<p class="mono">${side} headers ${headers.length}</p>${pairs(
        headers.map(({ name, value = '' }) => [
          name,
          includeCredentials || !CREDENTIAL_HEADER.test(name) ? value : '[hidden]',
        ]),
      )}`
    })
    .join('')
}

function responseHtml({ statusCode, statusLine, error, responseBody }: CapturedRequest) {
  if (error !== undefined)
    return `<p><span class="badge error">Failed</span> <span class="mono">${esc(error)}</span></p>`
  if (statusCode === undefined) return '<p class="muted">No response was recorded.</p>'
  const status = `<p>${statusBadge({ statusCode } as CapturedRequest)} ${esc(statusLine?.replace(/^\S+\s+\d+\s*/, '') ?? '')}</p>`
  if (responseBody === undefined)
    return `${status}<p class="muted">No response body was recorded.</p>`
  return `${status}<pre>${esc(responseBody)}</pre>`
}

/** A `<dl>` of name/value rows; a true third entry marks a pinned row. */
const pairs = (rows: [string, string, boolean?][]) =>
  rows.length === 0
    ? ''
    : `<dl>${rows.map(([name, value, pinned]) => `<div${pinned ? ' class="pinned"' : ''}><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`

const offset = (at: number, { recording }: TimelineExportInput) =>
  `<span class="muted">${esc(recordingOffset(at - recording.startedAt))}</span>`

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c])

// The panel's DESIGN.md tokens (src/sidepanel/index.css), following the system scheme.
export const STYLES = `
:root{color-scheme:light dark;--primary:#1a73e8;--primary-tint:#e8f0fe;--destructive:#d93025;--surface:#fff;--surface-sunken:#f1f3f4;--border:#dadce0;--text:#202124;--text-muted:#5f6368}
@media (prefers-color-scheme: dark){:root{--primary:#8ab4f8;--primary-tint:#28354a;--destructive:#f28b82;--surface:#202124;--surface-sunken:#292a2d;--border:#3c4043;--text:#e8eaed;--text-muted:#9aa0a6}}
@media (prefers-contrast: more){:root{--text-muted:var(--text);--border:var(--text-muted)}}
*{box-sizing:border-box;border-radius:0}
body{margin:0 auto;max-width:960px;padding:12px;background:var(--surface);color:var(--text);font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
code,pre,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
pre{margin:0;padding:6px;overflow:auto;background:var(--surface-sunken);white-space:pre-wrap;word-break:break-all}
h1{margin:0;font-size:16px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.muted{color:var(--text-muted);font-size:12px;font-variant-numeric:tabular-nums}
.notice{margin:6px 0 0;padding:4px 6px;background:var(--surface-sunken);font-size:12px}
header{padding-bottom:8px;border-bottom:1px solid var(--border)}
details{border:1px solid var(--border);margin-top:8px}
details details{margin:6px}
summary{padding:4px 8px;cursor:default}
details.visit>summary{background:var(--surface-sunken);font-weight:600}
.badge{padding:0 4px;font-size:12px;background:var(--primary-tint);color:var(--primary);font-variant-numeric:tabular-nums}
.badge.grey{background:var(--surface-sunken);color:var(--text)}
.badge.error{background:var(--destructive);color:var(--surface)}
dl{margin:0;padding:4px 8px}
dl>div{display:flex;gap:8px;border-top:1px solid var(--border);padding:2px 0}
dt{width:40%;flex-shrink:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
dd{margin:0;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
.pinned{background:var(--primary-tint)}
figure{margin:6px 8px}
img{max-width:100%;border:1px solid var(--border)}
`
