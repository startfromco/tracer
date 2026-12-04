import { detectValueType, hitPairs, safeDecode, splitHits } from './hit'
import type { DecodedParam, ParamCategory, Vendor } from './vendor'

// SOURCE.md §7.1; the source says 38 keys but lists these 39.
const COMMON_LABELS: Record<string, string> = {
  v: 'Protocol version',
  tid: 'Measurement ID',
  gtm: 'GTM container hash',
  _p: 'Page load ID',
  cid: 'Client ID',
  uid: 'User ID',
  sid: 'Session ID',
  sct: 'Session count',
  seg: 'Session engaged',
  _s: 'Hit sequence number',
  dl: 'Document location',
  dt: 'Document title',
  dr: 'Document referrer',
  ul: 'User language',
  sr: 'Screen resolution',
  vp: 'Viewport size',
  en: 'Event name',
  cu: 'Currency',
  _et: 'Engagement time (ms)',
  _fv: 'First visit',
  _nsi: 'New session ID',
  _ss: 'Session start',
  ir: 'Ignore referrer',
  tt: 'Traffic type',
  gclid: 'Google Click ID',
  dbg: 'Debug mode',
  uaa: 'UA architecture',
  uab: 'UA bitness',
  uafvl: 'UA full version list',
  uam: 'UA model',
  uamb: 'UA mobile',
  uap: 'UA platform',
  uapv: 'UA platform version',
  uaw: 'UA WOW64',
  gcs: 'Consent state',
  gcd: 'Consent default',
  npa: 'Non-personalized ads',
  dma: 'DMA compliance',
  dma_cps: 'DMA consent purposes',
}

const PREFIXES: [RegExp, ParamCategory][] = [
  [/^epn?\./, 'event'],
  [/^upn?\./, 'user'],
]

const SECTION_ORDER = ['event', 'user', 'unrecognized', 'common']

// Within the Event section: en, cu, product items, then Event Params.
function eventRank(key: string, category: ParamCategory): number {
  if (key === 'en') return 0
  if (key === 'cu') return 1
  if (/^pr\d+$/.test(key)) return 2
  return category === 'event' ? 3 : 4
}

function decodeParam([rawKey, rawValue]: [string, string]): DecodedParam {
  const key = safeDecode(rawKey)
  const decodedValue = safeDecode(rawValue)
  const prefix = PREFIXES.find(([pattern]) => pattern.test(key))
  const label = COMMON_LABELS[key]
  const category: ParamCategory = prefix ? prefix[1] : label ? 'common' : 'unrecognized'
  const section = key === 'en' || key === 'cu' || /^pr\d+$/.test(key) ? 'event' : category
  const { type, prettyValue } = detectValueType(decodedValue)
  return {
    key,
    displayKey: prefix ? key.replace(prefix[0], '') : key,
    ...(label && { label }),
    category,
    section,
    decodedValue,
    valueType: type,
    ...(prettyValue !== undefined && { prettyValue }),
  }
}

const GA4_PATHS = ['/g/collect', '/mp/collect', '/r/collect', '/j/collect']
// A bare `/collect` is used by other tools too (Microsoft Clarity), so it counts only on a Google host.
const GOOGLE_HOST = /(^|\.)(google-analytics\.com|analytics\.google\.com)$/

function parseUrl(url: string | undefined): URL | undefined {
  try {
    return url === undefined ? undefined : new URL(url)
  } catch {
    return undefined
  }
}

export const ga4Vendor: Vendor = {
  id: 'ga',
  displayName: 'GA4',
  shortName: 'GA4',
  paramSections: [
    { id: 'event', title: 'Event', plumbing: false },
    { id: 'user', title: 'User properties', plumbing: false },
    { id: 'unrecognized', title: 'Unrecognized', plumbing: false },
    { id: 'common', title: 'Common', plumbing: true },
  ],
  detect(url, payload) {
    const parsed = parseUrl(url)
    const path = parsed?.pathname ?? ''
    if (GA4_PATHS.some((p) => path.includes(p))) return true
    if (path.includes('/collect') && GOOGLE_HOST.test(parsed?.hostname ?? '')) return true
    const first = new Map(hitPairs(splitHits(payload)[0] ?? '').map(([k, v]) => [k, safeDecode(v)]))
    return /^[12]$/.test(first.get('v') ?? '') && /^(G|UA|GT)-/i.test(first.get('tid') ?? '')
  },
  decode(payload) {
    return splitHits(payload).map((hit) => {
      const params = hitPairs(hit)
        .map(decodeParam)
        .map((param, index) => ({ param, index }))
        .sort(
          (a, b) =>
            SECTION_ORDER.indexOf(a.param.section) - SECTION_ORDER.indexOf(b.param.section) ||
            eventRank(a.param.key, a.param.category) - eventRank(b.param.key, b.param.category) ||
            a.index - b.index,
        )
        .map(({ param }) => param)
      return { name: params.find((p) => p.key === 'en')?.decodedValue ?? 'Unknown event', params }
    })
  },
}
