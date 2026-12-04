import { expect, test } from 'vitest'
import { CONSOLE_ARG_LIMIT, serialiseArg } from './console'

test.each([
  [null, 'null'],
  [undefined, 'undefined'],
  ['text', 'text'],
  [42, '42'],
  [true, 'true'],
  [123n, '123n'],
  [Symbol('tag'), 'Symbol(tag)'],
  [function track() {}, '[Function: track]'],
  [() => {}, '[Function: anonymous]'],
  [{ a: 1, b: [2] }, '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}'],
])('serialises %s', (value, expected) => {
  expect(serialiseArg(value)).toBe(expected)
})

test('an Error gives its name, message and stack', () => {
  const error = new TypeError('bad')
  error.stack = 'TypeError: bad\n    at f (https://a.com/app.js:1:2)'
  expect(serialiseArg(error)).toBe('TypeError: bad\n    at f (https://a.com/app.js:1:2)')
})

test('an Error without a stack gives its name and message', () => {
  const error = new RangeError('far')
  error.stack = undefined
  expect(serialiseArg(error)).toBe('RangeError: far')
})

test('a DOM element is its tag and id', () => {
  const div = document.createElement('div')
  div.id = 'hero'
  expect(serialiseArg(div)).toBe('<div#hero>')
  expect(serialiseArg(document.createElement('span'))).toBe('<span>')
})

test('cycles are marked, not followed', () => {
  const node: Record<string, unknown> = { name: 'loop' }
  node.self = node
  expect(serialiseArg(node)).toBe('{\n  "name": "loop",\n  "self": "[Circular]"\n}')
})

test('a value seen twice but not in a cycle is written twice', () => {
  const shared = { x: 1 }
  expect(JSON.parse(serialiseArg({ a: shared, b: shared }))).toEqual({ a: { x: 1 }, b: { x: 1 } })
})

test('a BigInt inside an object does not throw', () => {
  expect(serialiseArg({ n: 5n })).toBe('{\n  "n": "5n"\n}')
})

test('each serialised string is clipped to 16 KB', () => {
  expect(serialiseArg('x'.repeat(20_000))).toHaveLength(CONSOLE_ARG_LIMIT)
  expect(CONSOLE_ARG_LIMIT).toBe(16 * 1024)
})
