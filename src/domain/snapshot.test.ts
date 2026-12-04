import { expect, test } from 'vitest'
import { pngSize } from './snapshot'

// The first 24 bytes of a real 1280×3417 PNG: signature, IHDR length and type, width, height.
const header = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x05,
  0x00, 0, 0, 0x0d, 0x59,
]

test('reads width and height from the PNG IHDR header', () => {
  expect(pngSize(new Uint8Array([...header, 8, 6, 0, 0, 0]))).toEqual({
    width: 1280,
    height: 3417,
  })
})

test('anything that is not a PNG has no size', () => {
  expect(pngSize(new Uint8Array(header.slice(0, 20)))).toBeUndefined()
  expect(pngSize(new Uint8Array([0xff, ...header.slice(1)]))).toBeUndefined()
})
