import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { ga4Vendor } from '../domain/ga4'
import { DecodedPayloadView } from './DecodedPayloadView'
import { TooltipProvider } from './ui/tooltip'

const writeText = vi.fn((_: string) => Promise.resolve())

beforeEach(() => {
  localStorage.clear()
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

test('the filter narrows parameters by raw key, display key, value, pretty value or label, ignoring case', () => {
  show('en=page_view&ep.page_type=Home&dl=x&ep.items=%7B%22a%22%3A1%7D')
  const filter = screen.getByRole('searchbox', { name: 'Filter parameters' })
  const by = (text: string) => {
    fireEvent.change(filter, { target: { value: text } })
    return keys()
  }
  expect(by('EP.PAGE')).toEqual(['page_type'])
  expect(by('PAGE_T')).toEqual(['page_type'])
  expect(by('home')).toEqual(['page_type'])
  expect(by('"a": 1')).toEqual(['items'])
  expect(by('document LOC')).toEqual(['dl'])
  expect(by('')).toEqual(['en', 'page_type', 'items', 'dl'])
})

test('Copy All copies a 2-space JSON object keyed by display key, with JSON values embedded', () => {
  show('en=page_view&ep.n=5&ep.items=%5B%7B%22id%22%3A1%7D%5D\nen=scroll')
  fireEvent.click(screen.getByRole('button', { name: 'Copy all as JSON' }))
  expect(writeText).toHaveBeenCalledWith(
    '{\n  "en": "page_view",\n  "n": "5",\n  "items": [\n    {\n      "id": 1\n    }\n  ]\n}',
  )
})

test('clicking the Key header cycles reading order, ascending, descending and back', () => {
  show('en=page_view&ep.b=1&ep.c=2&dl=x')
  const header = screen.getByRole('columnheader', { name: /Key/ })
  const sortBy = () => fireEvent.click(within(header).getByRole('button'))
  expect(header.getAttribute('aria-sort')).toBe('none')
  sortBy()
  expect(header.getAttribute('aria-sort')).toBe('ascending')
  expect(keys()).toEqual(['b', 'c', 'dl', 'en'])
  sortBy()
  expect(header.getAttribute('aria-sort')).toBe('descending')
  expect(keys()).toEqual(['en', 'dl', 'c', 'b'])
  sortBy()
  expect(header.getAttribute('aria-sort')).toBe('none')
  expect(keys()).toEqual(['en', 'b', 'c', 'dl'])
})

test('plumbing (Common) rows are muted', () => {
  show('en=page_view&ep.a=1&dl=x')
  expect(screen.getByRole('row', { name: /dl/ }).className).toContain('text-muted-foreground')
  expect(screen.getByRole('row', { name: /^a/ }).className).not.toContain('text-muted-foreground')
})

test('the table is two fixed 40/60 columns at 35rem of container width and stacks below that', () => {
  const { container } = show('en=page_view')
  expect(
    container.querySelector('.\\@container\\/params')?.contains(screen.getByRole('table')),
  ).toBe(true)
  const [key, value] = within(screen.getByRole('row', { name: /^en/ })).getAllByRole('cell')
  for (const cell of [key, value]) expect(cell.className).toMatch(/(^| )block( |$)/)
  for (const cell of [key, value]) expect(cell.className).toContain('@[35rem]/params:table-cell')
  expect(screen.getByRole('columnheader', { name: /Key/ }).className).toContain(
    '@[35rem]/params:w-2/5',
  )
  expect(screen.getByRole('columnheader', { name: 'Value' }).className).toContain(
    '@[35rem]/params:w-3/5',
  )
  expect(screen.getByRole('table').className).toContain('table-fixed')
})

test('values clamp to 3 lines; focus shows the full value in a tooltip that Escape dismisses', async () => {
  show('en=page_view&ep.items=%7B%22a%22%3A1%7D')
  const value = within(screen.getByRole('row', { name: /items/ })).getByText('{"a":1}')
  expect(value.className).toContain('line-clamp-3')
  fireEvent.focus(value)
  expect((await screen.findByRole('tooltip')).textContent).toBe('{\n  "a": 1\n}')
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
})

test('each row has a Copy value button that shows on hover or focus', () => {
  show('en=page_view&ep.items=%7B%22a%22%3A1%7D')
  const row = screen.getByRole('row', { name: /items/ })
  const copy = within(row).getByRole('button', { name: 'Copy value' })
  expect(copy.parentElement?.className).toMatch(
    /opacity-0.*group-hover:opacity-100.*group-focus-within:opacity-100/,
  )
  expect(row.className).toContain('group')
  fireEvent.click(copy)
  expect(writeText).toHaveBeenCalledWith('{"a":1}')
})

const listButton = () => screen.getByRole('button', { name: 'List view' })

/** List view sections as `title: display keys`, top to bottom. */
const sections = () =>
  screen.getAllByRole('region').map((region) => {
    const title = region.getAttribute('aria-label')
    const terms = within(region).queryAllByRole('term')
    return `${title}: ${terms.map((t) => t.querySelector('code')?.textContent).join(' ')}`
  })

test('a toggle switches between Table (default) and List, saved in tracer:view-mode', () => {
  const first = show('en=page_view')
  const table = screen.getByRole('button', { name: 'Table view' })
  expect(table.getAttribute('aria-pressed')).toBe('true')
  expect(listButton().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(listButton())
  expect(localStorage.getItem('tracer:view-mode')).toBe('card')
  expect(screen.queryByRole('table')).toBeNull()
  first.unmount()
  show('en=page_view')
  expect(listButton().getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Table view' }))
  expect(localStorage.getItem('tracer:view-mode')).toBe('table')
  expect(screen.getByRole('table')).toBeDefined()
})

test('List view groups dense rows by the Vendor sections and puts JSON values in a scrollable muted block', () => {
  localStorage.setItem('tracer:view-mode', 'card')
  show('en=page_view&ep.items=%7B%22a%22%3A1%7D&up.plan=pro')
  expect(sections()).toEqual(['Event: en items', 'User properties: plan'])
  const block = screen.getByText('items').closest('div')?.querySelector('pre')
  expect(block?.textContent).toBe('{\n  "a": 1\n}')
  expect(block?.className).toMatch(/overflow-auto/)
  expect(block?.className).toMatch(/bg-muted/)
  expect(
    within(screen.getByText('en').closest('div') as HTMLElement).getByText('Event name'),
  ).toBeDefined()
})

test('plumbing sections start collapsed with a count; expanding is remembered per Vendor and section; a filter forces them open', () => {
  localStorage.setItem('tracer:view-mode', 'card')
  const first = show('en=page_view&ep.a=1&dl=x&dt=Home')
  const common = screen.getByRole('button', { name: /Common/ })
  expect(common.getAttribute('aria-expanded')).toBe('false')
  expect(common.textContent).toContain('2')
  expect(sections()).toEqual(['Event: en a', 'Common: '])
  fireEvent.click(common)
  expect(localStorage.getItem('tracer:expanded-sections')).toBe('["ga:common"]')
  expect(sections()).toEqual(['Event: en a', 'Common: dl dt'])
  first.unmount()
  show('en=scroll&dl=y')
  expect(screen.getByRole('button', { name: /Common/ }).getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: /Common/ }))
  expect(localStorage.getItem('tracer:expanded-sections')).toBe('[]')
  expect(sections()).toEqual(['Event: en', 'Common: '])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'd' } })
  expect(sections()).toEqual(['Common: dl'])
  expect(screen.getByRole('button', { name: /Common/ }).getAttribute('aria-expanded')).toBe('true')
})

const pin = (key: string) =>
  within(screen.getByText(key, { selector: 'code' }).closest('tr, div') as HTMLElement).getByRole(
    'button',
    { name: 'Pin parameter' },
  )

test('Pin stores the lower-cased display key in tracer:pinned-keys and toggles off again', () => {
  show('en=page_view&ep.Page_Type=home')
  const button = pin('Page_Type')
  expect(button.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('tracer:pinned-keys')).toBe('["page_type"]')
  fireEvent.click(button)
  expect(localStorage.getItem('tracer:pinned-keys')).toBe('[]')
})

test('pinned parameters are highlighted top rows in Table view, above any sort, for later requests', () => {
  const first = show('en=page_view&ep.b=1&ep.c=2')
  fireEvent.click(pin('c'))
  first.unmount()
  show('en=scroll&ep.a=0&ep.b=1&ep.C=3&dl=x')
  expect(keys()).toEqual(['C', 'en', 'a', 'b', 'dl'])
  expect(screen.getByRole('row', { name: /^C/ }).className).toContain('bg-accent')
  expect(screen.getByRole('row', { name: /^a/ }).className).not.toContain('bg-accent')
  const header = screen.getByRole('columnheader', { name: /Key/ })
  fireEvent.click(within(header).getByRole('button'))
  fireEvent.click(within(header).getByRole('button'))
  expect(keys()).toEqual(['C', 'en', 'dl', 'b', 'a'])
})

test('pinned parameters sit in a tinted Pinned section at the top of List view', () => {
  localStorage.setItem('tracer:view-mode', 'card')
  localStorage.setItem('tracer:pinned-keys', '["dl","b"]')
  show('en=scroll&ep.a=0&ep.b=1&dl=x&dt=t')
  expect(sections()).toEqual(['Pinned: b dl', 'Event: en a', 'Common: '])
  expect(screen.getByRole('region', { name: 'Pinned' }).className).toContain('bg-accent')
})

test('Pin and Copy show on hover or focus, always on touch devices, and Pin stays visible while pinned', () => {
  for (const mode of ['table', 'card']) {
    localStorage.clear()
    localStorage.setItem('tracer:view-mode', mode)
    const { unmount } = show('en=page_view&ep.a=1')
    const reveal =
      /opacity-0.*group-hover:opacity-100.*group-focus-within:opacity-100.*pointer-coarse:opacity-100/
    expect(pin('a').parentElement?.className).toMatch(reveal)
    const row = screen.getByText('a', { selector: 'code' }).closest('tr, div') as HTMLElement
    expect(
      within(row).getByRole('button', { name: 'Copy value' }).parentElement?.className,
    ).toMatch(reveal)
    fireEvent.click(pin('a'))
    expect(pin('a').parentElement?.className).not.toContain('opacity-0')
    unmount()
  }
})
