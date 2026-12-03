import { expect, test } from 'vitest'
import { adobeVendor } from './adobe'

test('the public display name is Adobe Analytics, short Adobe', () => {
  expect(adobeVendor.displayName).toBe('Adobe Analytics')
  expect(adobeVendor.shortName).toBe('Adobe')
})

test.each([
  ['https://example.sc.omtrdc.net/x', ''],
  ['https://omtrdc.net/x', ''],
  ['https://example.112.2o7.net/x', ''],
  ['https://metrics.example.com/b/ss/rsid1/1/JS-2.22.0', ''],
  ['https://metrics.example.com/track', 'AQB=1&pageName=home&AQE=1'],
  ['https://metrics.example.com/track', 'pageName=home&ns=acme'],
  [undefined, 'ns=acme&pageName=home\nzz=1'],
])('%s with %s is Adobe', (url, payload) => {
  expect(adobeVendor.detect(url, payload)).toBe(true)
})

test.each([
  ['https://notomtrdc.net/x', ''],
  ['https://example.com/api', 'pageName=home'],
  ['https://example.com/api', 'zz=1\nAQB=1'],
  ['https://example.com/api', ''],
  [undefined, 'ns=acme'],
])('%s with %s is not Adobe', (url, payload) => {
  expect(adobeVendor.detect(url, payload)).toBe(false)
})

const COMMON_KEYS =
  'AQB AQE ndh ce ns rsid cl g pageURL pageName pageType server ch c cc t s bw bh j v k mid aid vid vidn events purchaseID products pe pev1 pev2 pev3 xact vmk vvp pf fid mcorgid aamlh aamb lrt sdid ts r'.split(
    ' ',
  )

const decodeOne = (hit: string) => {
  const [event] = adobeVendor.decode(hit)
  return event
}

test('the curated keys of §7.2 are Common', () => {
  const { params } = decodeOne(COMMON_KEYS.map((key) => `${key}=x`).join('&'))
  expect(params).toHaveLength(COMMON_KEYS.length)
  for (const param of params) expect(param.category, param.key).toBe('common')
})

test('props, lists, eVars and hiers are renamed; everything else is Unrecognized', () => {
  const { params } = decodeOne('c1=a&l999=b&v7=c&h99=d&c1000=e&h100=f&c0=g&zz=h')
  expect(params.map((p) => [p.key, p.displayKey, p.category])).toEqual([
    ['c1', 'prop1', 'event'],
    ['l999', 'list999', 'event'],
    ['v7', 'eVar7', 'user'],
    ['h99', 'hier99', 'user'],
    ['c1000', 'c1000', 'unrecognized'],
    ['h100', 'h100', 'unrecognized'],
    ['c0', 'c0', 'unrecognized'],
    ['zz', 'zz', 'unrecognized'],
  ])
})

test.each([
  ['pageName=Home&events=purchase,event1&pev1=link', 'Home'],
  ['events=purchase%2Cevent1&pev1=link', 'purchase'],
  ['events=scAdd,prodView', 'scAdd'],
  ['pev1=link', 'link'],
  ['zz=1', 'Unknown event'],
])('the event name of %s is %s', (hit, name) => {
  expect(decodeOne(hit).name).toBe(name)
})

test('parameters come in reading order with Common marked as plumbing', () => {
  const { params } = decodeOne(
    'AQB=1&zz=1&v1=a&c2=b&server=s&pageType=t&ch=h&cc=USD&xact=x&purchaseID=p&products=pr&events=e&pev3=3&pev2=2&pev1=1&pe=lnk_o&l1=l&pageName=Home&h1=y&rsid=r',
  )
  expect(params.map((p) => [p.key, p.section])).toEqual([
    ['pageName', 'event'],
    ['pe', 'event'],
    ['pev1', 'event'],
    ['pev2', 'event'],
    ['pev3', 'event'],
    ['events', 'event'],
    ['products', 'event'],
    ['purchaseID', 'event'],
    ['xact', 'event'],
    ['cc', 'event'],
    ['ch', 'event'],
    ['pageType', 'event'],
    ['server', 'event'],
    ['c2', 'event'],
    ['l1', 'event'],
    ['v1', 'user'],
    ['h1', 'user'],
    ['zz', 'unrecognized'],
    ['AQB', 'common'],
    ['rsid', 'common'],
  ])
  expect(adobeVendor.paramSections).toEqual([
    { id: 'event', title: 'Event', plumbing: false },
    { id: 'user', title: 'User properties', plumbing: false },
    { id: 'unrecognized', title: 'Unrecognized', plumbing: false },
    { id: 'common', title: 'Common', plumbing: true },
  ])
})

test('a multi-line payload decodes to one Event per line, with values decoded and typed', () => {
  const events = adobeVendor.decode('pageName=Caf%C3%A9+Home&c1=3\npageName=Cart')
  expect(events.map((e) => e.name)).toEqual(['Café Home', 'Cart'])
  expect(events[0].params.map((p) => [p.decodedValue, p.valueType])).toEqual([
    ['Café Home', 'string'],
    ['3', 'number'],
  ])
})
