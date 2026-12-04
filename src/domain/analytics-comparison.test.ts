import { expect, test } from 'vitest'
import { analyticsComparisonHtml } from './analytics-comparison'
import type { CapturedRequest } from './captured-request'
import type { Recording } from './recording'
import { exportFilename } from './timeline-export'

const START = new Date(2026, 10, 21, 9, 5, 0).getTime()
const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/cart',
  name: 'shop.example.com – 21 Nov 2026, 09:05',
  startedAt: START,
  stoppedAt: START + 125_000,
}

let nextId = 0
/** An Adobe Hit request carrying `query`, sent to `path` on the Adobe collection host. */
const adobe = (query: string, path = '/b/ss/shopprod/1/JS-2.22.0/s123'): CapturedRequest => ({
  id: `hit${++nextId}`,
  tabId: 3,
  method: 'GET',
  url: `https://shop.sc.omtrdc.net${path}?${query}`,
  query,
  sentAt: START + nextId * 1_000,
  matchedPattern: 'omtrdc.net',
  resourceType: 'image',
  recordingId: 'rec1',
})

const html = (requests: CapturedRequest[]) =>
  analyticsComparisonHtml({ recording, requests, exportedAt: START + 200_000 })

/** The text of the cell in the row for `key`, column `n` (1-based), tags stripped. */
const cell = (page: string, key: string, n: number) => {
  const row = new DOMParser()
    .parseFromString(page, 'text/html')
    .querySelector(`tr[data-key="${key}"]`)
  return row?.querySelectorAll('td')[n - 1]?.textContent?.replace(/\s+/g, ' ').trim()
}

test('the file is named with the -analytics.html suffix', () => {
  expect(exportFilename(recording, '-analytics.html')).toBe(
    'tracer-shop.example.com-2026-11-21-0905-analytics.html',
  )
})

test('the file runs no script, loads nothing and carries the comparison CSP', () => {
  const page = html([adobe('pageName=Home&v1=a')])
  expect(page).toMatch(/^<!doctype html>/i)
  expect(page).not.toMatch(/<script/i)
  expect(page).toContain(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
  )
  expect(page).not.toMatch(/(src|href)="/)
})

test('every interpolated value is escaped', () => {
  const evil = encodeURIComponent('<img src=x onerror="alert(1)">')
  const page = html([adobe(`pageName=${evil}&v1=${evil}`), adobe(`pageName=Home&v1=b`)])
  expect(page).not.toContain('<img')
  expect(page).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
})

test('a Recording with no Adobe Hits shows an empty-state card', () => {
  const ga = { ...adobe('v=2&en=page_view'), url: 'https://www.google-analytics.com/g/collect' }
  const page = html([ga])
  expect(page).toContain('No Adobe Hits in this Recording.')
  expect(page).not.toContain('<table')
})

test('the file says GA comparison is not yet supported', () => {
  expect(html([])).toContain('GA4 comparison is not yet supported.')
  expect(html([adobe('pageName=Home')])).toContain('GA4 comparison is not yet supported.')
})
