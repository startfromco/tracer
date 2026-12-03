import { expect, test } from 'vitest'
import { requestPayload } from './captured-request'
import { manualPaste, pastePreview } from './manual-paste'

const paste = (text: string) => manualPaste(text, { id: 'p1', tabId: 4, sentAt: 1000 })

test('a Manual Paste is a Captured Request marked manual, with method MANUAL', () => {
  expect(paste('en=page_view')).toMatchObject({
    id: 'p1',
    tabId: 4,
    sentAt: 1000,
    source: 'manual',
    method: 'MANUAL',
    url: '',
  })
})

test('a bare query string, one line or several, is the Payload as pasted', () => {
  expect(requestPayload(paste('  en=page_view&tid=G-1  '))).toBe('en=page_view&tid=G-1')
  expect(requestPayload(paste('en=a&cid=1\nen=b&cid=1'))).toBe('en=a&cid=1\nen=b&cid=1')
})

test('a full hit URL keeps the URL and takes its query as the Payload', () => {
  const request = paste('https://www.google-analytics.com/g/collect?v=2&en=page_view')
  expect(request.url).toBe('https://www.google-analytics.com/g/collect?v=2&en=page_view')
  expect(requestPayload(request)).toBe('v=2&en=page_view')
})

test('a URL followed by body lines prefixes the URL query onto every body line', () => {
  const request = paste('https://a.test/g/collect?v=2&tid=G-1\nen=page_view\nen=scroll')
  expect(request.url).toBe('https://a.test/g/collect?v=2&tid=G-1')
  expect(requestPayload(request)).toBe('v=2&tid=G-1&en=page_view\nv=2&tid=G-1&en=scroll')
})

test('raw JSON and other text are kept as pasted', () => {
  expect(requestPayload(paste('{"a": 1}'))).toBe('{"a": 1}')
  expect(requestPayload(paste('hello world'))).toBe('hello world')
})

test('the preview names the Vendor and counts the Hits', () => {
  expect(pastePreview('https://a.test/g/collect?v=2&tid=G-1&en=page_view')).toBe('GA4 · 1 hit')
  expect(pastePreview('pageName=Home&events=event1&c1=x\npageName=Cart&events=event2&c1=y')).toBe(
    'Adobe Analytics · 2 hits',
  )
})

test('the preview says JSON and unrecognised text will be shown raw', () => {
  expect(pastePreview('{"v": "2"}')).toBe('JSON body, so it will be shown raw.')
  expect(pastePreview('hello')).toBe('Not a GA4 or Adobe Analytics hit, so it will be shown raw.')
})

test('a pasted URL that no Vendor recognises still falls back to the keys', () => {
  expect(pastePreview('https://proxy.test/track?en=page_view&dl=x&cid=1')).toBe('GA4 · 1 hit')
})
