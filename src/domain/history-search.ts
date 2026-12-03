// History search and kind filter (SOURCE.md §10.3).

import { type CapturedRequest, requestPayload } from './captured-request'
import { requestVendor } from './manual-paste'
import { pagePath } from './page-visits'

/** A filter chip's kind: a Vendor's short name, or API for an API Call. */
export const requestKind = (request: CapturedRequest) => requestVendor(request)?.shortName ?? 'API'

const KINDS = ['GA4', 'Adobe', 'API']

/** The kinds the history holds, in chip order. */
export const historyKinds = (requests: CapturedRequest[]) => {
  const present = new Set(requests.map(requestKind))
  return KINDS.filter((kind) => present.has(kind))
}

/** The text a search matches against, lower-cased. */
function searchText(request: CapturedRequest): string {
  const vendor = requestVendor(request)
  const events = vendor?.decode(requestPayload(request)) ?? []
  const page = request.page && new URL(request.page.url)
  return [
    // The row title is the first event name, else the URL pathname, else this (a Manual Paste with no URL).
    URL.parse(request.url)?.pathname ?? 'Pasted payload',
    request.url,
    request.method,
    request.matchedPattern,
    request.page?.url,
    page && pagePath(page.href),
    page?.hostname,
    vendor?.displayName,
    ...events.map((event) => event.name),
  ]
    .join('\n')
    .toLowerCase()
}

/** Requests whose text holds `search` (case-insensitive) and, when given, of that `kind`. */
export function filterHistory<T extends CapturedRequest>(
  requests: T[],
  search: string,
  kind?: string,
): T[] {
  const needle = search.trim().toLowerCase()
  return requests.filter(
    (request) =>
      (!kind || requestKind(request) === kind) && (!needle || searchText(request).includes(needle)),
  )
}
