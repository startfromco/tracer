import { expect, test } from 'vitest'
import { isRecorded, type Recording, recordBlockedReason, recordingName } from './recording'

test('a Recording is named after the hostname and the local start time', () => {
  const startedAt = new Date(2026, 9, 30, 14, 5).getTime()
  expect(recordingName('https://shop.example.com/cart?x=1', startedAt)).toBe(
    'shop.example.com – 30 Oct 2026, 14:05',
  )
})

test('single-digit days and hours are written as in the source example', () => {
  const startedAt = new Date(2026, 0, 3, 9, 7).getTime()
  expect(recordingName('http://a.test/', startedAt)).toBe('a.test – 3 Jan 2026, 09:07')
})

test.each([
  [undefined, 'This tab has no page to record'],
  ['', 'This tab has no page to record'],
  ['chrome://extensions/', "Tracer can't record chrome: pages"],
  ['file:///tmp/a.html', "Tracer can't record file: pages"],
  ['about:blank', "Tracer can't record about: pages"],
  [
    'https://chromewebstore.google.com/detail/x',
    "Chrome doesn't let extensions record the Web Store",
  ],
  [
    'https://chrome.google.com/webstore/category',
    "Chrome doesn't let extensions record the Web Store",
  ],
])('Record is blocked on %s', (url, reason) => {
  expect(recordBlockedReason(url)).toBe(reason)
})

test.each(['https://shop.example.com/', 'http://localhost:3000/', 'https://chrome.google.com/'])(
  'Record is allowed on %s',
  (url) => {
    expect(recordBlockedReason(url)).toBeUndefined()
  },
)

const recording: Recording = {
  id: 'r1',
  tabId: 1,
  url: 'https://a.test/',
  name: 'a',
  startedAt: 100,
  stoppedAt: 200,
}

test.each([
  [1, 100, true],
  [1, 200, true],
  [1, 150, true],
  [1, 99, false],
  [1, 201, false],
  [2, 150, false],
])('a request from tab %i sent at %i is in the Recording: %s', (tabId, sentAt, inside) => {
  expect(isRecorded(recording, { tabId, sentAt })).toBe(inside)
})

test('an active Recording takes every later request from its tab', () => {
  expect(isRecorded({ ...recording, stoppedAt: undefined }, { tabId: 1, sentAt: 1e12 })).toBe(true)
})
