import { expect, test } from 'vitest'
import { installFakeChrome } from '../testing/fake-chrome'
import {
  type AppConfig,
  activePatterns,
  MATCH_PATTERN_CONFIG_KEY,
  onMatchPatternConfigChanged,
  readMatchPatternConfig,
} from './match-patterns'

const app = (appName: string, enabled: boolean, ...patterns: string[]): AppConfig => ({
  appName,
  enabled,
  groups: [{ name: 'Group', patterns }],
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

test('a malformed stored config keeps only its well-formed Custom patterns and Apps', async () => {
  const { chrome } = installFakeChrome()
  await chrome.storage.local.set({
    [MATCH_PATTERN_CONFIG_KEY]: {
      custom: ['a', 7, null],
      apps: [app('Shop', true, 'b'), { appName: 'Broken', enabled: 'yes', matchers: 'x' }, null],
    },
  })
  expect(await readMatchPatternConfig()).toEqual({ custom: ['a'], apps: [app('Shop', true, 'b')] })
})

test('a stored config that is not an object reads as an empty config, also on change', async () => {
  const { chrome } = installFakeChrome()
  const changed: unknown[] = []
  onMatchPatternConfigChanged((config) => changed.push(config))
  await chrome.storage.local.set({ [MATCH_PATTERN_CONFIG_KEY]: 'garbage' })
  expect(await readMatchPatternConfig()).toEqual({ custom: [] })
  expect(changed).toEqual([{ custom: [] }])
})

test('Apps stored before the groups/patterns rename still read back', async () => {
  const { chrome } = installFakeChrome()
  await chrome.storage.local.set({
    [MATCH_PATTERN_CONFIG_KEY]: {
      custom: [],
      apps: [{ appName: 'Shop', enabled: true, matchers: [{ name: 'Group', matchers: ['b'] }] }],
    },
  })
  expect(await readMatchPatternConfig()).toEqual({ custom: [], apps: [app('Shop', true, 'b')] })
})
