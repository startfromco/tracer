import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { ga4Vendor } from '../domain/ga4'
import { DecodedPayloadView } from './DecodedPayloadView'
import { TooltipProvider } from './ui/tooltip'

const writeText = vi.fn((_: string) => Promise.resolve())

beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

const view = (payload: string) => (
  <TooltipProvider>
    <DecodedPayloadView vendor={ga4Vendor} payload={payload} />
  </TooltipProvider>
)
const show = (payload: string) => render(view(payload))

/** Display keys of the table rows, top to bottom. */
const keys = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].querySelector('code')?.textContent)

test('a Hit is a table of parameters: display key, its label, and the value', () => {
  show('en=page_view&ep.page_type=home&dl=https%3A%2F%2Fa.com%2F')
  expect(screen.getByRole('columnheader', { name: /Key/ })).toBeDefined()
  expect(screen.getByRole('columnheader', { name: 'Value' })).toBeDefined()
  const row = screen.getByRole('row', { name: /page_type/ })
  expect(within(row).getByText('home')).toBeDefined()
  expect(keys()).toEqual(['en', 'page_type', 'dl'])
  expect(screen.getByText('https://a.com/')).toBeDefined()
  expect(
    within(screen.getByRole('row', { name: /dl/ })).getByText('Document location'),
  ).toBeDefined()
})

test('a batched request has numbered chips that switch Hits, back to the first when the request changes', () => {
  const batch = 'en=page_view&ep.a=1\nen=scroll&ep.b=2'
  const { rerender } = show(batch)
  expect(keys()).toEqual(['en', 'a'])
  const scroll = screen.getByRole('button', { name: '2. scroll' })
  expect(screen.getByRole('button', { name: '1. page_view' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  fireEvent.click(scroll)
  expect(scroll.getAttribute('aria-pressed')).toBe('true')
  expect(keys()).toEqual(['en', 'b'])
  rerender(view('en=click&ep.c=3\nen=scroll&ep.d=4'))
  expect(keys()).toEqual(['en', 'c'])
})

test('a single Hit has no chips', () => {
  show('en=page_view')
  expect(screen.queryByRole('button', { name: /^1\./ })).toBeNull()
})
