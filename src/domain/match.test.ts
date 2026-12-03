import { expect, test } from 'vitest'
import { firstMatch } from './match'

test('returns the first pattern the URL contains', () => {
  expect(firstMatch('https://a.com/g/collect?v=2', ['nope', 'g/collect', 'a.com'])).toBe(
    'g/collect',
  )
})

test('matching is a case-sensitive substring', () => {
  expect(firstMatch('https://a.com/G/Collect', ['g/collect'])).toBeUndefined()
})

test('no patterns match nothing', () => {
  expect(firstMatch('https://a.com/', [])).toBeUndefined()
})
