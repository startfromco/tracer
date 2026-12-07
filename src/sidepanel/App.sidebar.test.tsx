import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen } from '@testing-library/react'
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

test('on a narrow panel opening the Console closes the sidebar overlay', () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  expect(screen.getByRole('listbox')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Console' }))
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByRole('region', { name: 'Console' })).toBeDefined()
})

test('on a narrow panel the overlay takes focus when it opens', () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  expect(screen.getByRole('complementary').contains(document.activeElement)).toBe(true)
})

test('on a narrow panel Escape on the Recordings tab closes the overlay, even with a Requests search typed', () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search requests' }), {
    target: { value: 'one' },
  })
  const recordings = screen.getByRole('tab', { name: 'Recordings' })
  fireEvent.mouseDown(recordings)
  fireEvent.keyDown(recordings, { key: 'Escape' })
  expect(screen.queryByRole('complementary')).toBeNull()
})

const handle = () => screen.getByRole('separator')
const width = () => (screen.getByRole('listbox').closest('aside') as HTMLElement).style.width
const press = (key: string, shiftKey = false) => fireEvent.keyDown(handle(), { key, shiftKey })

test('the docked sidebar starts 256px wide with a vertical resize handle on its right edge', () => {
  render(<App tabId={3} />)
  expect(width()).toBe('256px')
  expect(handle().getAttribute('aria-orientation')).toBe('vertical')
  expect(handle().getAttribute('aria-valuenow')).toBe('256')
  expect(handle().tabIndex).toBe(0)
})

test('arrow keys resize by 16px, or 32px with Shift, and the width is remembered', () => {
  const { unmount } = render(<App tabId={3} />)
  press('ArrowRight')
  expect(width()).toBe('272px')
  press('ArrowRight', true)
  expect(width()).toBe('304px')
  press('ArrowLeft')
  expect(width()).toBe('288px')
  press('ArrowLeft', true)
  expect(width()).toBe('256px')
  press('ArrowLeft')
  expect(localStorage.getItem('tracer:sidebar-width')).toBe('240')
  unmount()
  render(<App tabId={3} />)
  expect(width()).toBe('240px')
})

test('Home sets 200px, End 640px, and Enter or a double-click resets to 256px', () => {
  render(<App tabId={3} />)
  press('Home')
  expect(width()).toBe('200px')
  press('ArrowLeft')
  expect(width()).toBe('200px')
  press('Enter')
  expect(width()).toBe('256px')
  press('End')
  expect(width()).toBe('640px')
  press('ArrowRight')
  expect(width()).toBe('640px')
  fireEvent.doubleClick(handle())
  expect(width()).toBe('256px')
})

test('the width leaves 272px of the viewport for the rail and details', () => {
  const innerWidth = window.innerWidth
  window.innerWidth = 700
  try {
    render(<App tabId={3} />)
    press('End')
    expect(width()).toBe('428px')
  } finally {
    window.innerWidth = innerWidth
  }
})

test('narrowing the panel re-clamps the width; widening restores it', () => {
  const innerWidth = window.innerWidth
  localStorage.setItem('tracer:sidebar-width', '500')
  window.innerWidth = 1200
  try {
    render(<App tabId={3} />)
    expect(width()).toBe('500px')
    window.innerWidth = 620
    act(() => void window.dispatchEvent(new Event('resize')))
    expect(width()).toBe('348px')
    window.innerWidth = 1200
    act(() => void window.dispatchEvent(new Event('resize')))
    expect(width()).toBe('500px')
  } finally {
    window.innerWidth = innerWidth
  }
})

test('dragging the handle resizes the sidebar', () => {
  render(<App tabId={3} />)
  fireEvent.mouseDown(handle(), { clientX: 300 })
  fireEvent.mouseMove(window, { clientX: 400 })
  expect(width()).toBe('356px')
  fireEvent.mouseUp(window)
  fireEvent.mouseMove(window, { clientX: 500 })
  expect(width()).toBe('356px')
  expect(localStorage.getItem('tracer:sidebar-width')).toBe('356')
})

test('a narrow panel has no resize handle', () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  expect(screen.queryByRole('separator')).toBeNull()
})
