import { detectValueType, splitHits } from './hit'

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
