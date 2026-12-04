import { expect, test } from 'vitest'
import {
  addConsoleEntry,
  CONSOLE_ARG_LIMIT,
  type ConsoleBuffer,
  MAX_CONSOLE_ENTRIES,
  type NewConsoleEntry,
  serialiseArg,
  topFrame,
} from './console'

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

test('the top frame that is not an extension frame gives the source location', () => {
  const stack = [
    'Error',
    '    at console.error (chrome-extension://abc/page-hook.js:3:9)',
    '    at track (https://a.com/app.js:10:5)',
    '    at https://a.com/main.js:2:1',
  ].join('\n')
  expect(topFrame(stack)).toEqual({
    sourceUrl: 'https://a.com/app.js',
    lineNumber: 10,
    columnNumber: 5,
  })
})

test('Firefox-style frames and anonymous frames are read too', () => {
  expect(topFrame('track@https://a.com/app.js:7:3')).toEqual({
    sourceUrl: 'https://a.com/app.js',
    lineNumber: 7,
    columnNumber: 3,
  })
  expect(topFrame('Error\n    at https://a.com/main.js:2:1')).toEqual({
    sourceUrl: 'https://a.com/main.js',
    lineNumber: 2,
    columnNumber: 1,
  })
})

test('a stack with only extension frames, or none, gives no location', () => {
  expect(topFrame('Error\n    at f (chrome-extension://abc/x.js:1:1)')).toEqual({})
  expect(topFrame(undefined)).toEqual({})
  expect(topFrame('Error: no frames')).toEqual({})
})

const observed = (id: string, change: Partial<NewConsoleEntry> = {}): NewConsoleEntry => ({
  id,
  level: 'error',
  source: 'console',
  message: 'boom',
  args: ['boom'],
  sourceUrl: 'https://a.com/app.js',
  lineNumber: 1,
  columnNumber: 2,
  pageUrl: 'https://a.com/',
  timestamp: 1000,
  ...change,
})

const EMPTY: ConsoleBuffer = { entries: [], truncated: false }

test('a new entry is appended with a count of one', () => {
  const buffer = addConsoleEntry(EMPTY, observed('a'))
  expect(buffer.entries).toEqual([{ ...observed('a'), count: 1, lastTimestamp: 1000 }])
  expect(buffer.truncated).toBe(false)
})

test('a consecutive duplicate collapses into the last entry, counting it', () => {
  let buffer = addConsoleEntry(EMPTY, observed('a'))
  buffer = addConsoleEntry(buffer, observed('b', { timestamp: 2000 }))
  buffer = addConsoleEntry(buffer, observed('c', { timestamp: 3000 }))
  expect(buffer.entries).toEqual([{ ...observed('a'), count: 3, lastTimestamp: 3000 }])
})

test.each<[string, Partial<NewConsoleEntry>]>([
  ['level', { level: 'warn' }],
  ['source', { source: 'exception' }],
  ['message', { message: 'other' }],
  ['stack', { stack: 'Error: boom' }],
  ['source URL', { sourceUrl: 'https://a.com/b.js' }],
  ['line', { lineNumber: 9 }],
  ['column', { columnNumber: 9 }],
  ['page URL', { pageUrl: 'https://a.com/next' }],
])('an entry differing in %s does not collapse', (_, change) => {
  const buffer = addConsoleEntry(addConsoleEntry(EMPTY, observed('a')), observed('b', change))
  expect(buffer.entries.map(({ id }) => id)).toEqual(['a', 'b'])
})

test('only consecutive duplicates collapse', () => {
  let buffer = addConsoleEntry(EMPTY, observed('a'))
  buffer = addConsoleEntry(buffer, observed('b', { message: 'other' }))
  buffer = addConsoleEntry(buffer, observed('c'))
  expect(buffer.entries.map(({ id }) => id)).toEqual(['a', 'b', 'c'])
})

test('past 500 entries the oldest is dropped and the buffer marked truncated', () => {
  let buffer = EMPTY
  for (let i = 0; i < 501; i++)
    buffer = addConsoleEntry(buffer, observed(`e${i}`, { message: `m${i}` }))
  expect(MAX_CONSOLE_ENTRIES).toBe(500)
  expect(buffer.entries).toHaveLength(500)
  expect(buffer.entries[0].id).toBe('e1')
  expect(buffer.entries.at(-1)?.id).toBe('e500')
  expect(buffer.truncated).toBe(true)
})
