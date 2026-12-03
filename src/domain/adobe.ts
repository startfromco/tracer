import { hitPairs, safeDecode, splitHits } from './hit'
import type { Vendor } from './vendor'

function parseUrl(url: string | undefined): URL | undefined {
  try {
    return url === undefined ? undefined : new URL(url)
  } catch {
    return undefined
  }
}

export const adobeVendor: Vendor = {
  id: 'adobe',
  displayName: 'Adobe Analytics',
  shortName: 'Adobe',
  paramSections: [],
  detect(url, payload) {
    const parsed = parseUrl(url)
    if (parsed && /(^|\.)(omtrdc|2o7)\.net$/.test(parsed.hostname)) return true
    if (parsed?.pathname.includes('/b/ss/')) return true
    const keys = new Set(hitPairs(splitHits(payload)[0] ?? '').map(([k]) => safeDecode(k)))
    return keys.has('AQB') || (keys.has('pageName') && keys.has('ns'))
  },
  decode: () => [],
}
