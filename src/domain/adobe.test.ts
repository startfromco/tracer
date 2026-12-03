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
