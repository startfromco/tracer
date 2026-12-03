import { expect, test } from 'vitest'
import { type AppConfig, activePatterns } from './match-patterns'

const app = (appName: string, enabled: boolean, ...patterns: string[]): AppConfig => ({
  appName,
  enabled,
  matchers: [{ name: 'Group', matchers: patterns }],
})

test('enabled Apps add their patterns after Custom patterns, de-duplicated', () => {
  expect(
    activePatterns({
      custom: ['a', 'b'],
      apps: [app('Shop', true, 'b', 'c'), app('Blog', true, 'c', 'd')],
    }),
  ).toEqual(['a', 'b', 'c', 'd'])
})

test("a disabled App's patterns are inactive unless Custom or an enabled App also has them", () => {
  expect(
    activePatterns({
      custom: ['a'],
      apps: [app('Off', false, 'a', 'x', 'y'), app('On', true, 'y')],
    }),
  ).toEqual(['a', 'y'])
})

test('a config saved before Apps existed has only Custom patterns', () => {
  expect(activePatterns({ custom: ['a'] })).toEqual(['a'])
})
