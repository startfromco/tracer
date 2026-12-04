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
  // Filters, pinned rows and Hit details included: everything works without script.
  const page = analyticsComparisonHtml({
    recording,
    requests: [adobe('pageName=Home&v1=a&c1=x'), adobe('pageName=Cart&v1=b')],
    exportedAt: START,
    pinnedKeys: ['evar1'],
  })
  expect(page).toContain('type="radio"')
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

test('rows are one per parameter, alphabetical by display key', () => {
  const page = html([adobe('v2=b&pageName=Home&c1=x'), adobe('v1=a&pageName=Cart')])
  const keys = [
    ...new DOMParser().parseFromString(page, 'text/html').querySelectorAll('tbody tr[data-key]'),
  ]
  expect(keys.map((row) => row.getAttribute('data-key'))).toEqual([
    'eVar1',
    'eVar2',
    'pageName',
    'prop1',
  ])
})

test('cells read Baseline, Same, Added, Changed, Removed and Not sent against the previous Hit', () => {
  const page = html([
    adobe('pageName=Home&v1=a&v2=keep&v3=gone'),
    adobe('pageName=Cart&v1=a&v2=keep&v4=new'),
  ])
  expect(cell(page, 'eVar1', 1)).toBe('Baseline a')
  expect(cell(page, 'eVar1', 2)).toBe('Same a')
  expect(cell(page, 'pageName', 2)).toBe('~ Changed Cart was: Home')
  expect(cell(page, 'eVar4', 2)).toBe('+ Added new')
  expect(cell(page, 'eVar3', 2)).toBe('− Removed Not sent was: gone')
  expect(cell(page, 'eVar4', 1)).toBe('—')
  expect(cell(page, 'eVar3', 3)).toBeUndefined()
})

test('a changed value is struck through, cut to 40 characters, with the full value on hover', () => {
  const long = 'x'.repeat(50)
  const page = html([adobe(`v1=${long}`), adobe('v1=short')])
  const was = new DOMParser()
    .parseFromString(page, 'text/html')
    .querySelector('tr[data-key="eVar1"] td:nth-of-type(2) s')
  expect(was?.textContent).toBe(`was: ${'x'.repeat(40)}…`)
  expect(was?.getAttribute('title')).toBe(long)
})

test('each Hit is compared with the previous Hit of the same report suite', () => {
  const page = html([
    adobe('v1=a', '/b/ss/ShopProd/1/s1'),
    adobe('v1=b', '/b/ss/other/1/s2'),
    adobe('v1=a', '/b/ss/shopprod/1/s3'),
  ])
  expect(cell(page, 'eVar1', 2)).toBe('Baseline b')
  expect(cell(page, 'eVar1', 3)).toBe('Same a')
})

test('the suite comes from the rsid parameter, and several suites are matched lower-cased and sorted', () => {
  const page = html([adobe('rsid=B,a&v1=x', '/collect'), adobe('v1=x', '/b/ss/A,b/1/s2')])
  expect(cell(page, 'eVar1', 2)).toBe('Same x')
})

test('a Hit with an unknown suite is a Baseline', () => {
  const page = html([adobe('v1=x', '/collect'), adobe('v1=x', '/collect')])
  expect(cell(page, 'eVar1', 2)).toBe('Baseline x')
})

const json = (value: unknown) => encodeURIComponent(JSON.stringify(value))

test('JSON values compare ignoring object key order', () => {
  const page = html([
    adobe(`v1=${json({ a: 1, b: [1, 2] })}`),
    adobe(`v1=${json({ b: [1, 2], a: 1 })}`),
  ])
  expect(cell(page, 'eVar1', 2)).toMatch(/^Same/)
})

test('JSON values respect array order and value types', () => {
  const page = html([
    adobe(`v1=${json([1, 2])}&v2=${json({ a: 1 })}`),
    adobe(`v1=${json([2, 1])}&v2=${json({ a: '1' })}`),
  ])
  expect(cell(page, 'eVar1', 2)).toMatch(/^~ Changed/)
  expect(cell(page, 'eVar2', 2)).toMatch(/^~ Changed/)
})

test('plain strings compare literally', () => {
  const page = html([adobe('v1=1&v2=a'), adobe('v1=01&v2=a%20')])
  expect(cell(page, 'eVar1', 2)).toMatch(/^~ Changed/)
  expect(cell(page, 'eVar2', 2)).toMatch(/^~ Changed/)
})

test('a value over 80 characters or on several lines collapses into a details element', () => {
  const long = 'y'.repeat(81)
  const page = html([adobe(`v1=${long}&v2=${encodeURIComponent('one\ntwo')}&v3=${'z'.repeat(80)}`)])
  const doc = new DOMParser().parseFromString(page, 'text/html')
  expect(doc.querySelector('tr[data-key="eVar1"] td details')?.textContent).toContain(long)
  expect(doc.querySelector('tr[data-key="eVar2"] td details')?.textContent).toContain('one\ntwo')
  expect(doc.querySelector('tr[data-key="eVar3"] td details')).toBeNull()
})

const doc = (page: string) => new DOMParser().parseFromString(page, 'text/html')
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim()

test('the sidebar filters All, eVar, prop and Others with row counts, through radio inputs and CSS only', () => {
  const page = doc(html([adobe('v1=a&v2=b&c1=x&pageName=Home&events=e1')]))
  const radios = [...page.querySelectorAll('input[type="radio"][name="filter"]')]
  expect(radios.map((r) => r.id)).toEqual([
    'filter-all',
    'filter-evar',
    'filter-prop',
    'filter-other',
  ])
  expect(radios[0].hasAttribute('checked')).toBe(true)
  expect(
    [...page.querySelectorAll('nav label')].map((label) => [
      label.getAttribute('for'),
      text(label),
    ]),
  ).toEqual([
    ['filter-all', 'All 5'],
    ['filter-evar', 'eVar 2'],
    ['filter-prop', 'prop 1'],
    ['filter-other', 'Others 2'],
  ])
  const category = (key: string) =>
    page.querySelector(`tr[data-key="${key}"]`)?.getAttribute('data-category')
  expect([category('eVar1'), category('prop1'), category('pageName')]).toEqual([
    'evar',
    'prop',
    'other',
  ])
  const css = page.querySelector('style')?.textContent
  expect(css).toContain(
    '#filter-evar:checked~main tr[data-category]:not([data-category="evar"]){display:none}',
  )
  expect(css).toContain(
    '#filter-prop:checked~main tr[data-category]:not([data-category="prop"]){display:none}',
  )
  expect(css).toContain(
    '#filter-other:checked~main tr[data-category]:not([data-category="other"]){display:none}',
  )
})

test('pinned parameters sit on top with a Pinned tag and stay visible under every filter', () => {
  const page = doc(
    analyticsComparisonHtml({
      recording,
      requests: [adobe('v1=a&v2=b&c1=x&pageName=Home')],
      exportedAt: START,
      pinnedKeys: ['pagename', 'evar2'],
    }),
  )
  const rows = [...page.querySelectorAll('tbody tr[data-key]')]
  expect(rows.map((row) => row.getAttribute('data-key'))).toEqual([
    'eVar2',
    'pageName',
    'eVar1',
    'prop1',
  ])
  expect(text(rows[1].querySelector('th'))).toBe('Pinned pageName')
  // Category rules only reach rows with a category.
  expect(rows[1].hasAttribute('data-category')).toBe(false)
  expect(rows[2].getAttribute('data-category')).toBe('evar')
  // Each count is the rows its filter shows, pinned rows included.
  expect([...page.querySelectorAll('nav label')].map(text)).toEqual([
    'All 4',
    'eVar 3',
    'prop 3',
    'Others 2',
  ])
})

test('rows sort naturally and case-insensitively by display key', () => {
  const page = doc(html([adobe('v10=a&v2=b&pageName=Home&c1=x')]))
  expect(
    [...page.querySelectorAll('tbody tr[data-key]')].map((row) => row.getAttribute('data-key')),
  ).toEqual(['eVar2', 'eVar10', 'pageName', 'prop1'])
})

const on = (url: string, visitId: string, request: CapturedRequest): CapturedRequest => ({
  ...request,
  page: { url, visitId },
})

test('a collapsible Hit details row shows event name and suite, marking what changed from the previous column', () => {
  const page = doc(
    html([
      adobe('pageName=Home', '/b/ss/shopprod/1/s1'),
      adobe('pe=lnk_o&pev2=Add%20to%20cart', '/b/ss/shopprod/1/s2'),
      adobe('pe=lnk_o&pev2=Add%20to%20cart', '/b/ss/other/1/s3'),
    ]),
  )
  const toggle = page.querySelector('input[type="checkbox"]#hit-details')
  expect(toggle?.hasAttribute('checked')).toBe(true)
  expect(text(page.querySelector('label[for="hit-details"]'))).toBe('Hit details')
  const rows = [...page.querySelectorAll('tbody tr.hit')]
  expect(rows.map((row) => text(row.querySelector('th')))).toEqual(['Event', 'Suite'])
  const cells = (row: Element) => [...row.querySelectorAll('td')]
  const [event, suite] = rows.map(cells)
  expect(suite.map(text)).toEqual(['shopprod', 'shopprod', 'other'])
  expect(event.map((td) => td.classList.contains('changed'))).toEqual([false, true, false])
  expect(suite.map((td) => td.classList.contains('changed'))).toEqual([false, false, true])
  expect(page.querySelector('style')?.textContent).toContain(
    '#hit-details:not(:checked)~main tr.hit{display:none}',
  )
})

test('Hit details show the host only when the Hits come from more than one host', () => {
  const one = doc(
    html([
      on('https://shop.example.com/', 'v1', adobe('pageName=Home')),
      on('https://shop.example.com/cart', 'v2', adobe('pageName=Cart')),
    ]),
  )
  expect(one.querySelector('tr.hit[data-detail="host"]')).toBeNull()
  const two = doc(
    html([
      on('https://shop.example.com/', 'v1', adobe('pageName=Home')),
      on('https://pay.example.com/', 'v2', adobe('pageName=Pay')),
    ]),
  )
  const host = two.querySelector('tr.hit[data-detail="host"]')
  expect([...(host?.querySelectorAll('td') ?? [])].map(text)).toEqual([
    'shop.example.com',
    'pay.example.com',
  ])
  expect(host?.querySelectorAll('td.changed')).toHaveLength(1)
})

test('each column header shows #N, the Page Path, time, offset, batch position and a tally against the Hit it is compared with', () => {
  const at = (offset: number, request: CapturedRequest) => ({ ...request, sentAt: START + offset })
  const page = doc(
    html([
      at(1_500, on('https://shop.example.com/', 'v1', adobe('pageName=Home&v1=a&v2=b'))),
      at(
        62_000,
        on('https://shop.example.com/cart?x=1', 'v2', {
          ...adobe('', '/b/ss/shopprod/1/s2'),
          method: 'POST',
          requestBody: 'pageName=Cart&v1=a&v3=c\npageName=Cart&v1=z&v3=c',
        }),
      ),
    ]),
  )
  const headers = [...page.querySelectorAll('thead th')].slice(1)
  expect(headers.map(text)).toEqual([
    `#1 / ${new Date(START + 1_500).toLocaleTimeString()} +00:01.5 · Hit 1 of 1 Baseline`,
    `#2 /cart New page ${new Date(START + 62_000).toLocaleTimeString()} +01:02.0 · Hit 1 of 2 vs #1 · +1 ~1 −1`,
    `#3 /cart ${new Date(START + 62_000).toLocaleTimeString()} +01:02.0 · Hit 2 of 2 vs #2 · +0 ~1 −0`,
  ])
})
