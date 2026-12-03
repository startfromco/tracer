import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import { groupHistory } from './history'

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
