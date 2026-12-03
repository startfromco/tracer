import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getCapturedRequest, putCapturedRequest } from '../storage/db'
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
  await putCapturedRequest({
    ...api,
    id: 'r1',
    method: 'POST',
    url: 'https://a.com/api',
    query: '',
  })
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

test('an in-flight request shows a spinner and is swapped in place for its saved record, keeping the selection', async () => {
  await putCapturedRequest(hit('r0', 'first'))
  render(<App tabId={3} />)
  const port = panelPort().peer
  const heading = () => screen.getByRole('heading', { level: 1 }).textContent
  const spinner = () => screen.queryByRole('img', { name: 'In flight' })
  act(() => port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r0' }))
  act(() =>
    port.postMessage({
      type: 'IN_FLIGHT_CHANGED',
      requests: [hit('r1', 'second'), hit('r2', 'third')],
    }),
  )
  await screen.findByRole('heading', { level: 1, name: 'third' })
  expect(spinner()).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Previous request' }))
  expect(heading()).toBe('second')
  expect(spinner()).not.toBeNull()

  await putCapturedRequest({ ...hit('r1', 'second'), statusCode: 204 })
  act(() => {
    port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' })
    port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r2', 'third')] })
  })
  await vi.waitFor(() => expect(spinner()).toBeNull())
  expect(heading()).toBe('second')
  fireEvent.click(screen.getByRole('button', { name: 'Previous request' }))
  expect(heading()).toBe('first')
  fireEvent.click(screen.getByRole('button', { name: 'Next request' }))
  fireEvent.click(screen.getByRole('button', { name: 'Next request' }))
  expect(heading()).toBe('third')
  expect(spinner()).not.toBeNull()
})

test('a dropped in-flight request leaves the list, and a dropped selection follows the newest', async () => {
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() =>
    port.postMessage({
      type: 'IN_FLIGHT_CHANGED',
      requests: [hit('r1', 'gone'), hit('r2', 'kept')],
    }),
  )
  await screen.findByRole('heading', { level: 1, name: 'kept' })
  fireEvent.click(screen.getByRole('button', { name: 'Previous request' }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('gone')
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r2', 'kept')] }))
  await screen.findByRole('heading', { level: 1, name: 'kept' })
  expect(
    (screen.getByRole('button', { name: 'Previous request' }) as HTMLButtonElement).disabled,
  ).toBe(true)
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [] }))
  expect(await screen.findByText("Tracer isn't capturing")).toBeDefined()
})

/** Saves an API Call to `/<name>` and announces it. */
async function announce(name: string) {
  await putCapturedRequest({
    id: name,
    tabId: 3,
    method: 'GET',
    url: `https://a.com/${name}`,
    query: '',
    sentAt: 1000,
    matchedPattern: 'a.com',
    resourceType: 'xmlhttprequest',
  })
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: name }))
}

/** Announces each request and waits until the panel follows it. */
async function capture(...names: string[]) {
  for (const name of names) {
    await announce(name)
    await screen.findByRole('heading', { level: 1, name: `/${name}` })
  }
}

const title = () => screen.getByRole('heading', { level: 1 }).textContent
const step = (name: 'Previous request' | 'Next request') =>
  fireEvent.click(screen.getByRole('button', { name }))
const stepButton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

test('the newest request is selected until the user steps back from the end', async () => {
  render(<App tabId={3} />)
  await capture('one', 'two')
  expect(stepButton('Next request').disabled).toBe(true)
  step('Previous request')
  expect(title()).toBe('/one')
  expect(stepButton('Previous request').disabled).toBe(true)
  await announce('three')
  // IndexedDB answers reads in order, so the panel has read /three once this one returns.
  await act(() => getCapturedRequest('three'))
  expect(title()).toBe('/one')
  step('Next request')
  step('Next request')
  expect(title()).toBe('/three')
  expect(stepButton('Next request').disabled).toBe(true)
  await capture('four')
  expect(title()).toBe('/four')
})

test('k selects the previous request and j the next, but not in text fields or dialogs', async () => {
  render(<App tabId={3} />)
  await capture('one', 'two')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/one')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/two')

  const input = document.body.appendChild(document.createElement('input'))
  fireEvent.keyDown(input, { key: 'k' })
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.setAttribute('role', 'dialog')
  fireEvent.keyDown(dialog.appendChild(document.createElement('button')), { key: 'k' })
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true })
  expect(title()).toBe('/two')
  input.remove()
  dialog.remove()
})
