import { expect, test } from 'vitest'
import {
  type ConsoleObserved,
  isConsoleObserved,
  isPageRequestObserved,
  type PageRequestObserved,
  type PageResponse,
  withinBridgeLimits,
} from './page-messages'

const response: PageResponse = {
  status: 204,
  statusText: 'No Content',
  headers: {},
  body: '',
  bodyTruncated: false,
}

const observed = (overrides: Partial<PageRequestObserved> = {}): PageRequestObserved => ({
  type: 'PAGE_REQUEST_OBSERVED',
  hookId: 'h1',
  via: 'fetch',
  method: 'POST',
  url: 'https://a.com/g/collect',
  requestHeaders: { 'content-type': 'text/plain' },
  requestBody: 'en=page_view',
  sentAt: 1000,
  sourceUrl: 'https://a.com/',
  response,
  ...overrides,
})

test('the guard accepts a well-formed observation, with or without bodies and response', () => {
  expect(isPageRequestObserved(observed())).toBe(true)
  const { requestBody: _, response: __, ...bare } = observed({ via: 'sendBeacon' })
  expect(isPageRequestObserved(bare)).toBe(true)
  const { body: ___, ...noBody } = response
  expect(isPageRequestObserved(observed({ response: { ...noBody, bodyTruncated: false } }))).toBe(
    true,
  )
})

test('the guard rejects unknown keys at either level', () => {
  expect(isPageRequestObserved({ ...observed(), extra: 1 })).toBe(false)
  expect(isPageRequestObserved({ ...observed(), response: { ...response, x: 1 } })).toBe(false)
})

test.each([
  ['a missing hook id', { hookId: undefined }],
  ['an unknown channel', { via: 'websocket' }],
  ['a non-string header', { requestHeaders: { a: 1 } }],
  ['a numeric body', { requestBody: 5 }],
  ['a string status', { response: { ...response, status: '200' } }],
])('the guard rejects %s', (_, overrides) => {
  expect(isPageRequestObserved({ ...observed(), ...overrides })).toBe(false)
  expect(isPageRequestObserved(null)).toBe(false)
})

test('the bridge limits pass an observation at every maximum', () => {
  const kb = (n: number) => 'x'.repeat(n * 1024)
  expect(
    withinBridgeLimits(
      observed({
        hookId: 'h'.repeat(64),
        requestBody: kb(256),
        sourceUrl: kb(8),
        response: {
          status: 599,
          statusText: 's'.repeat(1024),
          headers: {},
          body: kb(100),
          bodyTruncated: true,
        },
      }),
    ),
  ).toBe(true)
})

test.each([
  ['a hook id over 64 characters', { hookId: 'h'.repeat(65) }],
  ['a request body over 256 KB', { requestBody: 'x'.repeat(256 * 1024 + 1) }],
  ['a source URL over 8 KB', { sourceUrl: 'x'.repeat(8 * 1024 + 1) }],
  ['a status below 100', { response: { ...response, status: 99 } }],
  ['a status above 599', { response: { ...response, status: 600 } }],
  ['status text over 1,024', { response: { ...response, statusText: 's'.repeat(1025) } }],
  ['a response body over 100 KB', { response: { ...response, body: 'x'.repeat(102_401) } }],
  ['a hook id that is not a string', { hookId: 7 as unknown as string }],
])('the bridge limits drop %s', (_, overrides) => {
  expect(withinBridgeLimits(observed(overrides))).toBe(false)
})

const consoleObserved: ConsoleObserved = {
  type: 'CONSOLE_OBSERVED',
  level: 'warn',
  source: 'console',
  message: 'm',
  args: ['m'],
  stack: 'Error: m',
  sourceUrl: 'https://a.com/app.js',
  lineNumber: 1,
  columnNumber: 2,
  timestamp: 1000,
  pageUrl: 'https://a.com/',
}

test('the console guard accepts a well-formed Console Entry, with or without a location', () => {
  expect(isConsoleObserved(consoleObserved)).toBe(true)
  const { stack: _, sourceUrl: __, lineNumber: ___, columnNumber: ____, ...bare } = consoleObserved
  expect(isConsoleObserved(bare)).toBe(true)
})

test.each([
  ['an unknown key', { extra: 1 }],
  ['an unknown level', { level: 'trace' }],
  ['an unknown source', { source: 'network' }],
  ['a non-string argument', { args: [1] }],
  ['a missing page URL', { pageUrl: undefined }],
  ['a string line number', { lineNumber: '1' }],
  ['a missing timestamp', { timestamp: undefined }],
])('the console guard rejects %s', (_, overrides) => {
  expect(isConsoleObserved({ ...consoleObserved, ...overrides })).toBe(false)
  expect(isConsoleObserved(null)).toBe(false)
})

const manyHeaders = (count: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`h${i}`, 'v']))
const hugeHeader = { big: 'x'.repeat(8 * 1024) }

test('the bridge drops a URL over 8 KB and a method over 32 characters', () => {
  expect(withinBridgeLimits(observed({ url: `https://a.com/${'x'.repeat(8 * 1024)}` }))).toBe(false)
  expect(withinBridgeLimits(observed({ method: 'X'.repeat(33) }))).toBe(false)
})

test('the bridge drops more than 200 headers or one header over 8 KB', () => {
  expect(withinBridgeLimits(observed({ requestHeaders: manyHeaders(201) }))).toBe(false)
  expect(withinBridgeLimits(observed({ requestHeaders: hugeHeader }))).toBe(false)
  expect(
    withinBridgeLimits(observed({ response: { ...response, headers: manyHeaders(201) } })),
  ).toBe(false)
  expect(withinBridgeLimits(observed({ response: { ...response, headers: hugeHeader } }))).toBe(
    false,
  )
})

test('the bridge still relays an ordinary observation', () => {
  expect(withinBridgeLimits(observed())).toBe(true)
})

test('the guard rejects a URL that does not parse', () => {
  expect(isPageRequestObserved(observed({ url: 'not a url' }))).toBe(false)
  expect(isPageRequestObserved(observed())).toBe(true)
})
