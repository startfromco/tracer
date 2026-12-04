import { expect, test } from 'vitest'
import type { CapturedRequest } from './captured-request'
import type { Recording } from './recording'
import {
  filterRecordings,
  groupRecordings,
  recordingDuration,
  recordingOffset,
} from './recording-list'

const at = (iso: string) => new Date(iso).getTime()
const NOW = at('2026-11-21T15:00:00')

const recording = (id: string, startedAt: string, host = 'shop.example.com'): Recording => ({
  id,
  tabId: 1,
  url: `https://${host}/`,
  name: `${host} – 21 Nov 2026, 14:05`,
  startedAt: at(startedAt),
  stoppedAt: at(startedAt) + 1000,
})

const hit = (recordingId: string, en: string): CapturedRequest => ({
  id: `${recordingId}-${en}`,
  tabId: 1,
  method: 'GET',
  url: `https://g.com/g/collect?v=2&en=${en}`,
  query: `v=2&en=${en}`,
  sentAt: NOW,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
  recordingId,
})

test('Recordings group by start day: Today, Yesterday, then a date, newest first', () => {
  const days = groupRecordings(
    [
      recording('a', '2026-11-21T09:00:00'),
      recording('b', '2026-11-21T14:00:00'),
      recording('c', '2026-11-20T23:59:00'),
      recording('d', '2026-11-18T10:00:00'),
    ],
    NOW,
  )
  expect(days.map((day) => [day.label, day.recordings.map(({ id }) => id)])).toEqual([
    ['Today', ['b', 'a']],
    ['Yesterday', ['c']],
    ['Nov 18, 2026', ['d']],
  ])
})

test('a search matches hostname, start date, Snapshot URLs and Captured Request content, ignoring case', () => {
  const shop = recording('shop', '2026-11-21T09:00:00')
  const blog = {
    ...recording('blog', '2026-11-20T09:00:00', 'blog.example.org'),
    name: 'blog.example.org – 20 Nov 2026, 09:00',
  }
  const content = {
    requests: [hit('shop', 'purchase'), hit('blog', 'page_view')],
    snapshots: [{ recordingId: 'blog', url: 'https://blog.example.org/posts/hello' }],
  }
  const ids = (search: string) =>
    filterRecordings([shop, blog], search, content).map(({ id }) => id)
  expect(ids('')).toEqual(['shop', 'blog'])
  expect(ids('BLOG.example')).toEqual(['blog'])
  expect(ids('21 nov')).toEqual(['shop'])
  expect(ids('posts/hello')).toEqual(['blog'])
  expect(ids('purchase')).toEqual(['shop'])
  expect(ids('nothing like it')).toEqual([])
})

test('duration reads in seconds, then minutes and seconds, then hours and minutes', () => {
  expect(recordingDuration(38_900)).toBe('38s')
  expect(recordingDuration(125_000)).toBe('2m 5s')
  expect(recordingDuration(3_725_000)).toBe('1h 2m')
})

test('an offset reads +MM:SS.t, then +H:MM:SS.t past an hour, tenths cut not rounded', () => {
  expect(recordingOffset(0)).toBe('+00:00.0')
  expect(recordingOffset(12_345)).toBe('+00:12.3')
  expect(recordingOffset(12_399)).toBe('+00:12.3')
  expect(recordingOffset(3_599_999)).toBe('+59:59.9')
  expect(recordingOffset(3_723_400)).toBe('+1:02:03.4')
  expect(recordingOffset(-50)).toBe('+00:00.0')
})
