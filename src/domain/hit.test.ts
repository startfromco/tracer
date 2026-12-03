import { expect, test } from 'vitest'
import { detectValueType, safeDecode, splitHits } from './hit'

test('safeDecode percent-decodes and turns + into space', () => {
  expect(safeDecode('page%20view+now%2B1')).toBe('page view now+1')
})

test('safeDecode falls back to the raw text on malformed encoding', () => {
  expect(safeDecode('100%+off%E0%A4%A')).toBe('100%+off%E0%A4%A')
})

test('true and false are boolean', () => {
  expect(detectValueType('true')).toEqual({ type: 'boolean' })
  expect(detectValueType('false')).toEqual({ type: 'boolean' })
  expect(detectValueType('True')).toEqual({ type: 'string' })
})

test('finite numeric strings are number', () => {
  expect(detectValueType('42')).toEqual({ type: 'number' })
  expect(detectValueType('-3.5')).toEqual({ type: 'number' })
  expect(detectValueType('')).toEqual({ type: 'string' })
  expect(detectValueType('Infinity')).toEqual({ type: 'string' })
  expect(detectValueType('12px')).toEqual({ type: 'string' })
})

test('braced or bracketed text that parses is JSON with a 2-space pretty form', () => {
  expect(detectValueType('{"a":[1,2]}')).toEqual({
    type: 'json',
    prettyValue: '{\n  "a": [\n    1,\n    2\n  ]\n}',
  })
  expect(detectValueType('[]')).toEqual({ type: 'json', prettyValue: '[]' })
  expect(detectValueType('{not json}')).toEqual({ type: 'string' })
})

test('a multi-line payload yields one Hit per line', () => {
  expect(splitHits('en=a&v=2\nen=b\r\n\nen=c')).toEqual(['en=a&v=2', 'en=b', 'en=c'])
})
