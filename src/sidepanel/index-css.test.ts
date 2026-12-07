/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// Vitest blanks CSS imports, so read the stylesheet and DESIGN.md from disk.
const css = readFileSync('src/sidepanel/index.css', 'utf8')
const design = readFileSync('DESIGN.md', 'utf8')

/** The `colors:` block of DESIGN.md's front matter, as name → hex. */
const designColors = Object.fromEntries(
  [...design.matchAll(/^ {2}([a-z-]+): "(#[0-9a-f]{6})"$/gm)].map(([, name, hex]) => [name, hex]),
)

/** Declarations inside the first `selector {` … `}` block. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0)
  return css.slice(start, css.indexOf('}', start))
}

test('every DESIGN.md colour is a light token on :root and a dark token on .dark', () => {
  const light = Object.entries(designColors).filter(([name]) => !name.endsWith('-dark'))
  expect(light.length).toBeGreaterThan(5)
  for (const [name, hex] of light) {
    expect(block(':root')).toContain(`--${name}: ${hex};`)
    expect(block('.dark')).toContain(`--${name}: ${designColors[`${name}-dark`] ?? hex};`)
  }
})

test('radii follow the Material shape scale and nothing is translucent', () => {
  expect(css).toMatch(/--radius-md: 8px;[^}]*--radius-lg: 12px;[^}]*--radius-3xl: 28px;/)
  expect(css).not.toMatch(/backdrop-filter|rgba\(|opacity:/)
  // The dialog backdrop is the one see-through surface.
  expect(css.match(/transparent\)/g)).toHaveLength(1)
  expect(css).toMatch(/\.dialog-scrim \{[^}]*color-mix\(in srgb, black 45%, transparent\)/)
})

test('main-pane padding is 12px, and 16px at the sides from 560px up', () => {
  expect(css).toMatch(/\.main-pane \{[^}]*padding: 12px;/)
  expect(css).toMatch(/@media \(width >= 560px\) \{\s*\.main-pane \{[^}]*padding: 12px 16px;/)
})

test('reduced motion drops layout and transform transitions', () => {
  expect(css).toMatch(
    /@media \(prefers-reduced-motion: reduce\) \{[^@]*transition-property: opacity, color, background-color, border-color !important;/,
  )
})

test('higher contrast strengthens muted text and hairlines', () => {
  expect(css).toMatch(/@media \(prefers-contrast: more\) \{[^@]*--text-muted: var\(--text\);/)
  expect(css).toMatch(/@media \(prefers-contrast: more\) \{[^@]*--border: var\(--outline\);/)
})
