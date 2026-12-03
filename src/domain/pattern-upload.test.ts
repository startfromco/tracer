import { expect, test } from 'vitest'
import { MAX_UPLOAD_BYTES, parsePatternUpload } from './pattern-upload'

const app = { appName: 'Shop', matchers: [{ name: 'GA4', matchers: ['g/collect'] }] }
const parsed = { appName: 'Shop', groups: [{ name: 'GA4', patterns: ['g/collect'] }] }
const parse = (value: unknown) => parsePatternUpload(JSON.stringify(value))
const errors = (value: unknown) => {
  const result = parse(value)
  return result.ok ? [] : result.errors
}

test('a single App object is accepted', () => {
  expect(parse(app)).toEqual({ ok: true, apps: [parsed] })
})

test('an array of Apps is accepted', () => {
  expect(parse([app, { ...app, appName: 'Blog' }])).toEqual({
    ok: true,
    apps: [parsed, { ...parsed, appName: 'Blog' }],
  })
})

test('patterns are trimmed and de-duplicated within a group', () => {
  const upload = { appName: ' Shop ', matchers: [{ name: ' GA4 ', matchers: ['a', ' a ', 'b'] }] }
  expect(parse(upload)).toEqual({
    ok: true,
    apps: [{ appName: 'Shop', groups: [{ name: 'GA4', patterns: ['a', 'b'] }] }],
  })
})

test('a file over 102,400 bytes of UTF-8 is rejected', () => {
  expect(MAX_UPLOAD_BYTES).toBe(102_400)
  // 'é' is two bytes, so this is under the limit in characters but over it in bytes.
  const text = JSON.stringify({ ...app, appName: 'é'.repeat(51_200) })
  expect(parsePatternUpload(text)).toEqual({
    ok: false,
    errors: ['$: the file is larger than 100 KB (102,400 bytes)'],
  })
})

test('text that is not plain JSON is rejected', () => {
  expect(parsePatternUpload('{appName: "Shop"}')).toEqual({
    ok: false,
    errors: ['$: not valid JSON'],
  })
})

test('the root must be an App or a non-empty array of Apps', () => {
  expect(errors([])).toEqual(['$: expected an App object or a non-empty array of Apps'])
  expect(errors('Shop')).toEqual(['$: expected an App object or a non-empty array of Apps'])
  expect(errors([app, 1])).toEqual(['$[1]: expected an App object'])
})

test('every App and Pattern Group rule is reported with its JSON path', () => {
  expect(
    errors([
      { appName: ' ', matchers: [], extra: 1 },
      {
        appName: 'Shop',
        matchers: [
          { name: 'GA4', matchers: ['ok', ' ', 2] },
          { name: 'GA4', matchers: [] },
          { matchers: ['x'], colour: 'red' },
          'nope',
        ],
      },
      app,
    ]),
  ).toEqual([
    '$[0].extra: unknown key',
    '$[0].appName: must be a non-blank string',
    '$[0].matchers: must be a non-empty array of Pattern Groups',
    '$[1].matchers[0].matchers[1]: must be a non-blank string',
    '$[1].matchers[0].matchers[2]: must be a non-blank string',
    '$[1].matchers[1].name: duplicate name "GA4" in this App',
    '$[1].matchers[1].matchers: must be a non-empty array of patterns',
    '$[1].matchers[2].colour: unknown key',
    '$[1].matchers[2].name: must be a non-blank string',
    '$[1].matchers[3]: expected a Pattern Group object',
    '$[2].appName: duplicate appName "Shop" in this file',
  ])
})

test('paths on a single-App root start at $', () => {
  expect(errors({ appName: 'Shop', matchers: 'g/collect' })).toEqual([
    '$.matchers: must be a non-empty array of Pattern Groups',
  ])
})
