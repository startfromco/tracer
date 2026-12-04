import { expect, test } from 'vitest'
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

test('the file is named after the host and local start time', () => {
  expect(exportFilename(recording)).toBe('tracer-shop.example.com-2026-11-21-0905.html')
})

test('the host is sanitized to filename-safe characters', () => {
  const odd = { ...recording, url: 'http://[::1]:8080/' }
  expect(exportFilename(odd)).toBe('tracer--1--2026-11-21-0905.html')
})
