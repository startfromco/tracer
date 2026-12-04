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
