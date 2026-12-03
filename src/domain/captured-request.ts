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
  recordingId?: string
}
