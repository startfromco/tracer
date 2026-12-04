import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// DESIGN.md's Opaque Rule: square, opaque, flat. Catches the Tailwind classes that break it.
// The dialog backdrop (`.dialog-scrim` in index.css) is its one recorded exception.
const BANNED =
  /(?<![\w-])(shadow(?!-none)(-[\w-]+)?|rounded(?!-none)(-[\w-]+)?|blur(-\w+)?|backdrop-[\w-]+|bg-gradient-[\w-]+|bg-[\w-]+\/\d+)(?![\w-])/g

function bannedClasses(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  return [...code.matchAll(BANNED)].map((m) => m[0])
}

test('flags shadows, rounding, blur, gradients and translucent fills', () => {
  expect(
    bannedClasses(
      "cn('shadow-lg rounded p-2', 'backdrop-blur-sm bg-black/50 bg-gradient-to-r blur')",
    ),
  ).toEqual(['shadow-lg', 'rounded', 'backdrop-blur-sm', 'bg-black/50', 'bg-gradient-to-r', 'blur'])
  expect(
    bannedClasses("// no shadow here\n'shadow-none rounded-none bg-muted opacity-50'"),
  ).toEqual([])
})

test('src follows the Opaque Rule', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(
    (f) => /\.(tsx?|css)$/.test(f) && !f.includes('.test.'),
  )
  const hits = files.flatMap((f) =>
    bannedClasses(readFileSync(join('src', f), 'utf8')).map((c) => `${f}: ${c}`),
  )
  expect(hits).toEqual([])
})
