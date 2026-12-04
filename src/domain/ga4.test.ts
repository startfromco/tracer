import { expect, test } from 'vitest'
import { ga4Vendor } from './ga4'

const COMMON_KEYS =
  'v tid gtm _p cid uid sid sct seg _s dl dt dr ul sr vp en cu _et _fv _nsi _ss ir tt gclid dbg uaa uab uafvl uam uamb uap uapv uaw gcs gcd npa dma dma_cps'.split(
    ' ',
  )

const decodeOne = (hit: string) => {
  const [event] = ga4Vendor.decode(hit)
  return event
}

test('the public display name is GA4', () => {
  expect(ga4Vendor.displayName).toBe('GA4')
})

test('the 39 Common keys are Common, each with a friendly label', () => {
  expect(COMMON_KEYS).toHaveLength(39)
  const { params } = decodeOne(COMMON_KEYS.map((key) => `${key}=x`).join('&'))
  for (const param of params) {
    expect(param.category, param.key).toBe('common')
    expect(param.label, param.key).toMatch(/\S/)
    expect(param.label, param.key).not.toBe(param.key)
  }
  expect(params).toHaveLength(39)
})

test('ep./epn. are Event Params and up./upn. are User Properties, shown without the prefix', () => {
  const { params } = decodeOne('ep.page_type=home&epn.value=9&up.plan=pro&upn.age=30&zz=1')
  expect(params.map((p) => [p.displayKey, p.category])).toEqual([
    ['page_type', 'event'],
    ['value', 'event'],
    ['plan', 'user'],
    ['age', 'user'],
    ['zz', 'unrecognized'],
  ])
  expect(params.map((p) => p.key)).toEqual([
    'ep.page_type',
    'epn.value',
    'up.plan',
    'upn.age',
    'zz',
  ])
})

test('the event name is the value of en, else Unknown event', () => {
  expect(decodeOne('v=2&en=page_view').name).toBe('page_view')
  expect(decodeOne('v=2&tid=G-1').name).toBe('Unknown event')
})

test('parameters come in reading order with Common marked as plumbing', () => {
  const { params } = decodeOne('v=2&zz=1&up.plan=pro&ep.a=1&pr1=id1&cu=EUR&en=purchase&tid=G-1')
  expect(params.map((p) => [p.key, p.section])).toEqual([
    ['en', 'event'],
    ['cu', 'event'],
    ['pr1', 'event'],
    ['ep.a', 'event'],
    ['up.plan', 'user'],
    ['zz', 'unrecognized'],
    ['v', 'common'],
    ['tid', 'common'],
  ])
  expect(ga4Vendor.paramSections).toEqual([
    { id: 'event', title: 'Event', plumbing: false },
    { id: 'user', title: 'User properties', plumbing: false },
    { id: 'unrecognized', title: 'Unrecognized', plumbing: false },
    { id: 'common', title: 'Common', plumbing: true },
  ])
})

test('a multi-line payload decodes to one Event per line', () => {
  expect(ga4Vendor.decode('en=page_view\nen=scroll').map((e) => e.name)).toEqual([
    'page_view',
    'scroll',
  ])
})

test('keys and values are decoded and typed', () => {
  const { params } = decodeOne('ep.title=Hello+W%C3%B6rld&epn.n=3&ep.j=%7B%22a%22%3A1%7D&ep.b=true')
  expect(params.map((p) => [p.decodedValue, p.valueType])).toEqual([
    ['Hello Wörld', 'string'],
    ['3', 'number'],
    ['{"a":1}', 'json'],
    ['true', 'boolean'],
  ])
  expect(params[2].prettyValue).toBe('{\n  "a": 1\n}')
})

test.each([
  'https://www.google-analytics.com/g/collect?v=2',
  'https://region1.analytics.google.com/mp/collect',
  'https://www.google-analytics.com/collect',
  'https://www.google-analytics.com/r/collect',
  'https://www.google-analytics.com/j/collect',
  'https://proxy.example.com/metrics/g/collect',
])('a request to %s is GA4 on any host', (url) => {
  expect(ga4Vendor.detect(url, '')).toBe(true)
})

test('a bare /collect off a Google host is GA4 only when its Payload says so', () => {
  expect(ga4Vendor.detect('https://sgtm.example.com/collect', 'v=2&tid=G-ABC123&en=x')).toBe(true)
  // Microsoft Clarity posts a compressed binary body to /collect.
  expect(ga4Vendor.detect('https://p.clarity.ms/collect', '\u001f\u008b\u0008binary')).toBe(false)
})

test.each(['v=2&tid=G-ABC123&en=page_view', 'v=1&tid=UA-1-1', 'tid=gt-XYZ&v=2'])(
  'a first Hit of %s is GA4 whatever the URL',
  (payload) => {
    expect(ga4Vendor.detect('https://example.com/track', `${payload}\nen=x`)).toBe(true)
    expect(ga4Vendor.detect(undefined, payload)).toBe(true)
  },
)

test.each([
  ['https://example.com/api/users', 'v=2&tid=AW-1'],
  ['https://example.com/api/users', 'v=3&tid=G-1'],
  ['https://example.com/api/users', 'en=x\nv=2&tid=G-1'],
  ['https://example.com/api/users', ''],
  [undefined, 'tid=G-1'],
])('%s with %s is not GA4', (url, payload) => {
  expect(ga4Vendor.detect(url, payload)).toBe(false)
})
