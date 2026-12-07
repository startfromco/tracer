import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import { decodeRequest, detectVendor, VENDORS } from './vendors'

test('the Vendor registry is GA4, then Adobe', () => {
  expect(VENDORS.map((v) => v.id)).toEqual(['ga', 'adobe'])
})

test('detectVendor returns the first Vendor that recognises the request, else undefined', () => {
  expect(detectVendor('https://www.google-analytics.com/g/collect', 'en=x')?.id).toBe('ga')
  expect(detectVendor('https://example.sc.omtrdc.net/b/ss/rs/1', 'pageName=x')?.id).toBe('adobe')
  // Both match; GA4 is checked first.
  expect(detectVendor('https://example.sc.omtrdc.net/b/ss/rs/1', 'v=2&tid=G-1')?.id).toBe('ga')
  expect(detectVendor('https://example.com/api', '{"a":1}')).toBeUndefined()
})

test('a JSON payload is never decoded as an analytics Hit, even on a Hit URL', () => {
  expect(detectVendor('https://www.google-analytics.com/mp/collect', '{"v":"2"}')).toBeUndefined()
  expect(
    detectVendor('https://example.sc.omtrdc.net/b/ss/rs/1', '[{"pageName":"x"}]'),
  ).toBeUndefined()
})

test('a pasted payload with no URL or shape marker is recognised from its keys', () => {
  expect(detectVendor(undefined, 'en=page_view&dl=https%3A%2F%2Fx.test%2F&cid=1')?.id).toBe('ga')
  expect(detectVendor(undefined, 'pageName=Home&events=event1&c1=x')?.id).toBe('adobe')
})

test('key detection runs only when the URL and shape markers find no Vendor', () => {
  // The AQB marker says Adobe although GA4 recognises more keys.
  expect(detectVendor(undefined, 'AQB=1&en=x&dl=y&cid=z')?.id).toBe('adobe')
  // A captured request has a URL, so its keys are never consulted.
  expect(detectVendor('https://example.com/api', 'en=page_view&dl=x&cid=1')).toBeUndefined()
})

test('a Vendor must recognise at least 2, and at least half, of the distinct keys', () => {
  expect(detectVendor(undefined, 'en=x&foo=1')).toBeUndefined()
  expect(detectVendor(undefined, 'en=x&dl=y&a=1&b=2&d=3')).toBeUndefined()
  expect(detectVendor(undefined, 'en=x&dl=y&a=1&b=2')?.id).toBe('ga')
  // Repeated keys count once.
  expect(detectVendor(undefined, 'en=x&dl=y&a=1&a=2&b=3&b=4')?.id).toBe('ga')
})

test('only the first Hit is scored', () => {
  expect(detectVendor(undefined, 'foo=1&bar=2\nen=x&dl=y&cid=z')).toBeUndefined()
})

test('the qualifying Vendor recognising the most keys wins; a tie goes to GA4', () => {
  expect(detectVendor(undefined, 'v=x&en=a&pageName=b&ch=c')?.id).toBe('adobe')
  expect(detectVendor(undefined, 'v=x&en=a&pageName=b')?.id).toBe('ga')
})

const ga: CapturedRequest = {
  id: 'r1',
  tabId: 7,
  method: 'GET',
  url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view',
  query: 'v=2&en=page_view',
  sentAt: 1000,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
}

test('a request is decoded once: the same record gives the same result object', () => {
  const first = decodeRequest(ga)
  expect(first.vendor?.id).toBe('ga')
  expect(first.events[0]?.name).toBe('page_view')
  expect(decodeRequest(ga)).toBe(first)
  // A copy is a different record, decoded on its own.
  expect(decodeRequest({ ...ga })).not.toBe(first)
})

test('an API Call decodes to no Vendor and no Events', () => {
  const api = decodeRequest({ ...ga, url: 'https://example.com/api', query: '' })
  expect(api.vendor).toBeUndefined()
  expect(api.events).toEqual([])
})
