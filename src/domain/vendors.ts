import { adobeVendor } from './adobe'
import { ga4Vendor } from './ga4'
import type { Vendor } from './vendor'

/** Detection runs in this order (SOURCE.md §7). */
export const VENDORS: Vendor[] = [ga4Vendor, adobeVendor]

/** The first Vendor that recognises the request; undefined means an API Call. */
export function detectVendor(url: string | undefined, payload: string): Vendor | undefined {
  return VENDORS.find((vendor) => vendor.detect(url, payload))
}
