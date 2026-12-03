import { expect, test } from 'vitest'
import { alignVersions, bumpType, higherVersion, isValid, nextVersion } from './version.mjs'

test('validates conventional headers', () => {
  for (const ok of ['feat: x', 'fix(ui): x', 'feat(api)!: x', 'chore: x', 'Merge branch "a"'])
    expect(isValid(ok), ok).toBe(true)
  for (const bad of ['added stuff', 'feat:x', 'feature: x', 'feat(): x', 'Feat: x'])
    expect(isValid(bad), bad).toBe(false)
})

test('maps commit to bump type', () => {
  expect(bumpType('feat: x')).toBe('minor')
  expect(bumpType('fix: x')).toBe('patch')
  expect(bumpType('refactor: x')).toBe('patch')
  expect(bumpType('perf: x')).toBe('patch')
  for (const none of ['chore(deps): x', 'docs: x', 'style: x', 'test: x', 'build: x', 'ci: x'])
    expect(bumpType(none), none).toBeNull()
  expect(bumpType('chore!: drop node 18')).toBe('major')
  expect(bumpType('fix!: x')).toBe('major')
  expect(bumpType('feat(api)!: x')).toBe('major')
  expect(bumpType('fix: x\n\nBREAKING CHANGE: gone')).toBe('major')
  expect(bumpType('Merge branch "a"')).toBeNull()
})

test('bumps semver and resets lower parts', () => {
  expect(nextVersion('1.2.3', 'patch')).toBe('1.2.4')
  expect(nextVersion('1.2.3', 'minor')).toBe('1.3.0')
  expect(nextVersion('1.2.3', 'major')).toBe('2.0.0')
  expect(nextVersion('1.2.3', null)).toBe('1.2.3')
})

test('picks the higher of two versions numerically', () => {
  expect(higherVersion('0.6.0', '0.7.0')).toBe('0.7.0')
  expect(higherVersion('0.10.0', '0.9.0')).toBe('0.10.0')
  expect(higherVersion('1.0.0', '0.99.99')).toBe('1.0.0')
})

test('merge driver aligns every side on the higher version', () => {
  const pkg = (v: string) => `{\n  "name": "x",\n  "version": "${v}"\n}\n`
  expect(alignVersions(pkg('0.5.0'), pkg('0.6.0'), pkg('0.5.3'))).toEqual(
    Array(3).fill(pkg('0.6.0')),
  )
  expect(alignVersions(pkg('0.5.0'), pkg('0.5.3'), pkg('0.6.0'))).toEqual(
    Array(3).fill(pkg('0.6.0')),
  )
})
