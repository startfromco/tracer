import { adobeVendor } from './adobe'
import { isJsonDocument } from './captured-request'
import { ga4Vendor } from './ga4'
import type { Vendor } from './vendor'

/** Detection runs in this order (SOURCE.md §7). */
export const VENDORS: Vendor[] = [ga4Vendor, adobeVendor]

/** The first Vendor that recognises the request; undefined means an API Call. A JSON Payload is always one. */
export function detectVendor(url: string | undefined, payload: string): Vendor | undefined {
  if (isJsonDocument(payload)) return undefined
  return VENDORS.find((vendor) => vendor.detect(url, payload))
}
