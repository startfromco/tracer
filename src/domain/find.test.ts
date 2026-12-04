import { expect, test } from 'vitest'
import { anyMatches, filterJson, filterLines, findMatches } from './find'

test('matches are case-insensitive, literal and do not overlap', () => {
  expect(findMatches('Page_View page_view', 'PAGE')).toEqual([0, 10])
  expect(findMatches('a.b axb', '.')).toEqual([1])
  expect(findMatches('aaaa', 'aa')).toEqual([0, 2])
})

test('an empty query matches nothing', () => {
  expect(findMatches('anything', '')).toEqual([])
})

test('JSON is pruned to the branches that match, keeping the whole subtree of a matching key', () => {
  const json = {
    user: { name: 'Ada', id: 7 },
    items: [
      { sku: 'zz-1', qty: 2 },
      { sku: 'b', qty: 3 },
    ],
    zzKey: { deep: [1, { x: 'y' }] },
    other: true,
  }
  expect(filterJson(json, 'ZZ')).toEqual({
    items: [{ sku: 'zz-1' }],
    zzKey: { deep: [1, { x: 'y' }] },
  })
  expect(filterJson(json, 'ada')).toEqual({ user: { name: 'Ada' } })
  expect(filterJson(json, '7')).toEqual({ user: { id: 7 } })
  expect(filterJson(json, 'nothing')).toBeUndefined()
  expect(filterJson('zz', 'zz')).toBe('zz')
})

test('plain text is filtered to the lines that match', () => {
  expect(filterLines('one zz\ntwo\nZZ three\r\nfour', 'zz')).toBe('one zz\nZZ three')
  expect(filterLines('one\ntwo', 'zz')).toBe('')
})

test('a match anywhere in any of the texts counts, ignoring case', () => {
  expect(anyMatches(['Key', 'Some Value'], 'value')).toBe(true)
  expect(anyMatches(['Key', undefined], 'value')).toBe(false)
})
