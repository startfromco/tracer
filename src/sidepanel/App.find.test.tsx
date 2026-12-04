import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { putCapturedRequest } from '../storage/db'
import { installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

// jsdom has no matchMedia; a wide panel keeps the sidebar docked beside the details.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  installFakeChrome()
  localStorage.clear()
  Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true })
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => Object.defineProperty(navigator, 'platform', { value: '', configurable: true }))

const findKey = () => fireEvent.keyDown(document, { key: 'f', ctrlKey: true })
const marks = () => [...document.querySelectorAll('mark[data-find-match]')]

test('Find searches Request Details, not the sidebar', async () => {
  await putCapturedRequest({
    id: 'a',
    tabId: 3,
    method: 'GET',
    url: 'https://a.com/g/collect?v=2&en=page_view',
    query: 'v=2&en=page_view',
    sentAt: 1000,
    matchedPattern: 'a.com',
    resourceType: 'ping',
  })
  render(<App tabId={3} />)
  await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeDefined())
  findKey()
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find in request' }), {
    target: { value: 'page_view' },
  })
  expect(marks().length).toBeGreaterThan(0)
  expect(document.querySelector('aside mark')).toBeNull()
  expect(marks().every((mark) => mark.closest('main'))).toBe(true)
})

test('Find does not open over Settings', () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  expect(findKey()).toBe(true)
  expect(screen.queryByRole('searchbox', { name: 'Find in request' })).toBeNull()
})
