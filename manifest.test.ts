import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import manifest from './manifest.config.ts'

const resolveManifest = () =>
  typeof manifest === 'function' ? manifest({ command: 'build', mode: 'production' }) : manifest

test('declares the permissions capture needs', async () => {
  const resolved = await resolveManifest()
  expect(resolved.permissions).toEqual(
    expect.arrayContaining(['webRequest', 'tabs', 'storage', 'sidePanel', 'scripting', 'debugger']),
  )
  expect(resolved.host_permissions).toEqual(['<all_urls>'])
})

test('declares the Focus Mode permissions as optional', async () => {
  const resolved = await resolveManifest()
  expect(resolved.optional_permissions).toEqual(['management', 'contentSettings'])
})

test('ships the toolbar and store icons at every size, from public/', async () => {
  const resolved = await resolveManifest()
  const sizes = ['16', '32', '48', '128'] as const
  const expected = Object.fromEntries(sizes.map((size) => [size, `icons/icon${size}.png`]))
  expect(resolved.icons).toEqual(expected)
  expect(resolved.action?.default_icon).toEqual(expected)
  for (const path of Object.values(expected)) {
    expect(existsSync(resolve('public', path)), path).toBe(true)
  }
})
