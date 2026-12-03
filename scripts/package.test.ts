import { expect, test } from 'vitest'
import { archivePath } from './package.mjs'

test('names the archive after the package version', () => {
  expect(archivePath('0.3.1', '0.3.1')).toBe('.artifacts/tracer-0.3.1.zip')
})

test('refuses when the built manifest version differs from package.json', () => {
  expect(() => archivePath('0.3.1', '0.3.0')).toThrow(/0\.3\.0.*0\.3\.1/)
})
