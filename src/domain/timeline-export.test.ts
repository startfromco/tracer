import { expect, test } from 'vitest'
import type { Recording } from './recording'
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
