import 'fake-indexeddb/auto'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { manualPaste } from '../domain/manual-paste'
import { putCapturedRequest } from '../storage/db'
import { installFakeChrome } from '../testing/fake-chrome'
import { ROW } from '../testing/rows'
import { App } from './App'

let wide = true

// jsdom has no matchMedia; this one answers the 560px breakpoint with `wide`.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)' && wide,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  wide = true
  installFakeChrome()
  localStorage.clear()
})

const base = { tabId: 3, query: '', matchedPattern: 'a.com', resourceType: 'xmlhttprequest' }
const ga4 = (id: string, en: string, sentAt: number): CapturedRequest => ({
  ...base,
  id,
  method: 'POST',
  url: `https://a.com/g/collect?v=2&en=${en}`,
  query: `v=2&en=${en}`,
  sentAt,
})
const api = (id: string, sentAt: number): CapturedRequest => ({
  ...base,
  id,
  method: 'GET',
  url: `https://a.com/${id}`,
  sentAt,
})

/** Saves the requests, renders the panel and waits for every row. */
async function open(...requests: CapturedRequest[]) {
  for (const request of requests) await putCapturedRequest(request)
  render(<App tabId={3} />)
  if (!wide) fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
  await vi.waitFor(() => expect(screen.getAllByRole('option', ROW)).toHaveLength(requests.length))
}

const rows = () =>
  screen
    .getAllByRole('option', ROW)
    .map((option) => option.querySelector('[data-title]')?.textContent)
const searchBox = () => screen.getByRole('searchbox', { name: 'Search requests' })
const type = (text: string) => fireEvent.change(searchBox(), { target: { value: text } })
const title = () => screen.getByRole('heading', { level: 1 }).textContent

test('typing an event name keeps only matching rows and shows visible of total', async () => {
  await open(ga4('a', 'page_view', 1000), ga4('b', 'add_to_cart', 2000), api('cart', 3000))
  expect(searchBox().getAttribute('placeholder')).toBe('Search 3 requests…')
  expect(screen.queryByText('1 of 3')).toBeNull()
  type('PAGE_v')
  expect(rows()).toEqual(['page_view'])
  expect(screen.getByText('1 of 3')).toBeDefined()
})

test('ArrowDown in the search field focuses the selected row, or the first row', async () => {
  await open(api('one', 1000), api('two', 2000))
  fireEvent.keyDown(searchBox(), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(screen.getAllByRole('option', ROW)[0])
  fireEvent.click(screen.getAllByRole('option', ROW)[1])
  searchBox().focus()
  fireEvent.keyDown(searchBox(), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(screen.getAllByRole('option', ROW)[1])
  type('one')
  fireEvent.keyDown(searchBox(), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(screen.getByRole('option', ROW))
})

test('filter chips appear only when the history holds more than one kind', async () => {
  await open(api('one', 1000), api('two', 2000))
  expect(screen.queryByRole('radio', { name: 'All' })).toBeNull()
})

test('the kind chips filter the list and combine with the search', async () => {
  await open(ga4('a', 'page_view', 1000), ga4('b', 'add_to_cart', 2000), api('cart', 3000))
  const chip = (name: string) => screen.getByRole('radio', { name })
  expect(chip('All').getAttribute('aria-checked')).toBe('true')
  expect(screen.queryByRole('radio', { name: 'Adobe' })).toBeNull()
  fireEvent.click(chip('GA4'))
  expect(chip('GA4').getAttribute('aria-checked')).toBe('true')
  expect(rows()).toEqual(['add_to_cart', 'page_view'])
  type('cart')
  expect(rows()).toEqual(['add_to_cart'])
  fireEvent.click(chip('API'))
  expect(rows()).toEqual(['/cart'])
  fireEvent.click(chip('All'))
  expect(rows()).toEqual(['/cart', 'add_to_cart'])
})

test('a search that matches nothing says so', async () => {
  await open(api('one', 1000))
  type('nothing')
  expect(screen.getByText('No requests match.')).toBeDefined()
})

test('j and k step through the filtered list only', async () => {
  await open(api('one', 1000), api('skip', 2000), api('done', 3000))
  type('one')
  expect(title()).toBe('/done')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/one')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/done')
})

test('in the narrow overlay Escape clears a search first, then closes the overlay', async () => {
  wide = false
  await open(api('one', 1000), api('two', 2000))
  type('one')
  fireEvent.keyDown(searchBox(), { key: 'Escape' })
  expect((searchBox() as HTMLInputElement).value).toBe('')
  expect(rows()).toHaveLength(2)
  fireEvent.keyDown(searchBox(), { key: 'Escape' })
  expect(screen.queryByRole('listbox')).toBeNull()
})

test('a search keeps the Page Visit counts of the whole visit', async () => {
  const page = { visitId: 'v', url: 'https://a.com/shop' }
  await open({ ...ga4('a', 'page_view', 1000), page }, { ...api('cart', 2000), page })
  type('cart')
  expect(rows()).toEqual(['/cart'])
  expect(screen.getByRole('option', { name: 'Page Visit /shop' }).textContent).toContain(
    '1 analytics · 1 API',
  )
})

test('j and k step on from a selected request the search hides', async () => {
  await open(api('one', 1000), api('skip', 2000), api('done', 3000))
  fireEvent.click(screen.getAllByRole('option', ROW)[1])
  type('o')
  expect(title()).toBe('/skip')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/one')
  type('skip')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/skip')
})

test("the capture lamp names this tab's newest captured request, whatever the search", async () => {
  await chrome.storage.local.set({ matchPatternConfig: { custom: ['a.com'] } })
  const paste = manualPaste('v=2&en=pasted', { id: 'p', tabId: 3, sentAt: 3000 })
  await open(api('mine', 1000), { ...api('theirs', 2000), tabId: 9 }, paste)
  type('theirs')
  fireEvent.focus(screen.getByRole('status'))
  expect((await screen.findByRole('tooltip')).textContent).toMatch(/^Capturing · last \/mine at /)
})

test('a pasted row reads Pasted, and a paste with no URL has no URL line in its tooltip', async () => {
  await open(manualPaste('{"a":1}', { id: 'p', tabId: 3, sentAt: 3000 }))
  const row = screen.getByRole('option', ROW)
  expect(within(row).queryByRole('img', { name: 'Captured' })).toBeNull()
  expect(within(row).getByText('Pasted')).toBeDefined()
  fireEvent.focus(row)
  const tooltip = await screen.findByRole('tooltip')
  expect([...tooltip.querySelectorAll('span span')].map((line) => line.textContent)).toEqual([
    'Pasted payload',
    'MANUAL',
  ])
})
