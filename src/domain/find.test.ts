import { expect, test } from 'vitest'
import { findMatches } from './find'

test('matches are case-insensitive, literal and do not overlap', () => {
  expect(findMatches('Page_View page_view', 'PAGE')).toEqual([0, 10])
  expect(findMatches('a.b axb', '.')).toEqual([1])
  expect(findMatches('aaaa', 'aa')).toEqual([0, 2])
})

test('an empty query matches nothing', () => {
  expect(findMatches('anything', '')).toEqual([])
})
