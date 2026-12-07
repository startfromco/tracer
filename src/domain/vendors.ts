import { adobeVendor } from './adobe'
import { type CapturedRequest, isJsonDocument, requestPayload } from './captured-request'
import { ga4Vendor } from './ga4'
import { splitHits } from './hit'
import type { DecodedEvent, Vendor } from './vendor'

/** Detection runs in this order (SOURCE.md §7). */
export const VENDORS: Vendor[] = [ga4Vendor, adobeVendor]

/**
 * The first Vendor that recognises the request; undefined means an API Call. A JSON Payload is always one.
 * A Payload with no URL, or a pasted one, falls back to its keys (SOURCE.md §7.4).
 */
export function detectVendor(
  url: string | undefined,
  payload: string,
  pasted = url === undefined,
): Vendor | undefined {
  if (isJsonDocument(payload)) return undefined
  const vendor = VENDORS.find((v) => v.detect(url, payload))
  return vendor ?? (pasted ? detectVendorByKeys(payload) : undefined)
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

const decoded = new WeakMap<CapturedRequest, { vendor?: Vendor; events: DecodedEvent[] }>()

/** The request's Vendor and decoded Events, worked out once per record: stored records are never changed, and lists ask on every render. */
export function decodeRequest(request: CapturedRequest) {
  let result = decoded.get(request)
  if (!result) {
    const vendor = requestVendor(request)
    result = { vendor, events: vendor?.decode(requestPayload(request)) ?? [] }
    decoded.set(request, result)
  }
  return result
}

/** The Vendor whose dictionary recognises at least 2, and at least half, of the first Hit's distinct keys. */
function detectVendorByKeys(payload: string): Vendor | undefined {
  const hit = splitHits(payload)[0] ?? ''
  let best: { vendor: Vendor; known: number } | undefined
  for (const vendor of VENDORS) {
    const params = vendor.decode(hit)[0]?.params ?? []
    const keys = new Set(params.map((p) => p.key))
    const known = new Set(params.filter((p) => p.category !== 'unrecognized').map((p) => p.key))
      .size
    // Strictly greater keeps the earlier Vendor on a tie.
    if (known >= 2 && known * 2 >= keys.size && known > (best?.known ?? 0)) best = { vendor, known }
  }
  return best?.vendor
}
