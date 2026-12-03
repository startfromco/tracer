import { expect, test } from 'vitest'
import { detectVendor, VENDORS } from './vendors'

test('the Vendor registry is GA4, then Adobe', () => {
  expect(VENDORS.map((v) => v.id)).toEqual(['ga', 'adobe'])
})

test('detectVendor returns the first Vendor that recognises the request, else undefined', () => {
  expect(detectVendor('https://www.google-analytics.com/g/collect', 'en=x')?.id).toBe('ga')
  expect(detectVendor('https://example.sc.omtrdc.net/b/ss/rs/1', 'pageName=x')?.id).toBe('adobe')
  // Both match; GA4 is checked first.
  expect(detectVendor('https://example.sc.omtrdc.net/collect', 'AQB=1')?.id).toBe('ga')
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
