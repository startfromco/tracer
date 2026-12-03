import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'

// Page scripts must run synchronously at document_start, so crxjs must emit them as
// self-contained IIFEs rather than loaders that import() the real code (#4).
test('the page-hook and bridge the background registers are standalone IIFEs', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'tracer-build-'))
  const vite = resolve('node_modules/.bin/vite')
  const run = spawnSync(vite, ['build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'])
  expect(run.status, String(run.stderr)).toBe(0)
  const assets = readdirSync(join(outDir, 'assets'))
  const worker = assets.filter((file) => file.startsWith('index.ts-'))
  const workerCode = worker.map((file) => readFileSync(join(outDir, 'assets', file), 'utf8')).join()
  for (const name of ['page-hook', 'bridge']) {
    const path = new RegExp(`[\\w/.-]*/${name}[\\w.-]*\\.js`).exec(workerCode)?.[0]
    expect(path, `${name} path in the service worker`).toBeDefined()
    const code = readFileSync(join(outDir, path as string), 'utf8')
    expect(code).not.toMatch(/\bimport\s*[({"']|\bimport\s+\w|^export /m)
    expect(code).toMatch(/^\(function|^\(\(\)|^var \w+=\(function|^!function/)
  }
}, 30_000)
