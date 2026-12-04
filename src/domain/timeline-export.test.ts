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
