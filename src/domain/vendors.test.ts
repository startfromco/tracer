import { expect, test } from 'vitest'
import { detectVendor, VENDORS } from './vendors'

test('GA4 is first in the Vendor registry', () => {
  expect(VENDORS[0].displayName).toBe('GA4')
})

test('detectVendor returns the first Vendor that recognises the request, else undefined', () => {
  expect(detectVendor('https://www.google-analytics.com/g/collect', 'en=x')?.id).toBe('ga')
  expect(detectVendor('https://example.com/api', '{"a":1}')).toBeUndefined()
})
