import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import type { Recording } from './recording'
import type { Snapshot } from './snapshot'
import { exportFilename, timelineHtml } from './timeline-export'

const START = new Date(2026, 10, 21, 9, 5, 0).getTime()
const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/cart',
  name: 'shop.example.com – 21 Nov 2026, 09:05',
  startedAt: START,
  stoppedAt: START + 125_000,
}

test('the file is named after the host and local start time', () => {
  expect(exportFilename(recording)).toBe('tracer-shop.example.com-2026-11-21-0905.html')
})

test('the host is sanitized to filename-safe characters', () => {
  const odd = { ...recording, url: 'http://[::1]:8080/' }
  expect(exportFilename(odd)).toBe('tracer--1--2026-11-21-0905.html')
})

const EXPORTED = new Date(2026, 10, 22, 10, 0, 0).getTime()
const html = (input: Partial<Parameters<typeof timelineHtml>[0]> = {}) =>
  timelineHtml({
    recording,
    requests: [],
    snapshots: [],
    pngBase64: {},
    pinnedKeys: [],
    includeCredentials: false,
    exportedAt: EXPORTED,
    ...input,
  })

test('the file runs no script, loads nothing and carries a strict CSP', () => {
  const page = html()
  expect(page).toMatch(/^<!doctype html>/i)
  expect(page).not.toMatch(/<script/i)
  expect(page).toContain(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`,
  )
  expect(page).not.toMatch(/(src|href)="(?!data:)/)
})

test('its styles follow the light and dark scheme and higher contrast', () => {
  const page = html()
  expect(page).toContain('@media (prefers-color-scheme: dark)')
  expect(page).toContain('@media (prefers-contrast: more)')
})

test('the header shows host, start, duration, counts, export time and the redaction notice', () => {
  const page = html()
  expect(page).toContain('<h1>shop.example.com</h1>')
  expect(page).toContain(new Date(START).toLocaleString())
  expect(page).toContain('2m 5s')
  expect(page).toContain('0 requests')
  expect(page).toContain('0 Snapshots')
  expect(page).toContain(`Exported ${new Date(EXPORTED).toLocaleString()}`)
  expect(page).toContain('Credentials are hidden')
  expect(html({ includeCredentials: true })).toContain('Credentials are included')
})

/** A request on `path`, `offset` ms into the Recording, during Page Visit `visit`. */
const request = (path: string, offset: number, visit: string): CapturedRequest => ({
  id: path,
  tabId: 3,
  method: 'GET',
  url: `https://shop.example.com${path}`,
  query: '',
  sentAt: START + offset,
  matchedPattern: 'shop.example.com',
  resourceType: 'xmlhttprequest',
  recordingId: 'rec1',
  page: { visitId: visit, url: `https://shop.example.com/${visit}` },
})

const snapshot = (id: string, offset: number, visit: string, extra = {}): Snapshot => ({
  id,
  recordingId: 'rec1',
  url: `https://shop.example.com/${visit}`,
  at: START + offset,
  page: { visitId: visit, url: `https://shop.example.com/${visit}` },
  width: 10,
  height: 10,
  png: new Blob(),
  ...extra,
})

test('requests and Snapshots appear oldest first inside open Page Visit sections', () => {
  const page = html({
    requests: [request('/api/second', 9_000, 'cart'), request('/api/first', 2_000, 'home')],
    snapshots: [snapshot('shot-cart', 8_000, 'cart'), snapshot('shot-home', 1_000, 'home')],
    pngBase64: { 'shot-home': 'SE9NRQ==', 'shot-cart': 'Q0FSVA==' },
  })
  const order = [
    '<details class="visit" open><summary>/home',
    'data:image/png;base64,SE9NRQ==',
    '/api/first',
    '<details class="visit" open><summary>/cart',
    'data:image/png;base64,Q0FSVA==',
    '/api/second',
  ].map((text) => page.indexOf(text))
  expect(order.every((at) => at >= 0)).toBe(true)
  expect(order).toEqual([...order].sort((a, b) => a - b))
  expect(page).toContain('2 requests')
  expect(page).toContain('2 Snapshots')
})

test('a visible-area Snapshot carries a badge saying so', () => {
  const page = html({
    snapshots: [snapshot('shot', 1_000, 'home', { visibleAreaOnly: true })],
    pngBase64: { shot: 'AAAA' },
  })
  expect(page).toContain('Visible area only')
  expect(html({ snapshots: [snapshot('shot', 1_000, 'home')] })).not.toContain('Visible area only')
})

const ga4: CapturedRequest = {
  ...request('/g/collect', 2_000, 'home'),
  method: 'POST',
  url: 'https://www.google-analytics.com/g/collect?tid=G-1&en=page_view&ep.page_type=home&up.plan=pro',
  query: 'tid=G-1&en=page_view&ep.page_type=home&up.plan=pro',
  matchedPattern: 'google-analytics.com',
  resourceType: 'ping',
  statusCode: 204,
  statusLine: 'HTTP/1.1 204 No Content',
  requestHeaders: [{ name: 'Content-Type', value: 'text/plain' }],
  responseHeaders: [{ name: 'Server', value: 'Golfe2' }],
  responseBody: 'ok-body',
}
const at = (page: string, ...texts: string[]) => texts.map((text) => page.indexOf(text))

test('a request summary shows offset, kind, method, label and status', () => {
  const summary = html({ requests: [ga4] }).match(
    /<details class="request"><summary>(.*?)<\/summary>/,
  )
  expect(summary?.[1]).toMatch(/\+00:02\.0.*GA4.*POST.*page_view.*204/)
  const failed = { ...request('/api', 1_000, 'home'), error: 'net::ERR_FAILED' }
  expect(html({ requests: [failed] })).toMatch(/<summary>.*API.*GET.*\/api.*Failed.*<\/summary>/)
})

test('a request lists its URL, matched pattern, how it was observed, page and Sent Time', () => {
  const page = html({ requests: [ga4] })
  for (const [term, value] of [
    ['URL', ga4.url.replaceAll('&', '&amp;')],
    ['Matched pattern', 'google-analytics.com'],
    ['Observed via', 'ping'],
    ['Page', 'https://shop.example.com/home'],
    ['Sent', new Date(ga4.sentAt).toLocaleString()],
  ])
    expect(page).toContain(`<dt>${term}</dt><dd>${value}</dd>`)
})

test('the Payload is open, in Vendor reading order with pinned keys first', () => {
  const unpinned = html({ requests: [ga4] })
  expect(unpinned).toContain('<details open><summary>Payload</summary>')
  const keys = ['<dt>page_type</dt>', '<dt>plan</dt>', '<dt>tid</dt>']
  const order = at(unpinned, ...keys)
  expect(order).toEqual([...order].sort((a, b) => a - b))
  const [pageType, plan, tid] = at(html({ requests: [ga4], pinnedKeys: ['tid'] }), ...keys)
  expect(tid).toBeLessThan(pageType)
  expect(pageType).toBeLessThan(plan)
})

test('an API Call shows its raw Payload', () => {
  const api = { ...request('/api', 1_000, 'home'), method: 'POST', requestBody: '{"a":1}' }
  expect(html({ requests: [api] })).toContain('<pre>{&quot;a&quot;:1}</pre>')
})

test('Headers and Response are expandable sections', () => {
  const page = html({ requests: [ga4] })
  const [headers, contentType, server, response, body] = at(
    page,
    '<details><summary>Headers</summary>',
    '<dt>Content-Type</dt><dd>text/plain</dd>',
    '<dt>Server</dt><dd>Golfe2</dd>',
    '<details><summary>Response</summary>',
    'ok-body',
  )
  expect(headers).toBeGreaterThan(0)
  expect([headers, contentType, server, response, body]).toEqual(
    [headers, contentType, server, response, body].sort((a, b) => a - b),
  )
  expect(page.slice(response)).toMatch(/>204<\/span> No Content/)
})

const SECRET_NAMES = [
  'Cookie',
  'Set-Cookie',
  'Authorization',
  'X-Auth-User',
  'X-CSRF-Token',
  'X-XSRF',
  'Api-Key',
  'x-apikey',
  'Client-Secret',
  'Session-Id',
]
const withSecrets: CapturedRequest = {
  ...request('/api', 1_000, 'home'),
  requestHeaders: [
    ...SECRET_NAMES.map((name) => ({ name, value: `secret-${name}` })),
    { name: 'Accept', value: 'text/html' },
  ],
  responseHeaders: [{ name: 'Set-Cookie', value: 'sid=response-secret' }],
}

test('credential headers read [hidden] unless credentials are included', () => {
  const hidden = html({ requests: [withSecrets] })
  for (const name of SECRET_NAMES) {
    expect(hidden).not.toContain(`secret-${name}`)
    expect(hidden).toContain(`<dt>${name}</dt><dd>[hidden]</dd>`)
  }
  expect(hidden).not.toContain('response-secret')
  expect(hidden).toContain('<dt>Accept</dt><dd>text/html</dd>')

  const shown = html({ requests: [withSecrets], includeCredentials: true })
  for (const name of SECRET_NAMES) expect(shown).toContain(`secret-${name}`)
  expect(shown).toContain('response-secret')
})

test('every interpolated value is HTML-escaped', () => {
  const evil = "\"><b x='1'>&evil</b>"
  const hostile: CapturedRequest = {
    ...request(`/api?q=${evil}`, 1_000, 'home'),
    method: evil,
    matchedPattern: evil,
    resourceType: evil,
    requestBody: evil,
    requestHeaders: [{ name: evil, value: evil }],
    statusCode: 500,
    statusLine: `HTTP/1.1 500 ${evil}`,
    responseBody: evil,
    page: { visitId: 'home', url: `https://shop.example.com/${evil}` },
  }
  const pasted: CapturedRequest = {
    ...request('', 2_000, 'home'),
    url: '',
    source: 'manual',
    query: `en=${encodeURIComponent(evil)}&v=2&tid=G-1&ep.x=${encodeURIComponent(evil)}`,
    error: evil,
  }
  const page = html({
    recording: { ...recording, name: evil },
    requests: [hostile, pasted],
    snapshots: [snapshot('shot', 500, 'home', { url: `https://shop.example.com/${evil}` })],
    pngBase64: { shot: evil },
  })
  expect(page).not.toContain('<b ')
  expect(page).not.toContain("'1'")
  expect(page).not.toMatch(/&evil/)
  expect(page).toContain('&quot;&gt;&lt;b x=&#39;1&#39;&gt;&amp;evil&lt;/b&gt;')
})

test('requests with no Page Visit sit in an open section of their own', () => {
  const { page: _, ...pasted } = request('/pasted', 1_000, 'home')
  expect(html({ requests: [pasted] })).toMatch(
    /<details class="visit" open><summary>No Page Visit<\/summary>.*\/pasted/s,
  )
})
