import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// DESIGN.md's Tonal Rule: colour comes from the tokens and depth from tonal surfaces.
// Bans gradients, blur, raw colours and every radius (all corners are square); the dialog sheet's shadow-xl is the one shadow.
const BANNED =
  /(?<![\w-])(shadow-(?!xl(?![\w-])|none)[\w-]+|shadow(?![\w-])|rounded(?:-[\w-]+|-\[[^\]]+\])?|blur(-\w+)?|backdrop-[\w-]+|bg-gradient-[\w-]+|(?:bg|text|border)-\[#[\da-f]+\])(?![\w-])/gi

function bannedClasses(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  return [...code.matchAll(BANNED)].map((m) => m[0])
}

test('flags stray shadows, blur, gradients, raw colours and any radius', () => {
  expect(
    bannedClasses(
      "cn('shadow-lg rounded-[3px] p-2', 'backdrop-blur-sm bg-gradient-to-r blur bg-[#fff]')",
    ),
  ).toEqual([
    'shadow-lg',
    'rounded-[3px]',
    'backdrop-blur-sm',
    'bg-gradient-to-r',
    'blur',
    'bg-[#fff]',
  ])
  expect(bannedClasses("// no shadow here\n'shadow-xl bg-muted hover:bg-foreground/8'")).toEqual([])
  expect(bannedClasses("'rounded rounded-full after:rounded-t-full'")).toEqual([
    'rounded',
    'rounded-full',
    'rounded-t-full',
  ])
})

test('src follows the Tonal Rule', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(
    (f) => /\.(tsx?|css)$/.test(f) && !f.includes('.test.'),
  )
  const hits = files.flatMap((f) =>
    bannedClasses(readFileSync(join('src', f), 'utf8')).map((c) => `${f}: ${c}`),
  )
  expect(hits).toEqual([])
})
