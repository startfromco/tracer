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
  /** Form bodies URL-encoded; raw bodies decoded as UTF-8, first 256 KB only. */
  requestBody?: string
  /** As Chrome reports them, including `Cookie`; best-effort, not wire-exact. */
  requestHeaders?: HttpHeader[]
  statusCode?: number
  statusLine?: string
  responseHeaders?: HttpHeader[]
  /** Chrome's error string when the request failed, e.g. `net::ERR_BLOCKED_BY_CLIENT`. */
  error?: string
  recordingId?: string
}

export interface HttpHeader {
  name: string
  value?: string
}
