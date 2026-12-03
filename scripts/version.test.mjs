import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bumpType, isValid, nextVersion } from './version.mjs'

test('validates conventional headers', () => {
  for (const ok of ['feat: x', 'fix(ui): x', 'feat(api)!: x', 'chore: x', 'Merge branch "a"'])
    assert.ok(isValid(ok), ok)
  for (const bad of ['added stuff', 'feat:x', 'feature: x', 'feat(): x', 'Feat: x'])
    assert.ok(!isValid(bad), bad)
})

test('maps commit to bump type', () => {
  assert.equal(bumpType('feat: x'), 'minor')
  assert.equal(bumpType('fix: x'), 'patch')
  assert.equal(bumpType('refactor: x'), 'patch')
  assert.equal(bumpType('perf: x'), 'patch')
  for (const none of ['chore(deps): x', 'docs: x', 'style: x', 'test: x', 'build: x', 'ci: x'])
    assert.equal(bumpType(none), null, none)
  assert.equal(bumpType('chore!: drop node 18'), 'major')
  assert.equal(bumpType('fix!: x'), 'major')
  assert.equal(bumpType('feat(api)!: x'), 'major')
  assert.equal(bumpType('fix: x\n\nBREAKING CHANGE: gone'), 'major')
  assert.equal(bumpType('Merge branch "a"'), null)
})

test('bumps semver and resets lower parts', () => {
  assert.equal(nextVersion('1.2.3', 'patch'), '1.2.4')
  assert.equal(nextVersion('1.2.3', 'minor'), '1.3.0')
  assert.equal(nextVersion('1.2.3', 'major'), '2.0.0')
  assert.equal(nextVersion('1.2.3', null), '1.2.3')
})
