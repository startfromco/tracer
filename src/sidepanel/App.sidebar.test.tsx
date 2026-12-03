import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test } from 'vitest'
import { installFakeChrome } from '../testing/fake-chrome'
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

const pin = () => screen.getByRole('button', { name: 'Pin sidebar' })
const sidebarToggle = () => screen.getByRole('button', { name: /captured requests$/ })
const matchPatterns = () => screen.getByRole('button', { name: 'Match patterns' })

test('on a wide panel Pin keeps the sidebar docked while Match patterns opens, and is remembered', () => {
  const { unmount } = render(<App tabId={3} />)
  expect(pin().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(pin())
  expect(pin().getAttribute('aria-pressed')).toBe('true')
  expect(localStorage.getItem('tracer:sidebar-pinned')).toBe('true')
  fireEvent.click(matchPatterns())
  expect(screen.getByRole('listbox')).toBeDefined()
  unmount()
  render(<App tabId={3} />)
  expect(pin().getAttribute('aria-pressed')).toBe('true')
})

test('an unpinned docked sidebar closes when Match patterns opens', () => {
  render(<App tabId={3} />)
  fireEvent.click(matchPatterns())
  expect(screen.queryByRole('listbox')).toBeNull()
})

test('collapsing a pinned sidebar unpins it', () => {
  localStorage.setItem('tracer:sidebar-pinned', 'true')
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  expect(localStorage.getItem('tracer:sidebar-pinned')).toBe('false')
  fireEvent.click(sidebarToggle())
  expect(pin().getAttribute('aria-pressed')).toBe('false')
})

test('a narrow panel hides the Pin button', () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  expect(screen.getByRole('listbox')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Pin sidebar' })).toBeNull()
})
