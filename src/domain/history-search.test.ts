import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import { filterHistory, historyKinds } from './history-search'

const base = {
  tabId: 1,
  method: 'GET',
  query: '',
  sentAt: 1,
  matchedPattern: 'example.com',
  resourceType: 'xmlhttprequest',
}
const ga4: CapturedRequest = {
  ...base,
  id: 'ga4',
  url: 'https://www.google-analytics.com/g/collect?v=2&tid=G-1',
  requestBody: 'en=page_view\r\nen=Add_To_Cart',
  method: 'POST',
  page: { visitId: 'v1', url: 'https://shop.com/product/7?ref=x' },
}
const api: CapturedRequest = {
  ...base,
  id: 'api',
  url: 'https://api.shop.com/cart/items',
  matchedPattern: 'api.shop.com',
  page: { visitId: 'v2', url: 'https://blog.example.org/post' },
}
const ids = (requests: CapturedRequest[]) => requests.map((r) => r.id)
const search = (query: string) => ids(filterHistory([ga4, api], query))

test('an empty search keeps every request', () => {
  expect(search('')).toEqual(['ga4', 'api'])
  expect(search('   ')).toEqual(['ga4', 'api'])
})

test('search is a case-insensitive substring over every event name', () => {
  expect(search('add_to')).toEqual(['ga4'])
  expect(search('PAGE_VIEW')).toEqual(['ga4'])
})

test('search covers the row title, URL, method, matched pattern and Vendor display name', () => {
  expect(search('/cart/items')).toEqual(['api'])
  expect(search('post')).toEqual(['ga4', 'api'])
  expect(search('api.shop')).toEqual(['api'])
  expect(search('ga4')).toEqual(['ga4'])
})

test('search covers the page URL and the Page Visit path and hostname', () => {
  expect(search('ref=x')).toEqual(['ga4'])
  expect(search('/product/7')).toEqual(['ga4'])
  expect(search('blog.example')).toEqual(['api'])
})

test('a kind keeps only requests of that kind, combined with the search', () => {
  expect(ids(filterHistory([ga4, api], '', 'API'))).toEqual(['api'])
  expect(ids(filterHistory([ga4, api], '', 'GA4'))).toEqual(['ga4'])
  expect(ids(filterHistory([ga4, api], 'shop', 'GA4'))).toEqual(['ga4'])
  expect(ids(filterHistory([ga4, api], 'cart/items', 'GA4'))).toEqual([])
})

test('the kinds present come in chip order GA4, Adobe, API', () => {
  expect(historyKinds([api, ga4])).toEqual(['GA4', 'API'])
  expect(historyKinds([api])).toEqual(['API'])
})

test('a Manual Paste with no URL is searchable by its title, events and key-detected Vendor', () => {
  const pasted: CapturedRequest = {
    ...base,
    id: 'pasted',
    url: '',
    method: 'POST',
    requestBody: 'v=2&tid=G-1&en=sign_up',
    source: 'manual',
  }
  expect(ids(filterHistory([pasted, api], 'sign_up'))).toEqual(['pasted'])
  expect(ids(filterHistory([pasted, api], 'pasted payload'))).toEqual(['pasted'])
  expect(ids(filterHistory([pasted, api], '', 'GA4'))).toEqual(['pasted'])
})
