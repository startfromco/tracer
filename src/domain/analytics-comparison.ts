// The Analytics Comparison export (SOURCE.md §12.1, §12.3): every Adobe Hit side by side.

import { adobeGroup } from './analytics-export'
import type { CapturedRequest } from './captured-request'
import { requestPayload } from './captured-request'
import { detectValueType, safeDecode } from './hit'
import { pagePath } from './page-visits'
import type { Recording } from './recording'
import { recordingHost, recordingOffset } from './recording-list'
import { esc, STYLES } from './timeline-export'
import type { DecodedEvent } from './vendor'
import { requestVendor } from './vendors'

export interface AnalyticsComparisonInput {
  recording: Recording
  /** Saved Captured Requests only: In-flight Requests are never exported. */
  requests: CapturedRequest[]
  exportedAt: number
  /** Pinned Keys, as lower-cased display keys; their rows sit on top under every filter. */
  pinnedKeys?: readonly string[]
}

interface Column {
  request: CapturedRequest
  event: DecodedEvent
  /** 1-based position in the Request's batch of Hits, and the batch size. */
  hit: number
  of: number
  /** Lower-cased, sorted report suites joined by commas; undefined when unknown. */
  suite?: string
}

/** The Analytics Comparison: no script, no external resource, every interpolated value escaped. */
export function analyticsComparisonHtml({
  recording,
  requests,
  exportedAt,
  pinnedKeys = [],
}: AnalyticsComparisonInput): string {
  const columns: Column[] = [...requests]
    .sort((a, b) => a.sentAt - b.sentAt)
    .flatMap((request) => {
      const vendor = requestVendor(request)
      if (vendor?.id !== 'adobe') return []
      const pathSuite = /\/b\/ss\/([^/]+)\//.exec(request.url)?.[1]
      const events = vendor.decode(requestPayload(request))
      return events.map((event, i) => {
        const raw = pathSuite ?? event.params.find((p) => p.key === 'rsid')?.decodedValue
        return { request, event, hit: i + 1, of: events.length, suite: raw && suiteKey(raw) }
      })
    })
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
${columns.length === 0 ? '<p class="card">No Adobe Hits in this Recording.</p>' : comparisonHtml(columns, pinnedKeys, recording)}
</body>
</html>
`
}

/** `B,a` and `a,b` are the same suites. */
const suiteKey = (raw: string) =>
  safeDecode(raw)
    .toLowerCase()
    .split(',')
    .map((suite) => suite.trim())
    .filter(Boolean)
    .sort()
    .join(',') || undefined

/** The earlier Hit each column is compared with: the previous Hit of the same suite. */
const previousOf = (columns: Column[]) =>
  columns.map(({ suite }, i) =>
    suite === undefined
      ? undefined
      : columns
          .slice(0, i)
          .reverse()
          .find((earlier) => earlier.suite === suite),
  )

const paramValue = (column: Column | undefined, key: string) =>
  column?.event.params.find((p) => p.displayKey === key)?.decodedValue

function cellState(
  value: string | undefined,
  previous: Column | undefined,
  was: string | undefined,
) {
  if (value === undefined && was === undefined) return 'none'
  if (previous === undefined) return 'baseline'
  if (value === undefined) return 'removed'
  if (was === undefined) return 'added'
  return sameValue(value, was) ? 'same' : 'changed'
}

function cellHtml(
  value: string | undefined,
  previous: Column | undefined,
  was: string | undefined,
) {
  const v = value ?? ''
  const w = was ?? ''
  return {
    none: '<td class="none">—</td>',
    baseline: `<td><span class="tag">Baseline</span> ${valueHtml(v)}</td>`,
    removed: `<td class="removed"><span class="tag">− Removed</span> Not sent ${wasHtml(w)}</td>`,
    added: `<td class="added"><span class="tag">+ Added</span> ${valueHtml(v)}</td>`,
    same: `<td class="same"><span class="tag">Same</span> ${valueHtml(v)}</td>`,
    changed: `<td class="changed"><span class="tag">~ Changed</span> ${valueHtml(v)} ${wasHtml(w)}</td>`,
  }[cellState(value, previous, was)]
}

/** Strings compare literally; JSON compares ignoring object key order (SOURCE.md §12.3). */
const sameValue = (a: string, b: string) =>
  a === b || (canonicalJson(a) ?? a) === (canonicalJson(b) ?? b)

/** The value re-serialised with sorted object keys, or undefined when it isn't JSON. */
function canonicalJson(value: string) {
  if (detectValueType(value).type !== 'json') return undefined
  const sorted = (node: unknown): unknown =>
    Array.isArray(node)
      ? node.map(sorted)
      : node !== null && typeof node === 'object'
        ? Object.fromEntries(
            Object.entries(node)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([key, child]) => [key, sorted(child)]),
          )
        : node
  // A leading marker keeps a JSON value from ever equalling a plain string.
  return `json:${JSON.stringify(sorted(JSON.parse(value)))}`
}

/** Long or multi-line values collapse into an expandable `<details>`. */
const valueHtml = (value: string) =>
  value.length > 80 || value.includes('\n')
    ? `<details><summary>${esc(`${value.split('\n')[0].slice(0, 40)}…`)}</summary><pre>${esc(value)}</pre></details>`
    : esc(value)

const wasHtml = (was: string) =>
  `<s title="${esc(was)}">was: ${esc(was.length > 40 ? `${was.slice(0, 40)}…` : was)}</s>`

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'evar', label: 'eVar' },
  { id: 'prop', label: 'prop' },
  { id: 'other', label: 'Others' },
] as const
const CATEGORIES = { eVars: 'evar', props: 'prop', other: 'other' } as const

/** Filters are hidden radio inputs; CSS hides rows of other categories (no script, SOURCE.md §12.3). */
function comparisonHtml(columns: Column[], pinnedKeys: readonly string[], recording: Recording) {
  // Each display key's category, from the wire key of its first sighting.
  const categories = new Map<string, string>()
  for (const { event } of columns)
    for (const { displayKey, key } of event.params)
      if (!categories.has(displayKey)) categories.set(displayKey, CATEGORIES[adobeGroup(key)])
  const pinned = (key: string) => pinnedKeys.includes(key.toLowerCase())
  // Pinned rows show under every filter, so each count includes them.
  const count = (id: string) =>
    [...categories].filter(([key, category]) => id === 'all' || category === id || pinned(key))
      .length
  const radios = FILTERS.map(
    ({ id }, i) =>
      `<input type="radio" name="filter" id="filter-${id}" class="visually-hidden"${i === 0 ? ' checked' : ''}>`,
  ).join('')
  const labels = FILTERS.map(
    ({ id, label }) =>
      `<label for="filter-${id}">${label} <span class="muted">${count(id)}</span></label>`,
  ).join('')
  const toggle = '<input type="checkbox" id="hit-details" class="visually-hidden" checked>'
  return `${radios}${toggle}<nav>${labels}</nav><main>${tableHtml(columns, categories, pinnedKeys, recording)}</main>`
}

function tableHtml(
  columns: Column[],
  categories: Map<string, string>,
  pinnedKeys: readonly string[],
  recording: Recording,
) {
  const previous = previousOf(columns)
  const pinned = (key: string) => pinnedKeys.includes(key.toLowerCase())
  const sorted = [...categories.keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
  )
  const keys = [...sorted.filter(pinned), ...sorted.filter((key) => !pinned(key))]
  const details = hitDetailsHtml(columns)
  const head = columns
    .map((column, i) => headerHtml(column, i, columns, previous[i], keys, recording))
    .join('')
  const rows = keys
    .map(
      (key) =>
        `<tr data-key="${esc(key)}"${
          pinned(key)
            ? '><th><span class="tag">Pinned</span> '
            : ` data-category="${categories.get(key)}"><th>`
        }${esc(key)}</th>${columns
          .map((column, i) =>
            cellHtml(paramValue(column, key), previous[i], paramValue(previous[i], key)),
          )
          .join('')}</tr>`,
    )
    .join('')
  return `<table><thead><tr><th>Parameter</th>${head}</tr></thead><tbody>${details}${rows}</tbody></table>`
}

/** `#N`, Page Path (badged on a new Page Visit), time, offset, batch position and the diff tally. */
function headerHtml(
  column: Column,
  i: number,
  columns: Column[],
  previous: Column | undefined,
  keys: string[],
  { startedAt }: Recording,
) {
  const { request, hit, of } = column
  const url = request.page?.url
  const newPage = i > 0 && request.page?.visitId !== columns[i - 1].request.page?.visitId
  const states = keys.map((key) =>
    cellState(paramValue(column, key), previous, paramValue(previous, key)),
  )
  const tally = (state: string) => states.filter((s) => s === state).length
  const versus = previous
    ? `vs #${columns.indexOf(previous) + 1} · +${tally('added')} ~${tally('changed')} −${tally('removed')}`
    : 'Baseline'
  return `<th><b>#${i + 1}</b> ${esc(url === undefined ? '—' : pagePath(url))}${
    newPage ? ' <span class="tag">New page</span>' : ''
  } <span class="muted line">${esc(new Date(request.sentAt).toLocaleTimeString())} ${esc(
    recordingOffset(request.sentAt - startedAt),
  )} · Hit ${hit} of ${of}</span> <span class="muted line">${esc(versus)}</span></th>`
}

const pageHost = ({ request }: Column) => request.page && new URL(request.page.url).hostname

/** Event, Suite and (when Hits come from several hosts) Host, each marked where it changed from the column before. */
function hitDetailsHtml(columns: Column[]) {
  const details: [string, string, (column: Column) => string | undefined][] = [
    ['event', 'Event', ({ event }) => event.name],
    ['suite', 'Suite', ({ suite }) => suite],
  ]
  if (new Set(columns.map(pageHost)).size > 1) details.push(['host', 'Host', pageHost])
  const toggle = `<tr class="hit-toggle"><th colspan="${columns.length + 1}"><label for="hit-details">Hit details</label></th></tr>`
  return (
    toggle +
    details
      .map(
        ([id, label, value]) =>
          `<tr class="hit" data-detail="${id}"><th>${label}</th>${columns
            .map((column, i) => {
              const changed = i > 0 && value(column) !== value(columns[i - 1])
              return `<td${changed ? ' class="changed"' : ''}>${esc(value(column) ?? '—')}</td>`
            })
            .join('')}</tr>`,
      )
      .join('')
  )
}

const COMPARISON_STYLES = `
body{max-width:none;display:grid;grid-template-columns:auto 1fr;gap:0 16px;align-items:start}
header{grid-column:1/-1}
nav{display:flex;flex-direction:column;gap:2px;margin-top:8px;position:sticky;top:8px}
nav label{padding:2px 8px;cursor:pointer;white-space:nowrap}
main{overflow-x:auto}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
${FILTERS.map(({ id }) => `#filter-${id}:checked~nav label[for="filter-${id}"]{background:var(--primary-tint);color:var(--primary)}#filter-${id}:focus-visible~nav label[for="filter-${id}"]{outline:2px solid var(--primary)}`).join('\n')}
#hit-details:not(:checked)~main tr.hit{display:none}
.hit-toggle label{cursor:pointer;font-family:system-ui,sans-serif}
.hit-toggle label::before{content:'▾ '}
#hit-details:not(:checked)~main .hit-toggle label::before{content:'▸ '}
#hit-details:focus-visible~main .hit-toggle label{outline:2px solid var(--primary)}
tr.hit td.changed{background:var(--primary-tint);color:var(--primary)}
${FILTERS.slice(1)
  .map(
    ({ id }) =>
      `#filter-${id}:checked~main tr[data-category]:not([data-category="${id}"]){display:none}`,
  )
  .join('\n')}
.card{margin-top:8px;padding:12px;border:1px solid var(--border);color:var(--text-muted)}
table{margin-top:8px;border-collapse:collapse;font-size:12px}
th,td{border:1px solid var(--border);padding:2px 6px;text-align:left;vertical-align:top;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:320px;word-break:break-all}
thead th{background:var(--surface-sunken)}
.tag{margin-right:4px;padding:0 4px;background:var(--surface-sunken);font-family:system-ui,sans-serif}
.added .tag{background:var(--primary-tint);color:var(--primary)}
.changed .tag{background:var(--primary);color:var(--surface)}
.removed .tag{background:var(--destructive);color:var(--surface)}
.none,s{color:var(--text-muted)}
td details{margin:0;border:0}
td summary{padding:0}
s,.line{display:block}
`
