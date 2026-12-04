import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { expect, test } from 'vitest'

const biome = resolve('node_modules/.bin/biome')

// Lints a file at `path` in a scratch copy of the project so the repo stays untouched.
function lintFails(path: string, source: string): boolean {
  const root = mkdtempSync(join(tmpdir(), 'tracer-boundaries-'))
  copyFileSync('biome.json', join(root, 'biome.json'))
  cpSync('biome-plugins', join(root, 'biome-plugins'), { recursive: true })
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), source)
  const run = spawnSync(biome, ['lint', '--vcs-enabled=false', path], { cwd: root })
  return run.status !== 0
}

test.each([
  ['src/background/x.ts', "import { App } from '../sidepanel/App'"],
  ['src/sidepanel/x.ts', "import '../background/background'"],
  ['src/storage/x.ts', "import '../background/background'"],
  ['src/storage/x.ts', "import '../sidepanel/App'"],
  ['src/storage/x.ts', "import '../page/bridge'"],
  ['src/domain/x.ts', "import '../storage/db'"],
  ['src/domain/x.ts', "import '../background/background'"],
  ['src/page/x.ts', "import '../background/background'"],
  ['src/page/x.ts', "import '../sidepanel/App'"],
])('%s may not %s', (path, source) => {
  expect(lintFails(path, `${source}\n`)).toBe(true)
})

test.each([
  ['src/background/x.ts', "import '../domain/match'\nimport '../storage/db'"],
  ['src/sidepanel/x.ts', "import '../domain/match'\nimport '../storage/db'"],
  ['src/storage/x.ts', "import '../domain/match'"],
  ['src/page/x.ts', "import '../domain/match'\nimport '../storage/match-patterns'"],
])('%s may %s', (path, source) => {
  expect(lintFails(path, `${source}\n`)).toBe(false)
})
