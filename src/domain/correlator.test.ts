import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from './captured-request'
import { createCorrelator, type WebRequestStart } from './correlator'
import type { PageRequestObserved } from './page-messages'

let saved: CapturedRequest[]
let correlator: ReturnType<typeof createCorrelator>

beforeEach(() => {
  vi.useFakeTimers()
  saved = []
  correlator = createCorrelator((request) => saved.push(request), { setTimeout, clearTimeout })
})

let nextRequestId = 0

const started = (overrides: Partial<WebRequestStart> = {}): WebRequestStart => ({
  requestId: String(++nextRequestId),
  tabId: 5,
  method: 'POST',
  url: 'https://a.com/g/collect?v=2',
  sentAt: 1000,
  resourceType: 'xmlhttprequest',
  matchedPattern: 'g/collect',
  ...overrides,
})

const page = (overrides: Partial<PageRequestObserved> = {}): PageRequestObserved => ({
  type: 'PAGE_REQUEST_OBSERVED',
  hookId: 'h1',
  via: 'fetch',
  method: 'POST',
  url: 'https://a.com/g/collect?v=2',
  requestHeaders: { 'content-type': 'text/plain' },
  requestBody: 'en=page_view',
  sentAt: 1002,
  sourceUrl: 'https://a.com/',
  response: {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"ok":true}',
    bodyTruncated: false,
  },
  ...overrides,
})

const COMPLETED = {
  statusCode: 204,
  statusLine: 'HTTP/1.1 204 No Content',
  responseHeaders: [{ name: 'Set-Cookie', value: 's=2' }],
}

/** Drives a webRequest observation through start, headers and completion. */
function webRequest(start: WebRequestStart, outcome: Partial<CapturedRequest> = COMPLETED) {
  correlator.webRequestStarted(start)
  correlator.webRequestHeaders(start.requestId, [{ name: 'Cookie', value: 's=1' }])
  correlator.webRequestSettled(start.requestId, outcome)
}

test('both channels of one request join into one record, each field from the better source', () => {
  webRequest(started({ requestBody: undefined }))
  correlator.pageObserved(5, page(), 'g/collect')
  expect(saved).toEqual([
    {
      id: expect.any(String),
      tabId: 5,
      method: 'POST',
      url: 'https://a.com/g/collect?v=2',
      query: 'v=2',
      sentAt: 1000,
      matchedPattern: 'g/collect',
      resourceType: 'xmlhttprequest',
      requestBody: 'en=page_view',
      requestHeaders: [{ name: 'Cookie', value: 's=1' }],
      ...COMPLETED,
      responseBody: '{"ok":true}',
    },
  ])
})

test('observations match on tab, upper-case method and URL without its fragment', () => {
  webRequest(started())
  correlator.pageObserved(6, page(), 'g/collect')
  correlator.pageObserved(5, page({ url: 'https://a.com/g/collect?v=3' }), 'g/collect')
  expect(saved).toEqual([])
  correlator.pageObserved(
    5,
    page({ method: 'post', url: 'https://a.com/g/collect?v=2#x' }),
    'g/collect',
  )
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ tabId: 5, responseBody: '{"ok":true}' })
})

test('an observation joins the oldest unmatched exchange with the same key', () => {
  const first = started({ sentAt: 1 })
  const second = started({ sentAt: 2 })
  webRequest(first)
  webRequest(second)
  correlator.pageObserved(5, page({ sentAt: 10, requestBody: 'one' }), 'g/collect')
  correlator.pageObserved(5, page({ sentAt: 20, requestBody: 'two' }), 'g/collect')
  expect(saved.map(({ sentAt, requestBody }) => [sentAt, requestBody])).toEqual([
    [1, 'one'],
    [2, 'two'],
  ])
})

test('a page observation that arrives first is joined by the later webRequest', () => {
  correlator.pageObserved(5, page({ sentAt: 900 }), 'g/collect')
  webRequest(started())
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ sentAt: 900, statusCode: 204, responseBody: '{"ok":true}' })
})

test('redirect hops that reuse a request id stay on the original exchange', () => {
  const start = started()
  correlator.webRequestStarted(start)
  correlator.webRequestStarted({ ...start, url: 'https://b.com/elsewhere', sentAt: 1100 })
  correlator.webRequestSettled(start.requestId, COMPLETED)
  correlator.pageObserved(5, page(), 'g/collect')
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ url: 'https://a.com/g/collect?v=2', sentAt: 1000 })
})

test('Sent Time is the earliest timestamp across both channels', () => {
  webRequest(started({ sentAt: 1005 }))
  correlator.pageObserved(5, page({ sentAt: 1001 }), 'g/collect')
  expect(saved[0].sentAt).toBe(1001)
})

test('a non-empty page-hook body wins over the webRequest body', () => {
  webRequest(started({ requestBody: 'from=web' }))
  correlator.pageObserved(5, page({ requestBody: 'from=page' }), 'g/collect')
  expect(saved[0].requestBody).toBe('from=page')
})

test('an empty page-hook body leaves the webRequest body', () => {
  webRequest(started({ requestBody: 'from=web' }))
  correlator.pageObserved(5, page({ requestBody: '' }), 'g/collect')
  expect(saved[0].requestBody).toBe('from=web')
})

test.each(['GET', 'HEAD'])('a %s request has no body', (method) => {
  webRequest(started({ method, requestBody: 'from=web' }))
  correlator.pageObserved(5, page({ method, requestBody: 'from=page' }), 'g/collect')
  expect(saved[0]).not.toHaveProperty('requestBody')
})

test('without webRequest headers or status, page-hook ones are used and marked as page-visible only', () => {
  correlator.pageObserved(5, page(), 'g/collect')
  vi.advanceTimersByTime(10_000)
  expect(saved).toEqual([
    expect.objectContaining({
      requestHeaders: [{ name: 'content-type', value: 'text/plain' }],
      requestHeadersSource: 'pageHook',
      statusCode: 200,
      responseHeaders: [{ name: 'content-type', value: 'application/json' }],
      responseHeadersSource: 'pageHook',
      responseBody: '{"ok":true}',
    }),
  ])
  expect(saved[0]).not.toHaveProperty('error')
})

test('webRequest headers and status win and carry no page-visible mark', () => {
  webRequest(started())
  correlator.pageObserved(5, page(), 'g/collect')
  expect(saved[0]).not.toHaveProperty('requestHeadersSource')
  expect(saved[0]).not.toHaveProperty('responseHeadersSource')
  expect(saved[0].statusCode).toBe(204)
})

test('a request the page-hook cannot see is released as soon as webRequest settles', () => {
  webRequest(started({ resourceType: 'image', method: 'GET' }))
  expect(saved).toHaveLength(1)
})

test('a page-visible request waits up to 2,000 ms after webRequest settles for its page-hook body', () => {
  webRequest(started())
  vi.advanceTimersByTime(1_999)
  expect(saved).toEqual([])
  vi.advanceTimersByTime(1)
  expect(saved).toHaveLength(1)
  expect(saved[0]).not.toHaveProperty('responseBody')
})

test('after 10,000 ms without completion the exchange is released with the timeout error', () => {
  correlator.webRequestStarted(started())
  vi.advanceTimersByTime(9_999)
  expect(saved).toEqual([])
  vi.advanceTimersByTime(1)
  expect(saved).toEqual([
    expect.objectContaining({ error: 'No response observed before the capture timed out' }),
  ])
})

test('at most 500 exchanges are held; beyond that the oldest is released early', () => {
  for (let sentAt = 0; sentAt < 501; sentAt++) correlator.webRequestStarted(started({ sentAt }))
  expect(saved.map((request) => request.sentAt)).toEqual([0])
})

test('exactly one record is saved per request', () => {
  const start = started()
  webRequest(start)
  correlator.pageObserved(5, page(), 'g/collect')
  correlator.webRequestSettled(start.requestId, { error: 'late' })
  vi.advanceTimersByTime(20_000)
  expect(saved).toHaveLength(1)
  expect(new Set(saved.map((request) => request.id)).size).toBe(1)
})

test('a page-hook report arriving after the 2,000 ms grace adds nothing to the saved record', () => {
  webRequest(started())
  vi.advanceTimersByTime(2_500)
  correlator.pageObserved(5, page(), 'g/collect')
  vi.advanceTimersByTime(20_000)
  expect(saved).toHaveLength(1)
})

test('a later request with the same key is still captured once the late-report window has passed', () => {
  webRequest(started())
  vi.advanceTimersByTime(12_000)
  correlator.pageObserved(5, page(), 'g/collect')
  vi.advanceTimersByTime(20_000)
  expect(saved).toHaveLength(2)
})

test('clearing drops held exchanges unsaved', () => {
  correlator.webRequestStarted(started())
  correlator.clear()
  vi.advanceTimersByTime(20_000)
  expect(saved).toEqual([])
})

test('an exchange is announced in flight under its saved id as each channel sees it', () => {
  const inFlight: CapturedRequest[] = []
  correlator = createCorrelator(
    (request) => saved.push(request),
    { setTimeout, clearTimeout },
    (request) => inFlight.push(request),
  )
  const start = started()
  correlator.webRequestStarted(start)
  expect(inFlight).toEqual([expect.objectContaining({ url: 'https://a.com/g/collect?v=2' })])
  expect(inFlight[0]).not.toHaveProperty('statusCode')
  correlator.pageObserved(5, page(), 'g/collect')
  expect(inFlight).toHaveLength(2)
  expect(inFlight[1]).toMatchObject({ id: inFlight[0].id, requestBody: 'en=page_view' })
  correlator.webRequestSettled(start.requestId, COMPLETED)
  expect(inFlight).toHaveLength(2)
  expect(saved).toEqual([expect.objectContaining({ id: inFlight[0].id })])
})

test('a response body the page-hook cut to 100 KB is flagged as truncated', () => {
  webRequest(started())
  const response = { status: 200, statusText: 'OK', headers: {}, body: 'x', bodyTruncated: true }
  correlator.pageObserved(5, page({ response }), 'g/collect')
  expect(saved[0]).toMatchObject({ responseBody: 'x', responseBodyTruncated: true })
})
