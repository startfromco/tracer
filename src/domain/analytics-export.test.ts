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
