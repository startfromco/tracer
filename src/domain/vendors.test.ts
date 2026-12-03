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
