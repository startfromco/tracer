import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { putCapturedRequest } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>

/** jsdom has no matchMedia; this one answers `prefers-color-scheme: dark` with `dark`. */
function preferDark(dark: boolean) {
  window.matchMedia = (query: string) =>
    ({ matches: dark && query === '(prefers-color-scheme: dark)' }) as MediaQueryList
}

beforeEach(() => {
  fake = installFakeChrome()
  localStorage.clear()
  document.documentElement.className = ''
  preferDark(false)
})

afterEach(() => {
  vi.useRealTimers()
})

const isDark = () => document.documentElement.classList.contains('dark')

test('the theme starts from the saved choice', () => {
  localStorage.setItem('tracer:theme', 'dark')
  render(<App tabId={3} />)
  expect(isDark()).toBe(true)
})

test('with no saved choice the theme follows prefers-color-scheme', () => {
  preferDark(true)
  render(<App tabId={3} />)
  expect(isDark()).toBe(true)
})

test('the theme toggle switches light and dark and saves the choice', () => {
  render(<App tabId={3} />)
  const toggle = screen.getByRole('button', { name: 'Dark theme' })
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(toggle)
  expect(isDark()).toBe(true)
  expect(localStorage.getItem('tracer:theme')).toBe('dark')
  fireEvent.click(toggle)
  expect(isDark()).toBe(false)
  expect(localStorage.getItem('tracer:theme')).toBe('light')
})

const panelPort = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort

test('with no active patterns the main pane says Tracer is not capturing', async () => {
  render(<App tabId={3} />)
  expect(await screen.findByText("Tracer isn't capturing")).toBeDefined()
  expect(screen.queryByRole('button', { name: /paste payload/i })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open Match patterns' }))
  expect(screen.getByRole('heading', { name: 'Match patterns' })).toBeDefined()
})

test('with active patterns and no request the main pane is waiting for a request', async () => {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect'] } })
  render(<App tabId={3} />)
  expect(await screen.findByText('Waiting for a request')).toBeDefined()
  expect(screen.queryByRole('button', { name: /paste payload/i })).toBeNull()
})

test('the empty state follows pattern changes', async () => {
  render(<App tabId={3} />)
  await screen.findByText("Tracer isn't capturing")
  await act(() => fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['b/ss'] } }))
  expect(screen.getByText('Waiting for a request')).toBeDefined()
})

test('the rail holds only Match patterns and the theme toggle', () => {
  render(<App tabId={3} />)
  const rail = screen.getByRole('navigation')
  // jsdom has no layout, so check the Tailwind classes: w-8 is 32px.
  expect(rail.classList).toContain('w-8')
  expect(rail.classList).toContain('sticky')
  const names = within(rail)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'))
  expect(names).toEqual(['Match patterns', 'Dark theme'])
})

test('Match patterns opens a secondary view and the back button returns', async () => {
  render(<App tabId={3} />)
  const railButton = screen.getByRole('button', { name: 'Match patterns' })
  expect(railButton.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(railButton)
  expect(railButton.getAttribute('aria-pressed')).toBe('true')
  const back = screen.getByRole('button', { name: 'Back' })
  fireEvent.focus(back)
  expect((await screen.findByRole('tooltip')).textContent).toBe('Back to request details')
  fireEvent.click(back)
  expect(railButton.getAttribute('aria-pressed')).toBe('false')
  expect(screen.queryByRole('heading', { name: 'Match patterns' })).toBeNull()
})

test('every icon-only button has an aria-label', () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Match patterns' }))
  for (const button of screen.getAllByRole('button')) {
    if (!button.textContent?.trim()) expect(button.getAttribute('aria-label')).toBeTruthy()
  }
})

test('toasts appear bottom-right with square corners', async () => {
  render(<App tabId={3} />)
  act(() => void toast('Saved'))
  const item = (await screen.findByText('Saved')).closest('[data-sonner-toast]') as HTMLElement
  expect(item.dataset.yPosition).toBe('bottom')
  expect(item.dataset.xPosition).toBe('right')
  expect(item.style.borderRadius).toBe('0px')
})

test('connects to the background for its tab and pings every 20 s', () => {
  vi.useFakeTimers()
  render(<App tabId={3} />)
  expect(fake.chrome.runtime.connect).toHaveBeenCalledWith({ name: 'tracer:monitor:3' })
  const port = panelPort()
  vi.advanceTimersByTime(19_999)
  expect(port.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }])
  vi.advanceTimersByTime(1)
  expect(port.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'PING' }])
  vi.advanceTimersByTime(20_000)
  expect(port.sent).toHaveLength(3)
})

test('closing the panel disconnects and stops pinging', () => {
  vi.useFakeTimers()
  const { unmount } = render(<App tabId={3} />)
  const port = panelPort()
  unmount()
  expect(port.connected).toBe(false)
  vi.advanceTimersByTime(40_000)
  expect(port.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }])
})

test('when the service worker restarts, the panel reconnects and pings on the new port', () => {
  vi.useFakeTimers()
  const { unmount } = render(<App tabId={3} />)
  const first = panelPort()
  first.peer.disconnect()
  expect(fake.chrome.runtime.connect).toHaveBeenCalledTimes(2)
  expect(fake.chrome.runtime.connect).toHaveBeenLastCalledWith({ name: 'tracer:monitor:3' })
  const second = fake.chrome.runtime.connect.mock.results[1].value as FakePort
  vi.advanceTimersByTime(20_000)
  expect(first.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }])
  expect(second.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'PING' }])
  unmount()
  expect(second.connected).toBe(false)
  expect(fake.chrome.runtime.connect).toHaveBeenCalledTimes(2)
})

test('a typed Custom pattern is saved on Enter', async () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Match patterns' }))
  const input = screen.getByLabelText('Custom pattern')
  fireEvent.change(input, { target: { value: '  g/collect ' } })
  fireEvent.submit(input)
  await vi.waitFor(() =>
    expect(fake.chrome.storage.local.set).toHaveBeenCalledWith({
      matchPatternConfig: { custom: ['g/collect'] },
    }),
  )
})

test('an announced analytics Hit shows its method, URL and decoded parameters', async () => {
  await putCapturedRequest({
    id: 'r1',
    tabId: 3,
    method: 'POST',
    url: 'https://a.com/g/collect?v=2&en=page_view',
    query: 'v=2&en=page_view',
    sentAt: 1000,
    matchedPattern: 'g/collect',
    resourceType: 'ping',
  })
  render(<App tabId={3} />)
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' }))
  expect(await screen.findByText('POST')).toBeDefined()
  expect(screen.getByText('https://a.com/g/collect?v=2&en=page_view')).toBeDefined()
  const row = screen.getByRole('row', { name: /^en/ })
  expect(within(row).getByText('page_view')).toBeDefined()
})

test('a Captured Request that is not a Hit shows its payload raw, even when empty', async () => {
  const api = { tabId: 3, sentAt: 1000, matchedPattern: 'api', resourceType: 'xmlhttprequest' }
  await putCapturedRequest({ ...api, id: 'r1', method: 'GET', url: 'https://a.com/api', query: '' })
  await putCapturedRequest({
    ...api,
    id: 'r2',
    method: 'POST',
    url: 'https://a.com/api',
    query: '',
    requestBody: '{"a":1}',
  })
  render(<App tabId={3} />)
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' }))
  expect(await screen.findByText('No payload was sent with this request.')).toBeDefined()
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'r2' }))
  expect(await screen.findByText('"a"')).toBeDefined()
})

const hit = (id: string, en: string) => ({
  id,
  tabId: 3,
  method: 'POST',
  url: `https://a.com/g/collect?v=2&en=${en}`,
  query: `v=2&en=${en}`,
  sentAt: 1000,
  matchedPattern: 'g/collect',
  resourceType: 'xmlhttprequest',
})

test('the panel asks for in-flight requests when it connects', () => {
  render(<App tabId={3} />)
  expect(panelPort().sent).toEqual([{ type: 'LIST_IN_FLIGHT' }])
})

test('an in-flight request shows a spinner and is swapped in place for its saved record', async () => {
  await putCapturedRequest(hit('r0', 'first'))
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() => port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r0' }))
  await screen.findByText(/en=first/)
  act(() =>
    port.postMessage({
      type: 'IN_FLIGHT_CHANGED',
      requests: [hit('r1', 'second'), hit('r2', 'third')],
    }),
  )
  expect(await screen.findAllByRole('status', { name: 'In flight' })).toHaveLength(2)

  await putCapturedRequest({ ...hit('r1', 'second'), statusCode: 204 })
  act(() => {
    port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' })
    port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r2', 'third')] })
  })
  await vi.waitFor(() =>
    expect(screen.getAllByRole('status', { name: 'In flight' })).toHaveLength(1),
  )
  const urls = screen.getAllByText(/^https:/).map((url) => url.textContent)
  expect(urls).toEqual([
    'https://a.com/g/collect?v=2&en=first',
    'https://a.com/g/collect?v=2&en=second',
    'https://a.com/g/collect?v=2&en=third',
  ])
  const third = screen.getByText(/en=third/).closest('li') as HTMLElement
  expect(within(third).getByRole('status', { name: 'In flight' })).toBeDefined()
})

test('a dropped in-flight request leaves the list', async () => {
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r1', 'gone')] }))
  await screen.findByText(/en=gone/)
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [] }))
  await vi.waitFor(() => expect(screen.queryByText(/en=gone/)).toBeNull())
})
