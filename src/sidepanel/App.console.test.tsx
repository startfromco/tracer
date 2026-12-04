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
    entries: [entry('a', 'first'), entry('b', 'second', { level: 'warn' })],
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
