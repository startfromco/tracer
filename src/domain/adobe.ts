import { detectValueType, hitPairs, safeDecode, splitHits } from './hit'
import type { DecodedParam, ParamCategory, Vendor } from './vendor'

// SOURCE.md §7.2; the source says 43 keys but lists these 45.
const COMMON_KEYS = new Set(
  'AQB AQE ndh ce ns rsid cl g pageURL pageName pageType server ch c cc t s bw bh j v k mid aid vid vidn events purchaseID products pe pev1 pev2 pev3 xact vmk vvp pf fid mcorgid aamlh aamb lrt sdid ts r'.split(
    ' ',
  ),
)

// Common keys read in the Event section, in this order, ahead of props and lists.
const EVENT_KEYS =
  'pageName pe pev1 pev2 pev3 events products purchaseID xact cc ch pageType server'.split(' ')

const RENAMES: [RegExp, string, ParamCategory][] = [
  [/^c([1-9]\d{0,2})$/, 'prop', 'event'],
  [/^l([1-9]\d{0,2})$/, 'list', 'event'],
  [/^v([1-9]\d{0,2})$/, 'eVar', 'user'],
  [/^h([1-9]\d?)$/, 'hier', 'user'],
]

const SECTION_ORDER = ['event', 'user', 'unrecognized', 'common']

function decodeParam([rawKey, rawValue]: [string, string]): DecodedParam {
  const key = safeDecode(rawKey)
  const decodedValue = safeDecode(rawValue)
  const rename = RENAMES.map(([pattern, name, category]) => {
    const match = pattern.exec(key)
    return match && { displayKey: name + match[1], category }
  }).find(Boolean)
  const category: ParamCategory =
    rename?.category ?? (COMMON_KEYS.has(key) ? 'common' : 'unrecognized')
  const { type, prettyValue } = detectValueType(decodedValue)
  return {
    key,
    displayKey: rename?.displayKey ?? key,
    category,
    section: EVENT_KEYS.includes(key) ? 'event' : category,
    decodedValue,
    valueType: type,
    ...(prettyValue !== undefined && { prettyValue }),
  }
}

// Listed Event keys first, in their fixed order, then props and lists as sent.
const eventRank = (key: string) => {
  const at = EVENT_KEYS.indexOf(key)
  return at === -1 ? EVENT_KEYS.length : at
}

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
  paramSections: [
    { id: 'event', title: 'Event', plumbing: false },
    { id: 'user', title: 'User properties', plumbing: false },
    { id: 'unrecognized', title: 'Unrecognized', plumbing: false },
    { id: 'common', title: 'Common', plumbing: true },
  ],
  detect(url, payload) {
    const parsed = parseUrl(url)
    if (parsed && /(^|\.)(omtrdc|2o7)\.net$/.test(parsed.hostname)) return true
    if (parsed?.pathname.includes('/b/ss/')) return true
    const keys = new Set(hitPairs(splitHits(payload)[0] ?? '').map(([k]) => safeDecode(k)))
    return keys.has('AQB') || (keys.has('pageName') && keys.has('ns'))
  },
  decode(payload) {
    return splitHits(payload).map((hit) => {
      const params = hitPairs(hit)
        .map(decodeParam)
        .map((param, index) => ({ param, index }))
        .sort(
          (a, b) =>
            SECTION_ORDER.indexOf(a.param.section) - SECTION_ORDER.indexOf(b.param.section) ||
            eventRank(a.param.key) - eventRank(b.param.key) ||
            a.index - b.index,
        )
        .map(({ param }) => param)
      const value = (key: string) => params.find((p) => p.key === key)?.decodedValue || undefined
      const name = value('pageName') ?? value('events')?.split(',')[0] ?? value('pev1')
      return { name: name || 'Unknown event', params }
    })
  },
}
