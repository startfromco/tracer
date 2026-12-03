import { type CapturedRequest, isJsonDocument, requestPayload } from './captured-request'
import { detectVendor } from './vendors'

/**
 * The Captured Request a pasted text becomes (SOURCE.md §9): a bare query string or body,
 * or an `http(s)://` URL on line 1 whose query is prefixed onto any body lines after it.
 */
export function manualPaste(
  text: string,
  { id, tabId, sentAt }: Pick<CapturedRequest, 'id' | 'tabId' | 'sentAt'>,
): CapturedRequest {
  const trimmed = text.trim()
  const [first, ...rest] = trimmed.split(/\r?\n/)
  const url = /^https?:\/\//i.test(first) ? URL.parse(first.trim()) : null
  return {
    id,
    tabId,
    sentAt,
    source: 'manual',
    method: 'MANUAL',
    url: url ? first.trim() : '',
    query: url?.search.slice(1) ?? '',
    requestBody: url ? rest.join('\n') : trimmed,
    matchedPattern: '',
    resourceType: '',
  }
}

/** The Vendor of a Captured Request; a Manual Paste falls back to its keys (SOURCE.md §7.4). */
export function requestVendor(request: CapturedRequest) {
  const pasted = request.source === 'manual'
  return detectVendor(
    pasted && !request.url ? undefined : request.url,
    requestPayload(request),
    pasted,
  )
}

/** How Tracer will read a paste, announced live in the paste dialog. */
export function pastePreview(text: string): string {
  const request = manualPaste(text, { id: '', tabId: 0, sentAt: 0 })
  const payload = requestPayload(request)
  const vendor = requestVendor(request)
  if (vendor) {
    const hits = vendor.decode(payload).length
    return `${vendor.displayName} · ${hits} ${hits === 1 ? 'hit' : 'hits'}`
  }
  return isJsonDocument(payload)
    ? 'JSON body, so it will be shown raw.'
    : 'Not a GA4 or Adobe Analytics hit, so it will be shown raw.'
}
