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
      'Older entries were dropped. The Console keeps the latest 500.',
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
})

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
