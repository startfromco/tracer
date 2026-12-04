/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const files = (readdirSync('src', { recursive: true }) as string[]).map((file) => join('src', file))
const source = files
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => [file, readFileSync(file, 'utf8')] as const)

test('the side panel is the only HTML entry point (ADR-0001)', () => {
  expect(files.filter((file) => file.endsWith('.html'))).toEqual(['src/sidepanel/index.html'])
  expect(readFileSync('manifest.config.ts', 'utf8')).not.toMatch(/options_(ui|page)/)
})

// The one exit ADR-0001 allows: the Pending Restore banner's chrome://extensions link.
const EXTENSIONS_LINK = 'chrome.tabs.create({ url: EXTENSIONS_PAGE })'

test('nothing opens a tab, window or options page', () => {
  for (const [file, text] of source) {
    const allowed = file === join('src', 'sidepanel', 'PendingRestoreBanner.tsx')
    expect(allowed ? text.replace(EXTENSIONS_LINK, '') : text, file).not.toMatch(
      /tabs\.create|windows\.create|openOptionsPage|window\.open/,
    )
  }
})

test('no text is set below 12px', () => {
  // Tailwind's smallest named size, text-xs, is 12px; arbitrary sizes could go lower.
  for (const [file, text] of source) expect(text, file).not.toMatch(/text-\[\d/)
  const css = readFileSync('src/sidepanel/index.css', 'utf8')
  for (const [, size] of css.matchAll(/font-size: (\d+)px/g))
    expect(Number(size)).toBeGreaterThanOrEqual(12)
})
