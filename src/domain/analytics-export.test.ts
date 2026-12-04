import { expect, test } from 'vitest'
import { analyticsJson } from './analytics-export'
import type { CapturedRequest } from './captured-request'
import type { Recording } from './recording'
import { exportFilename } from './timeline-export'

const START = Date.UTC(2026, 10, 21, 9, 5, 0)
const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/cart',
  name: 'shop.example.com – 21 Nov 2026, 09:05',
  startedAt: START,
  stoppedAt: START + 125_000,
}
const EXPORTED = Date.UTC(2026, 10, 22, 10, 0, 0)

const exported = (requests: CapturedRequest[] = [], input: { recording?: Recording } = {}) => {
  const text = analyticsJson({ recording, requests, exportedAt: EXPORTED, ...input })
  return { text, data: JSON.parse(text) }
}

test('the file is named like the Timeline, with an -analytics.json suffix', () => {
  const local = { ...recording, startedAt: new Date(2026, 10, 21, 9, 5).getTime() }
  expect(exportFilename(local, '-analytics.json')).toBe(
    'tracer-shop.example.com-2026-11-21-0905-analytics.json',
  )
})

test('the file is pretty-printed and carries its format, version and Recording', () => {
  const { text, data } = exported()
  expect(text).toContain('\n  "format": "tracer.analytics",\n')
  expect(data).toEqual({
    format: 'tracer.analytics',
    version: 1,
    exportedAt: '2026-11-22T10:00:00.000Z',
    recording: {
      hostname: 'shop.example.com',
      startedAt: '2026-11-21T09:05:00.000Z',
      stoppedAt: '2026-11-21T09:07:05.000Z',
      durationMs: 125_000,
    },
    pages: [],
  })
})

const GA = 'https://region1.google-analytics.com/g/collect'
const hit = (
  id: string,
  offset: number,
  query: string,
  extra: Partial<CapturedRequest> = {},
): CapturedRequest => ({
  id,
  tabId: 3,
  method: 'POST',
  url: `${GA}?${query}`,
  query,
  sentAt: START + offset,
  matchedPattern: 'google-analytics.com',
  resourceType: 'ping',
  recordingId: 'rec1',
  page: { visitId: 'v1', url: 'https://shop.example.com/cart?step=1' },
  ...extra,
})

test('events are grouped by Page Visit in the order they were sent', () => {
  const checkout = { visitId: 'v2', url: 'https://shop.example.com/checkout' }
  const { data } = exported([
    hit('c', 9_000, 'v=2&tid=G-1&en=purchase', { page: checkout }),
    hit('a', 1_000, 'v=2&tid=G-1&en=page_view'),
    hit('b', 2_500, 'v=2&tid=G-1&en=add_to_cart'),
  ])
  expect(data.pages).toEqual([
    {
      path: '/cart',
      url: 'https://shop.example.com/cart?step=1',
      host: 'shop.example.com',
      firstEventAt: '2026-11-21T09:05:01.000Z',
      events: [
        expect.objectContaining({
          name: 'page_view',
          vendor: 'ga',
          timestamp: '2026-11-21T09:05:01.000Z',
          offsetMs: 1_000,
          pagePath: '/cart',
        }),
        expect.objectContaining({ name: 'add_to_cart', offsetMs: 2_500 }),
      ],
    },
    {
      path: '/checkout',
      url: 'https://shop.example.com/checkout',
      host: 'shop.example.com',
      firstEventAt: '2026-11-21T09:05:09.000Z',
      events: [expect.objectContaining({ name: 'purchase', pagePath: '/checkout' })],
    },
  ])
})

test('events sent with no Page Visit fall in a page with a null path, url and host', () => {
  const { data } = exported([hit('a', 1_000, 'v=2&tid=G-1&en=page_view', { page: undefined })])
  expect(data.pages).toEqual([
    {
      path: null,
      url: null,
      host: null,
      firstEventAt: '2026-11-21T09:05:01.000Z',
      events: [expect.objectContaining({ name: 'page_view', pagePath: null })],
    },
  ])
})

test('a batch position is given only when the request held more than one Hit', () => {
  const { data } = exported([
    hit('a', 1_000, 'v=2&tid=G-1&en=page_view'),
    hit('b', 2_000, 'v=2&tid=G-1', { requestBody: 'en=scroll\nen=click' }),
  ])
  const [single, first, second] = data.pages[0].events
  expect(single).not.toHaveProperty('batch')
  expect(first).toMatchObject({ name: 'scroll', batch: { index: 1, size: 2 } })
  expect(second).toMatchObject({ name: 'click', batch: { index: 2, size: 2 } })
})

const ADOBE = 'https://metrics.example.com/b/ss/suite1/1/JS-2.22.0/s123'
const adobeHit = (query: string): CapturedRequest => ({
  ...hit('adobe', 1_000, query),
  url: `${ADOBE}?${query}`,
  matchedPattern: 'example.com',
})
const properties = (request: CapturedRequest) =>
  exported([request]).data.pages[0].events[0].properties

test('GA4 properties are grouped as params, eventParams, userProperties and other', () => {
  expect(
    properties(hit('a', 1_000, 'v=2&tid=G-1&en=login&ep.method=email&up.tier=gold&zz=1')),
  ).toEqual({
    params: { v: '2', tid: 'G-1', en: 'login' },
    eventParams: { method: 'email' },
    userProperties: { tier: 'gold' },
    other: { zz: '1' },
  })
})

test('Adobe properties are grouped as eVars, props and other', () => {
  const event = exported([adobeHit('AQB=1&pageName=Cart&v3=member&c7=blue&h1=a%7Cb&AQE=1')]).data
    .pages[0].events[0]
  expect(event).toMatchObject({ name: 'Cart', vendor: 'adobe' })
  expect(event.properties).toEqual({
    eVars: { eVar3: 'member' },
    props: { prop7: 'blue' },
    other: { AQB: '1', pageName: 'Cart', hier1: 'a|b', AQE: '1' },
  })
})

test('JSON object and array values are written as JSON; numeric and boolean strings stay strings', () => {
  const items = encodeURIComponent('[{"id":"001"}]')
  const cart = encodeURIComponent('{"total":12.5}')
  const broken = encodeURIComponent('{not json')
  expect(
    properties(
      hit(
        'a',
        1_000,
        `v=2&tid=G-1&en=x&ep.items=${items}&ep.cart=${cart}&ep.code=001&ep.ok=true&ep.raw=${broken}`,
      ),
    ).eventParams,
  ).toEqual({
    items: [{ id: '001' }],
    cart: { total: 12.5 },
    code: '001',
    ok: 'true',
    raw: '{not json',
  })
})

test('a repeated key is written as an array of its values', () => {
  expect(
    properties(hit('a', 1_000, 'v=2&tid=G-1&en=x&ep.tag=a&ep.tag=b&ep.tag=c')).eventParams,
  ).toEqual({ tag: ['a', 'b', 'c'] })
})

test('display keys that collide are told apart by their raw wire keys', () => {
  expect(
    properties(hit('a', 1_000, 'v=2&tid=G-1&en=x&ep.qty=two&epn.qty=2&ep.sku=A1')).eventParams,
  ).toEqual({ 'ep.qty': 'two', 'epn.qty': '2', sku: 'A1' })
})

test('requests with no recognised Vendor are left out', () => {
  const api: CapturedRequest = {
    ...hit('api', 500, 'id=7'),
    url: 'https://shop.example.com/api/cart?id=7',
  }
  const { data } = exported([api, hit('a', 1_000, 'v=2&tid=G-1&en=page_view')])
  expect(data.pages).toHaveLength(1)
  expect(data.pages[0].events).toEqual([expect.objectContaining({ name: 'page_view' })])
  expect(exported([api]).data.pages).toEqual([])
})
