import { detectValueType, splitHits } from './hit'
import type { PageVisitRef } from './page-visits'

/** One observed request that matched an active Match Pattern (GLOSSARY: Captured Request). */
export interface CapturedRequest {
  id: string
  tabId: number
  method: string
  url: string
  /** The URL's query string without the leading `?`. */
  query: string
  /** Sent Time, epoch milliseconds. */
  sentAt: number
  matchedPattern: string
  /** Chrome's resource type, e.g. `xmlhttprequest`, `image`, `ping`. */
  resourceType: string
  /** Origin of the document that sent the request, as Chrome reports it. */
  initiator?: string
  /** Form bodies URL-encoded; raw bodies decoded as UTF-8, first 256 KB only. */
  requestBody?: string
  /** As Chrome reports them, including `Cookie`; best-effort, not wire-exact. */
  requestHeaders?: HttpHeader[]
  /** Set when webRequest saw no headers, so these are only the ones the page could see. */
  requestHeadersSource?: 'pageHook'
  statusCode?: number
  statusLine?: string
  responseHeaders?: HttpHeader[]
  /** Set when webRequest saw no response, so status and headers are what the page could see. */
  responseHeadersSource?: 'pageHook'
  /** Text response body from the page-hook; absent for beacons, opaque or non-text responses. */
  responseBody?: string
  /** Set when the page-hook cut `responseBody` to its first 100 KB. */
  responseBodyTruncated?: true
  /** Chrome's error string when the request failed, e.g. `net::ERR_BLOCKED_BY_CLIENT`. */
  error?: string
  recordingId?: string
  /** Set on a Manual Paste, whose `url` is the pasted URL or empty. */
  source?: 'manual'
  /** The top-level Page Visit active at Sent Time; absent if the tab had no landing yet. */
  page?: PageVisitRef
}

export interface HttpHeader {
  name: string
  value?: string
}

/** True for text that parses as a JSON object or array. */
export function isJsonDocument(text: string): boolean {
  return detectValueType(text).type === 'json'
}

/** The request's query and body as one Payload (SOURCE.md §5.5). */
export function requestPayload({
  query,
  requestBody,
}: Pick<CapturedRequest, 'query' | 'requestBody'>): string {
  if (!requestBody?.trim()) return query
  if (isJsonDocument(requestBody)) return requestBody.trim()
  if (!query) return requestBody
  // One Hit per body line, each carrying the shared query (GA4 batches).
  return splitHits(requestBody)
    .map((line) => `${query}&${line}`)
    .join('\n')
}

const REQUIRED_STRINGS = ['id', 'method', 'url', 'query', 'matchedPattern', 'resourceType'] as const
const OPTIONAL_STRINGS = [
  'initiator',
  'requestBody',
  'statusLine',
  'responseBody',
  'error',
  'recordingId',
] as const

/** Guard on records read back from IndexedDB (#14 trust boundaries). */
export function isCapturedRequest(value: unknown): value is CapturedRequest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    REQUIRED_STRINGS.every((key) => typeof record[key] === 'string') &&
    OPTIONAL_STRINGS.every((key) => record[key] === undefined || typeof record[key] === 'string') &&
    typeof record.tabId === 'number' &&
    typeof record.sentAt === 'number' &&
    (record.statusCode === undefined || typeof record.statusCode === 'number') &&
    isOptionalHeaders(record.requestHeaders) &&
    isOptionalHeaders(record.responseHeaders) &&
    [record.requestHeadersSource, record.responseHeadersSource].every(
      (source) => source === undefined || source === 'pageHook',
    ) &&
    (record.source === undefined || record.source === 'manual') &&
    (record.responseBodyTruncated === undefined || record.responseBodyTruncated === true) &&
    (record.page === undefined || isPageVisitRef(record.page))
  )
}

export const isPageVisitRef = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as PageVisitRef).visitId === 'string' &&
  typeof (value as PageVisitRef).url === 'string'

const isOptionalHeaders = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) &&
    value.every(
      (header) =>
        typeof header === 'object' &&
        header !== null &&
        typeof header.name === 'string' &&
        (header.value === undefined || typeof header.value === 'string'),
    ))

/**
 * A request's title (SOURCE.md §8.2), given its decoded events: the first event name, else the
 * URL pathname; undefined for a Manual Paste with neither.
 */
export const requestTitle = (request: CapturedRequest, events: { name: string }[]) =>
  events[0]?.name ?? URL.parse(request.url)?.pathname
