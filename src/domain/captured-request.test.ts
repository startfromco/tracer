import { expect, test } from 'vitest'
import { requestPayload } from './captured-request'

test('a JSON object or array body is kept intact, trimmed, and the query is ignored', () => {
  expect(requestPayload({ query: 'a=1', requestBody: ' {"b": 2}\n' })).toBe('{"b": 2}')
  expect(requestPayload({ query: '', requestBody: '[1,\n2]' })).toBe('[1,\n2]')
})

test('a non-JSON body gets the query prefixed to each line', () => {
  expect(requestPayload({ query: 'v=2&tid=G-1', requestBody: 'en=a\nen=b' })).toBe(
    'v=2&tid=G-1&en=a\nv=2&tid=G-1&en=b',
  )
})

test('a body without a query is used as it is', () => {
  expect(requestPayload({ query: '', requestBody: 'en=a\nen=b' })).toBe('en=a\nen=b')
})

test('a request with only a query uses the query', () => {
  expect(requestPayload({ query: 'v=2&en=x' })).toBe('v=2&en=x')
  expect(requestPayload({ query: 'v=2&en=x', requestBody: '' })).toBe('v=2&en=x')
  expect(requestPayload({ query: 'v=2&en=x', requestBody: '\n' })).toBe('v=2&en=x')
})

test('a request with no query and no body has an empty payload', () => {
  expect(requestPayload({ query: '' })).toBe('')
})
