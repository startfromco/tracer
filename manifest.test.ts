import { expect, test } from 'vitest'
import manifest from './manifest.config.ts'

test('declares the permissions capture needs', async () => {
  const resolved =
    typeof manifest === 'function'
      ? await manifest({ command: 'build', mode: 'production' })
      : manifest
  expect(resolved.permissions).toEqual(
    expect.arrayContaining(['webRequest', 'tabs', 'storage', 'sidePanel', 'scripting', 'debugger']),
  )
  expect(resolved.host_permissions).toEqual(['<all_urls>'])
})

test('declares the Focus Mode permissions as optional', async () => {
  const resolved =
    typeof manifest === 'function'
      ? await manifest({ command: 'build', mode: 'production' })
      : manifest
  expect(resolved.optional_permissions).toEqual(['management', 'contentSettings'])
})
