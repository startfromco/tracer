import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import type { ConsoleEntry } from '../domain/console'
import type { BackgroundMessage } from '../domain/messages'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

// jsdom has no matchMedia; a wide panel keeps the sidebar open.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  localStorage.clear()
})

const panelPort = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
const fromBackground = (message: BackgroundMessage) =>
  act(() => panelPort().peer.postMessage(message))
const consoleButton = () => screen.getByRole('button', { name: 'Console' })
const consoleView = () => screen.getByRole('region', { name: 'Console' })

const entry = (id: string, message: string, change: Partial<ConsoleEntry> = {}): ConsoleEntry => ({
  id,
  level: 'error',
  source: 'console',
  message,
  args: [message],
  pageUrl: 'https://a.com/',
  timestamp: 1000,
  lastTimestamp: 1000,
  count: 1,
  ...change,
})

test('the Console rail button, tooltip "Console", opens the Console, which lists its entries', async () => {
  render(<App tabId={3} />)
  fireEvent.focus(consoleButton())
  expect((await screen.findByRole('tooltip')).textContent).toBe('Console')
  fireEvent.click(consoleButton())
  expect(consoleButton().getAttribute('aria-pressed')).toBe('true')
  expect(panelPort().sent).toContainEqual({ type: 'LIST_CONSOLE' })
  fromBackground({
    type: 'CONSOLE_LISTED',
    entries: [entry('a', 'first'), entry('b', 'second')],
    truncated: false,
  })
  await vi.waitFor(() => expect(within(consoleView()).getByText('second')).toBeDefined())
  expect(within(consoleView()).getByText('first')).toBeDefined()
})

test('the back button returns to Request Details', () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  fireEvent.click(within(consoleView()).getByRole('button', { name: 'Back' }))
  expect(screen.queryByRole('region', { name: 'Console' })).toBeNull()
})

test('an empty Console says what will show up and when, under an icon', () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  const title = within(consoleView()).getByText('No Console Entries yet')
  expect(title.classList).toContain('font-medium')
  const state = title.parentElement as HTMLElement
  expect(state.querySelector('svg')).not.toBeNull()
  expect(state.textContent).toContain(
    'Console messages, uncaught exceptions and unhandled rejections from this tab show up here while the panel is open.',
  )
})

test('a new entry is added; a counted duplicate replaces its entry and shows its count', async () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  fromBackground({ type: 'CONSOLE_LISTED', entries: [entry('a', 'first')], truncated: false })
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: entry('b', 'loop'), truncated: false })
  fromBackground({
    type: 'CONSOLE_ENTRY_ADDED',
    entry: entry('b', 'loop', { count: 2, lastTimestamp: 2000 }),
    truncated: false,
  })
  await vi.waitFor(() => expect(within(consoleView()).getByText('×2')).toBeDefined())
  expect(within(consoleView()).getAllByText('loop')).toHaveLength(1)
  expect(within(consoleView()).getByText('first')).toBeDefined()
})

test('Clear asks the background to clear, and the emptied list replaces the old one', async () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  fromBackground({ type: 'CONSOLE_LISTED', entries: [entry('a', 'first')], truncated: false })
  await vi.waitFor(() => expect(within(consoleView()).getByText('first')).toBeDefined())
  fireEvent.click(within(consoleView()).getByRole('button', { name: 'Clear' }))
  expect(panelPort().sent).toContainEqual({ type: 'CLEAR_CONSOLE' })
  fromBackground({ type: 'CONSOLE_LISTED', entries: [], truncated: false })
  await vi.waitFor(() => expect(within(consoleView()).queryByText('first')).toBeNull())
})

test('a truncated buffer shows a notice', async () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  fromBackground({ type: 'CONSOLE_LISTED', entries: [entry('a', 'first')], truncated: false })
  await vi.waitFor(() => expect(within(consoleView()).getByText('first')).toBeDefined())
  expect(within(consoleView()).queryByRole('status')).toBeNull()
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: entry('b', 'next'), truncated: true })
  await vi.waitFor(() =>
    expect(within(consoleView()).getByRole('status').textContent).toBe(
      'Older Console Entries were dropped. The Console keeps the latest 500.',
    ),
  )
})

test('like the background, the list keeps only the latest 500 entries', async () => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  const entries = Array.from({ length: 500 }, (_, i) => entry(`e${i}`, `m${i}`))
  fromBackground({ type: 'CONSOLE_LISTED', entries, truncated: false })
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: entry('e500', 'm500'), truncated: true })
  await vi.waitFor(() => expect(within(consoleView()).getByText('m500')).toBeDefined())
  expect(within(consoleView()).queryByText('m0')).toBeNull()
  expect(within(consoleView()).getAllByRole('listitem')).toHaveLength(500)
}, 15_000) // 500 full rows take a few seconds when the whole suite runs in parallel.

const errorDot = () => consoleButton().querySelector('.bg-destructive')

test('the rail shows a red dot and "Console · N errors" while errors exist and the Console is closed', async () => {
  render(<App tabId={3} />)
  expect(panelPort().sent).toContainEqual({ type: 'LIST_CONSOLE' })
  expect(errorDot()).toBeNull()
  fromBackground({
    type: 'CONSOLE_LISTED',
    entries: [entry('a', 'one'), entry('b', 'two'), entry('c', 'note', { level: 'warn' })],
    truncated: false,
  })
  await vi.waitFor(() => expect(errorDot()).not.toBeNull())
  fireEvent.focus(consoleButton())
  expect((await screen.findByRole('tooltip')).textContent).toBe('Console · 2 errors')
  fireEvent.click(consoleButton())
  expect(errorDot()).toBeNull()
})

test('one error reads "Console · 1 error"', async () => {
  render(<App tabId={3} />)
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: entry('a', 'one'), truncated: false })
  await vi.waitFor(() => expect(errorDot()).not.toBeNull())
  fireEvent.focus(consoleButton())
  expect((await screen.findByRole('tooltip')).textContent).toBe('Console · 1 error')
})

test('the error dot is described to screen readers', async () => {
  render(<App tabId={3} />)
  expect(
    screen.getByRole('button', { name: 'Console' }).getAttribute('aria-describedby'),
  ).toBeNull()
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: entry('a', 'one'), truncated: false })
  await vi.waitFor(() => expect(errorDot()).not.toBeNull())
  expect(screen.getByRole('button', { name: 'Console' }).getAttribute('aria-describedby')).toBe(
    'console-errors',
  )
  expect(document.getElementById('console-errors')?.textContent).toBe('1 error')
})

const chip = (name: string) =>
  within(consoleView()).getByRole('button', { name: new RegExp(`^${name}`) })
const openWith = async (entries: ConsoleEntry[]) => {
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  fromBackground({ type: 'CONSOLE_LISTED', entries, truncated: false })
  await vi.waitFor(() =>
    expect(chip('Errors').textContent).toBe(
      `Errors${entries.filter(({ level }) => level === 'error').length}`,
    ),
  )
}

test('with no errors, the errors-only Console says how many entries its filters hide', async () => {
  await openWith([entry('a', 'careful', { level: 'warn' })])
  await vi.waitFor(() =>
    expect(within(consoleView()).getByRole('status').textContent).toBe(
      'Nothing matches the chosen levels or search. 1 hidden.',
    ),
  )
})

test('the Console opens on errors only; each level chip counts its level and toggles it', async () => {
  await openWith([
    entry('a', 'broken'),
    entry('b', 'careful', { level: 'warn' }),
    entry('c', 'fyi', { level: 'info' }),
    entry('d', 'plain', { level: 'log' }),
    entry('e', 'plain too', { level: 'log' }),
  ])
  expect(chip('Errors').getAttribute('aria-pressed')).toBe('true')
  expect(chip('Warnings').getAttribute('aria-pressed')).toBe('false')
  expect([chip('Warnings'), chip('Info'), chip('Log')].map((c) => c.textContent)).toEqual([
    'Warnings1',
    'Info1',
    'Log2',
  ])
  expect(within(consoleView()).getByText('broken')).toBeDefined()
  expect(within(consoleView()).queryByText('careful')).toBeNull()
  fireEvent.click(chip('Warnings'))
  expect(within(consoleView()).getByText('careful')).toBeDefined()
  fireEvent.click(chip('Errors'))
  expect(within(consoleView()).queryByText('broken')).toBeNull()
  fireEvent.click(chip('Log'))
  expect(within(consoleView()).getByText('plain too')).toBeDefined()
  expect(within(consoleView()).queryByText('fyi')).toBeNull()
})

test('search filters case-insensitively and shows "visible of total"', async () => {
  await openWith([
    entry('a', 'Cart failed'),
    entry('b', 'other', { stack: 'at CART (x.js:1:1)' }),
    entry('c', 'unrelated'),
    entry('d', 'warned cart', { level: 'warn' }),
  ])
  const search = within(consoleView()).getByRole('searchbox', { name: 'Search console' })
  fireEvent.change(search, { target: { value: 'cart' } })
  expect(within(consoleView()).queryByText('unrelated')).toBeNull()
  expect(within(consoleView()).getByText('Cart failed')).toBeDefined()
  expect(within(consoleView()).getByText('other')).toBeDefined()
  expect(within(consoleView()).getByText('2 of 4')).toBeDefined()
})

const rows = () => within(consoleView()).getAllByRole('listitem')

test('a row shows its level, an Uncaught or Rejection badge, ×N, the time and a short source', async () => {
  await openWith([
    entry('a', 'boom', {
      source: 'exception',
      count: 3,
      sourceUrl: 'https://cdn.a.com/js/app.js?v=2',
      lineNumber: 42,
    }),
    entry('b', 'no catch', { source: 'rejection' }),
    entry('c', 'logged'),
  ])
  const [uncaught, rejection, logged] = rows()
  expect(within(uncaught).getByText('error')).toBeDefined()
  expect(within(uncaught).getByText('Uncaught')).toBeDefined()
  expect(within(uncaught).getByText('×3')).toBeDefined()
  expect(uncaught.textContent).toMatch(/\d\d:\d\d:\d\d/)
  const location = within(uncaught).getByText('app.js:42')
  fireEvent.focus(location)
  expect((await screen.findByRole('tooltip')).textContent).toBe('https://cdn.a.com/js/app.js?v=2')
  expect(within(uncaught).getByText('boom').className).toContain('line-clamp-2')
  expect(within(rejection).getByText('Rejection')).toBeDefined()
  expect(within(logged).queryByText(/Uncaught|Rejection|×/)).toBeNull()
})

test('a divider marks each page change between visible entries', async () => {
  await openWith([
    entry('a', 'home', { pageUrl: 'https://a.com/' }),
    entry('b', 'same page', { pageUrl: 'https://a.com/' }),
    entry('c', 'hidden', { level: 'warn', pageUrl: 'https://a.com/hidden' }),
    entry('d', 'checkout', { pageUrl: 'https://a.com/checkout?step=2' }),
  ])
  const dividers = within(consoleView()).getAllByText(/^Navigated to/)
  expect(dividers.map((divider) => divider.textContent)).toEqual(['Navigated to /checkout'])
  expect(dividers[0].closest('li')?.textContent).toMatch(/\d\d:\d\d:\d\d$/)
})

test('a long or detailed row expands inline to its arguments, full source and stack', async () => {
  await openWith([
    entry('a', 'failed 404', {
      args: ['failed', '404'],
      sourceUrl: 'https://a.com/app.js',
      lineNumber: 3,
      columnNumber: 9,
      stack: 'Error: failed\n    at load (https://a.com/app.js:3:9)',
    }),
    entry('b', 'short'),
  ])
  const [detailed, short] = rows()
  expect(within(short).queryByRole('button', { name: 'Details' })).toBeNull()
  const toggle = within(detailed).getByRole('button', { name: 'Details' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(within(detailed).queryByText('404')).toBeNull()
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(within(detailed).getByText('404')).toBeDefined()
  expect(within(detailed).getByText('failed')).toBeDefined()
  expect(within(detailed).getByText('https://a.com/app.js:3:9')).toBeDefined()
  expect(within(detailed).getByText(/at load/).textContent).toBe(
    'Error: failed\n    at load (https://a.com/app.js:3:9)',
  )
})

test('Copy copies the entry formatted for a bug report', async () => {
  const writeText = vi.fn(async (_: string) => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  await openWith([entry('a', 'boom', { count: 2 })])
  fireEvent.click(within(rows()[0]).getByRole('button', { name: 'Copy' }))
  expect(writeText).toHaveBeenCalledWith(
    '[ERROR] 1970-01-01T00:00:01.000Z (×2)\nboom\nPage: https://a.com/',
  )
})

const BLOCKED = "Tracer can't observe this tab, so no Console Entries will show here."

test('a chrome:// tab shows a notice that it cannot be observed', async () => {
  fake.chrome.tabs.get.mockResolvedValue({ id: 3, url: 'chrome://extensions/' } as chrome.tabs.Tab)
  render(<App tabId={3} />)
  fireEvent.click(consoleButton())
  expect(await within(consoleView()).findByText(BLOCKED)).toBeDefined()
})

test('a panel with no tab id shows the notice', () => {
  render(<App tabId={0} />)
  fireEvent.click(consoleButton())
  expect(within(consoleView()).getByText(BLOCKED)).toBeDefined()
})

test('an ordinary tab shows no notice', async () => {
  await openWith([entry('a', 'boom')])
  expect(within(consoleView()).queryByText(BLOCKED)).toBeNull()
})

/** jsdom does no layout: give the list a 1000px scroll height in a 200px box, scrolled to `top`. */
const scrollList = (top: number) => {
  const list = within(consoleView()).getByRole('list')
  Object.defineProperty(list, 'scrollHeight', { value: 1000, configurable: true })
  Object.defineProperty(list, 'clientHeight', { value: 200, configurable: true })
  list.scrollTop = top
  fireEvent.scroll(list)
  return list
}
const add = (e: ConsoleEntry) =>
  fromBackground({ type: 'CONSOLE_ENTRY_ADDED', entry: e, truncated: false })
const jump = () => within(consoleView()).queryByRole('button', { name: /^Jump to latest/ })

test('within 24px of the bottom, the list follows new entries', async () => {
  await openWith([entry('a', 'first')])
  const list = scrollList(776)
  add(entry('b', 'second'))
  await vi.waitFor(() => expect(within(consoleView()).getByText('second')).toBeDefined())
  expect(list.scrollTop).toBe(1000)
  expect(jump()).toBeNull()
})

test('scrolled up, new matching entries are counted on "Jump to latest", which scrolls down', async () => {
  await openWith([entry('a', 'first')])
  const list = scrollList(775)
  add(entry('b', 'second'))
  add(entry('c', 'hidden warning', { level: 'warn' }))
  add(entry('d', 'third'))
  add(entry('b', 'second', { count: 2 }))
  await vi.waitFor(() => expect(jump()?.textContent).toBe('Jump to latest (2 new)'))
  expect(list.scrollTop).toBe(775)
  fireEvent.click(within(consoleView()).getByRole('button', { name: /^Warnings/ }))
  expect(jump()?.textContent).toBe('Jump to latest (2 new)')
  fireEvent.click(jump() as HTMLElement)
  expect(list.scrollTop).toBe(1000)
  expect(jump()).toBeNull()
})
