import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { RawPayloadView } from './RawPayloadView'
import { TooltipProvider } from './ui/tooltip'

const writeText = vi.fn(() => Promise.resolve())

beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

const show = (payload: string) =>
  render(
    <TooltipProvider>
      <RawPayloadView payload={payload} />
    </TooltipProvider>,
  )

const copy = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

test('an empty payload says none was sent', () => {
  show('')
  expect(screen.getByText('No payload was sent with this request.')).toBeDefined()
})

test('JSON is pretty-printed with 2 spaces, highlighted, and copyable', () => {
  const { container } = show('{"name":"a","n":1,"ok":true,"x":null}')
  const pretty = '{\n  "name": "a",\n  "n": 1,\n  "ok": true,\n  "x": null\n}'
  expect(container.querySelector('pre')?.textContent).toBe(pretty)
  expect(screen.getByText('"name"').className).toContain('text-primary')
  expect(screen.getByText('"a"').className).toContain('text-code-string')
  for (const value of ['1', 'true', 'null'])
    expect(screen.getByText(value).className).toContain('text-code-number')
  copy('Copy payload')
  expect(writeText).toHaveBeenCalledWith(pretty)
})

test('key=value text shows a Parameters list with a Copy per row and Copy raw payload', () => {
  show('a=1&b=hello%20world\nc=3')
  expect(screen.getByRole('heading', { name: 'Parameters' })).toBeDefined()
  expect(screen.getByText('b')).toBeDefined()
  expect(screen.getByText('hello world')).toBeDefined()
  expect(screen.getByText('c')).toBeDefined()
  copy('Copy b')
  expect(writeText).toHaveBeenLastCalledWith('hello world')
  copy('Copy raw payload')
  expect(writeText).toHaveBeenLastCalledWith('a=1&b=hello%20world\nc=3')
})

test('any other text is a preformatted block with Copy', () => {
  const { container } = show('plain <text>\n  indented')
  expect(container.querySelector('pre')?.textContent).toBe('plain <text>\n  indented')
  expect(screen.queryByRole('heading', { name: 'Parameters' })).toBeNull()
  copy('Copy payload')
  expect(writeText).toHaveBeenCalledWith('plain <text>\n  indented')
})
