import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import { groupHistory, timelineSections } from './history'
import type { Snapshot } from './snapshot'

const at = (iso: string) => new Date(iso).getTime()
const NOW = at('2026-11-21T15:00:00')

let n = 0
/** A GA4 hit, or an API Call when `en` is omitted. */
function request(
  sentAt: string,
  page?: [visitId: string, url: string],
  en?: string,
): CapturedRequest {
  const url = en ? `https://g.com/g/collect?v=2&en=${en}` : 'https://api.shop.com/cart'
  return {
    id: `r${++n}`,
    tabId: 1,
    method: 'GET',
    url,
    query: en ? `v=2&en=${en}` : '',
    sentAt: at(sentAt),
    matchedPattern: 'x',
    resourceType: 'xmlhttprequest',
    page: page && { visitId: page[0], url: page[1] },
  }
}

test('days read Today, Yesterday, then a calendar date, newest first', () => {
  const days = groupHistory(
    [
      request('2026-11-19T10:00:00'),
      request('2026-11-21T09:00:00'),
      request('2026-11-20T23:59:00'),
    ],
    NOW,
  )
  expect(days.map((day) => day.label)).toEqual(['Today', 'Yesterday', 'Nov 19, 2026'])
})

test('within a day requests sit under their Page Visit with its path, start, hostname and counts', () => {
  const home: [string, string] = ['v1', 'https://shop.com/?utm=1']
  const product: [string, string] = ['v2', 'https://shop.com/product/7?ref=x']
  const days = groupHistory(
    [
      request('2026-11-21T10:00:05', home, 'page_view'),
      request('2026-11-21T10:00:09', home),
      request('2026-11-21T10:01:00', product, 'page_view'),
      request('2026-11-21T10:01:02', product, 'add_to_cart'),
      request('2026-11-21T10:01:03', product),
    ],
    NOW,
  )
  expect(days).toHaveLength(1)
  const [newest, oldest] = days[0].sections
  expect(newest.visit).toEqual({
    url: 'https://shop.com/product/7?ref=x',
    path: '/product/7',
    hostname: 'shop.com',
    startedAt: at('2026-11-21T10:01:00'),
    analytics: 2,
    api: 1,
  })
  expect(newest.requests.map((r) => r.sentAt)).toEqual([
    at('2026-11-21T10:01:03'),
    at('2026-11-21T10:01:02'),
    at('2026-11-21T10:01:00'),
  ])
  expect(oldest.visit).toMatchObject({ path: '/', analytics: 1, api: 1 })
})

test('a hash route is part of the Page Path', () => {
  const [day] = groupHistory(
    [request('2026-11-21T10:00:00', ['v', 'https://a.com/app#/cart?x=1'])],
    NOW,
  )
  expect(day.sections[0].visit?.path).toBe('/app#/cart')
})

test('requests without a Page Visit are still listed under their day', () => {
  const [today, yesterday] = groupHistory(
    [
      request('2026-11-21T10:00:00', ['v1', 'https://a.com/p']),
      request('2026-11-21T09:00:00'),
      request('2026-11-20T09:00:00'),
    ],
    NOW,
  )
  expect(today.sections.map((s) => [s.visit?.path, s.requests.length])).toEqual([
    ['/p', 1],
    [undefined, 1],
  ])
  expect(yesterday.sections[0].requests).toHaveLength(1)
})

test('a Page Visit that crosses midnight starts at its earliest request', () => {
  const page: [string, string] = ['v1', 'https://a.com/p']
  const [today, yesterday] = groupHistory(
    [request('2026-11-21T00:01:00', page), request('2026-11-20T23:59:00', page)],
    NOW,
  )
  expect(today.sections[0].visit?.startedAt).toBe(at('2026-11-20T23:59:00'))
  expect(yesterday.sections[0].visit?.startedAt).toBe(at('2026-11-20T23:59:00'))
  expect(today.sections[0].key).not.toBe(yesterday.sections[0].key)
})

test('a Page Visit keeps its start and counts when only some of its requests are shown', () => {
  const visit: [string, string] = ['v', 'https://shop.com/cart']
  const first = request('2026-11-21T10:00:00', visit, 'page_view')
  const second = request('2026-11-21T10:00:05', visit)
  const hidden = request('2026-11-20T10:00:00', ['w', 'https://shop.com/'])
  const days = groupHistory([first, second, hidden], NOW, (r) => r !== first && r !== hidden)
  expect(days).toHaveLength(1)
  expect(days[0].sections[0].requests).toEqual([second])
  expect(days[0].sections[0].visit).toMatchObject({ startedAt: first.sentAt, analytics: 1, api: 1 })
})

test('a Page Visit reports the URL it was entered with, not a later query-only change', () => {
  const [day] = groupHistory(
    [
      request('2026-11-21T10:00:09', ['v', 'https://shop.com/?tab=2']),
      request('2026-11-21T10:00:00', ['v', 'https://shop.com/?utm_source=mail']),
    ],
    NOW,
  )
  expect(day.sections[0].visit?.url).toBe('https://shop.com/?utm_source=mail')
})

test('a timeline interleaves Snapshots with requests by time, inside their Page Visit sections, without counting them', () => {
  const home: [string, string] = ['home', 'https://shop.com/']
  const cart: [string, string] = ['cart', 'https://shop.com/cart']
  const snapshot = (id: string, time: string, visitId: string, url: string): Snapshot => ({
    id,
    recordingId: 'rec',
    url,
    at: at(time),
    page: { visitId, url },
    width: 1,
    height: 1,
    png: new Blob(),
  })
  const hit = request('2026-11-21T10:00:02', home, 'page_view')
  const api = request('2026-11-21T10:00:10', home)
  const shotHome = snapshot('s1', '2026-11-21T10:00:05', ...home)
  // A Page Visit with only a Snapshot still gets its section.
  const shotCart = snapshot('s2', '2026-11-21T10:01:00', ...cart)
  const sections = timelineSections([api, hit], [shotCart, shotHome])
  expect(sections.map((s) => s.visit?.path)).toEqual(['/', '/cart'])
  expect(sections[0].requests.map((item) => item.id)).toEqual([hit.id, 's1', api.id])
  expect(sections[0].visit).toMatchObject({ analytics: 1, api: 1 })
  expect(sections[1].requests.map((item) => item.id)).toEqual(['s2'])
  expect(sections[1].visit).toMatchObject({ analytics: 0, api: 0, startedAt: shotCart.at })
})

test('a timeline keeps a Page Visit that spans midnight in one section', () => {
  const before = request('2026-11-20T23:59:58', ['v1', 'https://shop.com/'], 'page_view')
  const after = request('2026-11-21T00:00:02', ['v1', 'https://shop.com/'])
  const sections = timelineSections([after, before])
  expect(sections).toHaveLength(1)
  expect(sections[0].requests.map((item) => item.id)).toEqual([before.id, after.id])
})
