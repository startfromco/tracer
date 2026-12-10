import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { manualPaste } from '../domain/manual-paste'
import { getCapturedRequest, putCapturedRequest } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { ROW } from '../testing/rows'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>

let dark = false
let wide = false
const widthListeners = new Set<() => void>()

/** jsdom has no matchMedia; this one answers the colour scheme with `dark` and the 560px breakpoint with `wide`. */
function preferDark(value: boolean) {
  dark = value
}

/** Resizes the panel across the 560px breakpoint. */
function setWide(value: boolean) {
  wide = value
  act(() => {
    for (const listener of widthListeners) listener()
  })
}

window.matchMedia = (query: string) =>
  ({
    get matches() {
      if (query === '(prefers-color-scheme: dark)') return dark
      if (query === '(min-width: 560px)') return wide
      return false
    },
    addEventListener: (_: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => widthListeners.delete(listener),
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  wide = false
  widthListeners.clear()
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

test('toasts follow the dark theme', async () => {
  localStorage.setItem('tracer:theme', 'dark')
  render(<App tabId={3} />)
  act(() => void toast('hello'))
  await vi.waitFor(() =>
    expect(document.querySelector('[data-sonner-toaster]')?.getAttribute('data-sonner-theme')).toBe(
      'dark',
    ),
  )
})

const panelPort = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort

test('with no active patterns the main pane says Tracer is not capturing', async () => {
  render(<App tabId={3} />)
  expect(await screen.findByText("Tracer isn't capturing")).toBeDefined()
  expect(
    within(screen.getByRole('main')).getByRole('button', { name: 'Paste payload' }).classList,
  ).toContain('border')
  fireEvent.click(screen.getByRole('button', { name: 'Open Match Patterns' }))
  expect(screen.getByRole('heading', { name: 'Match Patterns' })).toBeDefined()
})

test('with active patterns and no request the main pane is waiting for a request', async () => {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect'] } })
  render(<App tabId={3} />)
  expect(await screen.findByText('Waiting for a request')).toBeDefined()
  expect(
    within(screen.getByRole('main')).getByRole('button', { name: 'Paste payload' }).classList,
  ).toContain('bg-primary')
})

test('the empty state follows pattern changes', async () => {
  render(<App tabId={3} />)
  await screen.findByText("Tracer isn't capturing")
  await act(() => fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['b/ss'] } }))
  expect(screen.getByText('Waiting for a request')).toBeDefined()
})

test('the rail holds the sidebar toggle, Console, Match patterns, Settings and the theme toggle', () => {
  render(<App tabId={3} />)
  const rail = screen.getByRole('navigation')
  // jsdom has no layout, so check the Tailwind classes: w-8 is 32px.
  expect(rail.classList).toContain('w-8')
  expect(rail.classList).toContain('sticky')
  const names = within(rail)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'))
  expect(names).toEqual([
    'Show Captured Requests',
    'Console',
    'Match Patterns',
    'Settings',
    'Dark theme',
  ])
})

test('Match patterns opens a secondary view and the back button returns', async () => {
  render(<App tabId={3} />)
  const railButton = screen.getByRole('button', { name: 'Match Patterns' })
  expect(railButton.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(railButton)
  expect(railButton.getAttribute('aria-pressed')).toBe('true')
  const back = screen.getByRole('button', { name: 'Back' })
  fireEvent.focus(back)
  expect((await screen.findByRole('tooltip')).textContent).toBe('Back to request details')
  fireEvent.click(back)
  expect(railButton.getAttribute('aria-pressed')).toBe('false')
  expect(screen.queryByRole('heading', { name: 'Match Patterns' })).toBeNull()
})

test('every icon-only button has an aria-label', () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Match Patterns' }))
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
  expect(port.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'LIST_CONSOLE' }])
  vi.advanceTimersByTime(1)
  expect(port.sent).toEqual([
    { type: 'LIST_IN_FLIGHT' },
    { type: 'LIST_CONSOLE' },
    { type: 'PING' },
  ])
  vi.advanceTimersByTime(20_000)
  expect(port.sent).toHaveLength(4)
})

test('closing the panel disconnects and stops pinging', () => {
  vi.useFakeTimers()
  const { unmount } = render(<App tabId={3} />)
  const port = panelPort()
  unmount()
  expect(port.connected).toBe(false)
  vi.advanceTimersByTime(40_000)
  expect(port.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'LIST_CONSOLE' }])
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
  expect(first.sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'LIST_CONSOLE' }])
  expect(second.sent).toEqual([
    { type: 'LIST_IN_FLIGHT' },
    { type: 'LIST_CONSOLE' },
    { type: 'PING' },
  ])
  unmount()
  expect(second.connected).toBe(false)
  expect(fake.chrome.runtime.connect).toHaveBeenCalledTimes(2)
})

test('a typed Custom pattern is saved on Enter', async () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Match Patterns' }))
  const input = screen.getByLabelText('Custom Pattern')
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
  const api = {
    tabId: 3,
    method: 'POST',
    url: 'https://a.com/api',
    query: '',
    matchedPattern: 'api',
    resourceType: 'xmlhttprequest',
  }
  render(<App tabId={3} />)
  await putCapturedRequest({ ...api, id: 'r1', sentAt: 1000 })
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' }))
  expect(await screen.findByText('No payload was sent with this request.')).toBeDefined()
  await putCapturedRequest({ ...api, id: 'r2', sentAt: 2000, requestBody: '{"a":1}' })
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'r2' }))
  expect(await screen.findByText('"a"')).toBeDefined()
})

const hit = (id: string, en: string, sentAt = 1000) => ({
  id,
  tabId: 3,
  method: 'POST',
  url: `https://a.com/g/collect?v=2&en=${en}`,
  query: `v=2&en=${en}`,
  sentAt,
  matchedPattern: 'g/collect',
  resourceType: 'xmlhttprequest',
})

test('the panel asks for in-flight requests and the Console when it connects', () => {
  render(<App tabId={3} />)
  expect(panelPort().sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'LIST_CONSOLE' }])
})

const title = () => screen.getByRole('heading', { level: 1 }).textContent
const step = (name: 'Previous request' | 'Next request') =>
  fireEvent.click(screen.getByRole('button', { name }))
const stepButton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const detailsSpinner = () =>
  within(screen.getByRole('article')).queryByRole('img', { name: 'In flight' })

test('an in-flight request shows a spinner and is swapped in place for its saved record, keeping the selection', async () => {
  await putCapturedRequest(hit('r0', 'first', 1000))
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() =>
    port.postMessage({
      type: 'IN_FLIGHT_CHANGED',
      requests: [hit('r1', 'second', 2000), hit('r2', 'third', 3000)],
    }),
  )
  await screen.findByRole('heading', { level: 1, name: 'third' })
  expect(detailsSpinner()).not.toBeNull()
  step('Next request')
  expect(title()).toBe('second')
  expect(detailsSpinner()).not.toBeNull()

  await putCapturedRequest({ ...hit('r1', 'second', 2000), statusCode: 204 })
  act(() => {
    port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' })
    port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r2', 'third', 3000)] })
  })
  await vi.waitFor(() => expect(detailsSpinner()).toBeNull())
  expect(title()).toBe('second')
  step('Next request')
  expect(title()).toBe('first')
  step('Previous request')
  step('Previous request')
  expect(title()).toBe('third')
  expect(detailsSpinner()).not.toBeNull()
})

test('in the sidebar an in-flight row shows a spinner and its saved record takes its place', async () => {
  setWide(true)
  await putCapturedRequest(hit('r0', 'first', 1000))
  render(<App tabId={3} />)
  const port = panelPort().peer
  await vi.waitFor(() => expect(optionTitles()).toEqual(['first']))
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r1', 'second', 2000)] }))
  const row = () => screen.getAllByRole('option', ROW)[0]
  await vi.waitFor(() =>
    expect(within(row()).getByRole('img', { name: 'In flight' })).toBeDefined(),
  )
  await putCapturedRequest(hit('r1', 'second', 2000))
  act(() => {
    port.postMessage({ type: 'REQUEST_CAPTURED', id: 'r1' })
    port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [] })
  })
  await vi.waitFor(() => expect(within(row()).queryByRole('img', { name: 'In flight' })).toBeNull())
  expect(optionTitles()).toEqual(['second', 'first'])
  expect(within(row()).getByRole('img', { name: 'Captured' })).toBeDefined()
})

test('a dropped in-flight request leaves the list, and a dropped selection follows the newest', async () => {
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() =>
    port.postMessage({
      type: 'IN_FLIGHT_CHANGED',
      requests: [hit('r1', 'gone', 1000), hit('r2', 'kept', 2000)],
    }),
  )
  await screen.findByRole('heading', { level: 1, name: 'kept' })
  step('Next request')
  expect(title()).toBe('gone')
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [hit('r2', 'kept', 2000)] }))
  await screen.findByRole('heading', { level: 1, name: 'kept' })
  expect(stepButton('Previous request').disabled).toBe(true)
  act(() => port.postMessage({ type: 'IN_FLIGHT_CHANGED', requests: [] }))
  expect(await screen.findByText("Tracer isn't capturing")).toBeDefined()
})

test('an upserted in-flight request shows a row, and upserting the same id replaces it', async () => {
  setWide(true)
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() => port.postMessage({ type: 'IN_FLIGHT_UPSERTED', request: hit('r1', 'first', 1000) }))
  await vi.waitFor(() => expect(optionTitles()).toEqual(['first']))
  act(() => port.postMessage({ type: 'IN_FLIGHT_UPSERTED', request: hit('r1', 'renamed', 1000) }))
  await vi.waitFor(() => expect(optionTitles()).toEqual(['renamed']))
})

test('a removed in-flight request leaves the list', async () => {
  setWide(true)
  render(<App tabId={3} />)
  const port = panelPort().peer
  act(() => {
    port.postMessage({ type: 'IN_FLIGHT_UPSERTED', request: hit('r1', 'gone', 1000) })
    port.postMessage({ type: 'IN_FLIGHT_UPSERTED', request: hit('r2', 'kept', 2000) })
  })
  await vi.waitFor(() => expect(optionTitles()).toEqual(['kept', 'gone']))
  act(() => port.postMessage({ type: 'IN_FLIGHT_REMOVED', id: 'r1' }))
  await vi.waitFor(() => expect(optionTitles()).toEqual(['kept']))
})

let clock = 1_000_000

/** Saves an API Call to `/<name>`, sent after every earlier one, and announces it. */
async function announce(name: string, tabId = 3) {
  await putCapturedRequest({
    id: name,
    tabId,
    method: 'GET',
    url: `https://a.com/${name}`,
    query: '',
    sentAt: ++clock,
    matchedPattern: 'a.com',
    resourceType: 'xmlhttprequest',
  })
  act(() => panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: name }))
  // IndexedDB answers reads in order, so the panel has read it once this one returns.
  await act(() => getCapturedRequest(name))
}

/** Announces each request and waits until the panel follows it. */
async function capture(...names: string[]) {
  for (const name of names) {
    await announce(name)
    await screen.findByRole('heading', { level: 1, name: `/${name}` })
  }
}

test('the newest request is selected until the user steps to an older one', async () => {
  render(<App tabId={3} />)
  await capture('one', 'two')
  expect(stepButton('Previous request').disabled).toBe(true)
  step('Next request')
  expect(title()).toBe('/one')
  expect(stepButton('Next request').disabled).toBe(true)
  await announce('three')
  expect(title()).toBe('/one')
  step('Previous request')
  step('Previous request')
  expect(title()).toBe('/three')
  expect(stepButton('Previous request').disabled).toBe(true)
  await capture('four')
  expect(title()).toBe('/four')
})

test('a request from another tab joins the list but never takes the selection', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('mine')
  await announce('theirs', 9)
  expect(optionTitles()).toEqual(['/theirs', '/mine'])
  expect(title()).toBe('/mine')
  await capture('next')
  expect(title()).toBe('/next')
})

test("selecting this tab's newest request keeps following, though another tab has a newer one", async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('old', 'mine')
  await announce('theirs', 9)
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/old')
  fireEvent.click(screen.getAllByRole('option', ROW)[1])
  expect(title()).toBe('/mine')
  await capture('next')
})

test('j selects the next request in list order and k the previous, but not in text fields or dialogs', async () => {
  render(<App tabId={3} />)
  await capture('one', 'two')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/one')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/two')

  const input = document.body.appendChild(document.createElement('input'))
  fireEvent.keyDown(input, { key: 'j' })
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.setAttribute('role', 'dialog')
  fireEvent.keyDown(dialog.appendChild(document.createElement('button')), { key: 'j' })
  fireEvent.keyDown(document.body, { key: 'j', metaKey: true })
  expect(title()).toBe('/two')
  input.remove()
  dialog.remove()
})

const optionTitles = () =>
  screen
    .getAllByRole('option', ROW)
    .map((option) => option.querySelector('[data-title]')?.textContent)

test('the sidebar lists every saved request outside a Recording, from every tab, newest first', async () => {
  setWide(true)
  await putCapturedRequest({ ...hit('a', 'older'), tabId: 9, sentAt: 1000 })
  await putCapturedRequest({ ...hit('b', 'newer'), sentAt: 2000 })
  await putCapturedRequest({ ...hit('c', 'recorded'), sentAt: 3000, recordingId: 'rec' })
  render(<App tabId={3} />)
  expect(await screen.findByRole('listbox', { name: 'Captured Requests' })).toBeDefined()
  await vi.waitFor(() => expect(optionTitles()).toEqual(['newer', 'older']))
})

test('each row shows its title, a captured icon, the time with seconds and its kind; the selected row is filled', async () => {
  setWide(true)
  await putCapturedRequest(hit('g', 'page_view', 1000))
  await putCapturedRequest({
    ...hit('a', 'x', 2000),
    url: 'https://m.com/b/ss/rsid1/1/JS-2.22.0?pageName=home',
    query: 'pageName=home',
  })
  render(<App tabId={3} />)
  await capture('api')
  const [api, adobe, ga4] = screen.getAllByRole('option', ROW)
  expect(within(ga4).getByText('page_view')).toBeDefined()
  expect(within(ga4).getByText('GA4')).toBeDefined()
  expect(within(adobe).getByText('Adobe')).toBeDefined()
  expect(within(api).getByText('API')).toBeDefined()
  expect(within(ga4).getByRole('img', { name: 'Captured' })).toBeDefined()
  expect(ga4.textContent).toMatch(/\d{1,2}:\d{2}:\d{2}/)
  expect(api.getAttribute('aria-selected')).toBe('true')
  expect(api.classList).toContain('bg-secondary')
  fireEvent.click(ga4)
  expect(title()).toBe('page_view')
  expect(ga4.getAttribute('aria-selected')).toBe('true')
  expect(api.classList).not.toContain('bg-secondary')
})

const sidebarToggle = () => screen.getByRole('button', { name: /Captured Requests$/ })

test('an empty request list says so', async () => {
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
  expect(await screen.findByText('No requests yet.')).toBeDefined()
})

test('a history that cannot be read shows an alert', async () => {
  globalThis.indexedDB = {
    open: () => {
      throw new Error('quota')
    },
  } as unknown as IDBFactory
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<App tabId={3} />)
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    expect.stringContaining("couldn't read the saved history"),
  )
  vi.restoreAllMocks()
})

test('a failed connection to the background shows an alert', async () => {
  fake.chrome.runtime.connect.mockImplementationOnce(() => {
    throw new Error('Extension context invalidated')
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<App tabId={3} />)
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    expect.stringContaining('lost its connection'),
  )
  vi.restoreAllMocks()
})

test('the rail toggle at the top hides and shows the sidebar', async () => {
  setWide(true)
  render(<App tabId={3} />)
  const rail = screen.getByRole('navigation')
  expect(within(rail).getAllByRole('button')[0]).toBe(sidebarToggle())
  expect(sidebarToggle().getAttribute('aria-label')).toBe('Hide Captured Requests')
  fireEvent.focus(sidebarToggle())
  expect((await screen.findByRole('tooltip')).textContent).toBe('Hide Captured Requests')
  fireEvent.click(sidebarToggle())
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(sidebarToggle().getAttribute('aria-label')).toBe('Show Captured Requests')
  fireEvent.click(sidebarToggle())
  expect(screen.getByRole('listbox')).toBeDefined()
})

const sidebar = () => screen.getByRole('listbox').closest('aside') as HTMLElement

test('at 560px and wider the sidebar docks at 256px and the details hide Previous and Next', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two')
  expect(sidebar().style.width).toBe('256px')
  expect(sidebar().classList).not.toContain('fixed')
  expect(screen.queryByRole('button', { name: 'Previous request' })).toBeNull()
  fireEvent.click(sidebarToggle())
  expect(stepButton('Next request')).toBeDefined()
})

test('below 560px the sidebar overlays the details right of the rail and closes on selection', async () => {
  render(<App tabId={3} />)
  await capture('one', 'two')
  expect(screen.queryByRole('listbox')).toBeNull()
  fireEvent.click(sidebarToggle())
  expect(sidebar().classList).toContain('fixed')
  expect(sidebar().classList).toContain('left-8')
  expect(stepButton('Next request')).toBeDefined()
  fireEvent.click(screen.getAllByRole('option', ROW)[1])
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(title()).toBe('/one')
})

test('below 560px opening Match patterns closes the overlay', async () => {
  render(<App tabId={3} />)
  fireEvent.click(sidebarToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Match Patterns' }))
  expect(screen.queryByRole('listbox')).toBeNull()
})

test('picking a row closes the narrow overlay and returns focus to the rail toggle', async () => {
  render(<App tabId={3} />)
  await capture('one')
  fireEvent.click(sidebarToggle())
  fireEvent.click(screen.getByRole('option', ROW))
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(document.activeElement).toBe(sidebarToggle())
})

test('Escape closes the narrow overlay and returns focus to the rail toggle', async () => {
  render(<App tabId={3} />)
  await capture('one')
  fireEvent.click(sidebarToggle())
  fireEvent.keyDown(screen.getByRole('option', ROW), { key: 'Escape' })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(document.activeElement).toBe(sidebarToggle())
})

test('ArrowDown and ArrowUp on a focused row select the next or previous request and move focus', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two', 'three')
  const [three, two] = screen.getAllByRole('option', ROW)
  three.focus()
  fireEvent.keyDown(three, { key: 'ArrowDown' })
  expect(title()).toBe('/two')
  expect(document.activeElement).toBe(two)
  fireEvent.keyDown(two, { key: 'ArrowUp' })
  expect(title()).toBe('/three')
  expect(document.activeElement).toBe(three)
})

const pinButton = (option: HTMLElement) =>
  within(option).getByRole('button', { name: /^(Pin|Unpin)$/ })
const option = (name: string) => screen.getByRole('option', { name: new RegExp(`^${name}`) })

test('pinning a row moves it to a Pinned section on top and saves its id', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two', 'three')
  fireEvent.click(pinButton(option('/one')))
  expect(optionTitles()).toEqual(['/one', '/three', '/two'])
  expect(
    within(screen.getByRole('group', { name: 'Pinned' })).getAllByRole('option', ROW),
  ).toHaveLength(1)
  expect(JSON.parse(localStorage.getItem('tracer:pinned-entries') ?? '')).toEqual(['one'])
  // Pinning does not change the selection, and j walks the list in its shown order.
  expect(title()).toBe('/three')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/one')
  fireEvent.click(within(option('/one')).getByRole('button', { name: 'Unpin' }))
  expect(optionTitles()).toEqual(['/three', '/two', '/one'])
  expect(screen.queryByRole('group', { name: 'Pinned' })).toBeNull()
  expect(localStorage.getItem('tracer:pinned-entries')).toBe('[]')
})

test('Pin is out of the Tab order; P on a focused row pins it', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two', 'three')
  expect(pinButton(option('/one')).tabIndex).toBe(-1)
  const row = option('/one')
  row.focus()
  fireEvent.keyDown(row, { key: 'p' })
  expect(optionTitles()).toEqual(['/one', '/three', '/two'])
  expect(JSON.parse(localStorage.getItem('tracer:pinned-entries') ?? '')).toEqual(['one'])
})

test('saved pins come back when the panel opens', async () => {
  setWide(true)
  localStorage.setItem('tracer:pinned-entries', '["one"]')
  render(<App tabId={3} />)
  await capture('one', 'two')
  expect(optionTitles()).toEqual(['/one', '/two'])
  expect(within(option('/one')).getByRole('button', { name: 'Unpin' })).toBeDefined()
})

const clearButton = () => screen.getByRole('button', { name: 'Clear history' }) as HTMLButtonElement

test('Clear history is disabled while the history is empty', async () => {
  setWide(true)
  render(<App tabId={3} />)
  expect(clearButton().disabled).toBe(true)
  await capture('one')
  expect(clearButton().disabled).toBe(false)
})

test('Clear history asks first; Cancel leaves everything as it was', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two')
  fireEvent.click(clearButton())
  expect(screen.getByText("Remove 2 requests from history? This can't be undone.")).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByText(/This can't be undone/)).toBeNull()
  expect(panelPort().sent).not.toContainEqual({ type: 'DELETE_CAPTURED_REQUESTS' })
})

test('confirming asks the background to delete, and REQUESTS_DELETED removes those requests and their pins', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one')
  fireEvent.click(pinButton(option('/one')))
  fireEvent.click(clearButton())
  expect(screen.getByText("Remove 1 request from history? This can't be undone.")).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(panelPort().sent).toContainEqual({ type: 'DELETE_CAPTURED_REQUESTS' })
  expect(screen.queryByText(/This can't be undone/)).toBeNull()
  act(() => panelPort().peer.postMessage({ type: 'REQUESTS_DELETED', ids: ['one'] }))
  await vi.waitFor(() => expect(screen.queryAllByRole('option', ROW)).toHaveLength(0))
  expect(screen.getByText("Tracer isn't capturing")).toBeDefined()
  expect(localStorage.getItem('tracer:pinned-entries')).toBe('[]')
})

test('clearing the history clears every request pin, kept requests included', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two')
  fireEvent.click(pinButton(option('/one')))
  fireEvent.click(pinButton(option('/two')))
  act(() => panelPort().peer.postMessage({ type: 'REQUESTS_DELETED', ids: ['two'] }))
  await vi.waitFor(() => expect(optionTitles()).toEqual(['/one']))
  expect(localStorage.getItem('tracer:pinned-entries')).toBe('[]')
})

test('another panel clearing the history removes the deleted requests here too', async () => {
  setWide(true)
  render(<App tabId={3} />)
  await capture('one', 'two')
  act(() => panelPort().peer.postMessage({ type: 'REQUESTS_DELETED', ids: ['two'] }))
  await vi.waitFor(() => expect(optionTitles()).toEqual(['/one']))
  expect(title()).toBe('/one')
})

test('a failed delete shows a toast and leaves the list unchanged', async () => {
  setWide(true)
  const error = vi.spyOn(toast, 'error')
  render(<App tabId={3} />)
  await capture('one')
  fireEvent.click(clearButton())
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  act(() => panelPort().peer.postMessage({ type: 'DELETE_FAILED' }))
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith("Couldn't clear the history"))
  expect(optionTitles()).toEqual(['/one'])
})

describe('Manual Paste', () => {
  const openDialog = () => {
    fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Paste payload' }))
    return screen.getByRole('dialog', { name: 'Paste payload' })
  }
  const type = (text: string) =>
    fireEvent.change(screen.getByLabelText('Payload'), { target: { value: text } })
  const decode = () => screen.getByRole('button', { name: 'Decode' }) as HTMLButtonElement
  /** Plays the background: saves the paste, announces it, then replies. */
  async function backgroundSaves(text: string) {
    const request = manualPaste(text, { id: 'p1', tabId: 3, sentAt: 5000 })
    await putCapturedRequest(request)
    act(() => {
      panelPort().peer.postMessage({ type: 'REQUEST_CAPTURED', id: 'p1' })
      panelPort().peer.postMessage({ type: 'MANUAL_PASTE_SAVED', id: 'p1' })
    })
  }

  test('the sidebar toolbar has a Paste payload button that opens the dialog', () => {
    render(<App tabId={3} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
    fireEvent.click(
      within(screen.getByRole('complementary')).getByRole('button', { name: 'Paste payload' }),
    )
    expect(screen.getByRole('dialog', { name: 'Paste payload' })).toBeDefined()
  })

  test('a live preview says how the paste will be read', () => {
    render(<App tabId={3} />)
    openDialog()
    type('https://a.test/g/collect?v=2&tid=G-1\nen=page_view\nen=scroll')
    expect(screen.getByRole('status').textContent).toBe('GA4 · 2 Hits')
    type('{"a": 1}')
    expect(screen.getByRole('status').textContent).toBe('JSON body, so it will be shown raw.')
  })

  test('empty input cannot be submitted', () => {
    render(<App tabId={3} />)
    openDialog()
    expect(decode().disabled).toBe(true)
    type('  \n ')
    expect(decode().disabled).toBe(true)
    fireEvent.keyDown(screen.getByLabelText('Payload'), { key: 'Enter', ctrlKey: true })
    expect(panelPort().sent).toEqual([{ type: 'LIST_IN_FLIGHT' }, { type: 'LIST_CONSOLE' }])
  })

  test('Decode sends SAVE_MANUAL_PASTE, then selects the new request and closes the dialog', async () => {
    render(<App tabId={3} />)
    openDialog()
    type('en=page_view&dl=x&cid=1')
    fireEvent.click(decode())
    expect(panelPort().sent.at(-1)).toEqual({
      type: 'SAVE_MANUAL_PASTE',
      text: 'en=page_view&dl=x&cid=1',
    })
    await backgroundSaves('en=page_view&dl=x&cid=1')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(title()).toBe('page_view')
    expect(screen.getByText(/· Pasted$/)).toBeDefined()
    // Reopening starts empty.
    fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
    fireEvent.click(
      within(screen.getByRole('complementary')).getByRole('button', { name: 'Paste payload' }),
    )
    expect((screen.getByLabelText('Payload') as HTMLTextAreaElement).value).toBe('')
  })

  test.each([
    ['Cmd', { metaKey: true }],
    ['Ctrl', { ctrlKey: true }],
  ])('%s+Enter submits', (_, keys) => {
    render(<App tabId={3} />)
    openDialog()
    type('en=x')
    fireEvent.keyDown(screen.getByLabelText('Payload'), { key: 'Enter', ...keys })
    expect(panelPort().sent.at(-1)).toEqual({ type: 'SAVE_MANUAL_PASTE', text: 'en=x' })
  })

  test('a failed save keeps the dialog open with the text, an inline error and Retry', async () => {
    render(<App tabId={3} />)
    openDialog()
    type('en=x')
    fireEvent.click(decode())
    act(() => panelPort().peer.postMessage({ type: 'MANUAL_PASTE_FAILED' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't save/i)
    expect((screen.getByLabelText('Payload') as HTMLTextAreaElement).value).toBe('en=x')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(
      panelPort().sent.filter((m) => (m as { type: string }).type === 'SAVE_MANUAL_PASTE'),
    ).toHaveLength(2)
    await backgroundSaves('en=x')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  test('a save cut off by a service worker restart fails, so it can be retried', async () => {
    render(<App tabId={3} />)
    openDialog()
    type('en=x')
    fireEvent.click(decode())
    act(() => panelPort().peer.disconnect())
    expect(await screen.findByRole('alert')).toBeDefined()
  })

  test('below 560px a save from the sidebar closes the overlay', async () => {
    render(<App tabId={3} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
    fireEvent.click(
      within(screen.getByRole('complementary')).getByRole('button', { name: 'Paste payload' }),
    )
    type('en=page_view&dl=x&cid=1')
    fireEvent.click(decode())
    await backgroundSaves('en=page_view&dl=x&cid=1')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('complementary')).toBeNull()
  })
})

const onPage = (visitId: string, url: string) => ({ page: { visitId, url } })
const DAY = 24 * 60 * 60 * 1000

test('the history groups requests by day, then by Page Visit with its path, start time, hostname and counts', async () => {
  setWide(true)
  // Midday, so "a minute ago" and "a day ago" never cross midnight.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 25, 12))
  const now = Date.now()
  const home = onPage('v1', 'https://shop.com/?utm=1')
  await putCapturedRequest({ ...hit('a', 'page_view', now - 60_000), ...home })
  await putCapturedRequest({
    ...hit('b', 'x', now - 50_000),
    url: 'https://api.shop.com/cart',
    query: '',
    ...home,
  })
  await putCapturedRequest({ ...hit('c', 'scroll', now - 40_000), ...home })
  await putCapturedRequest({ ...hit('d', 'old', now - DAY) })
  await putCapturedRequest({ ...hit('e', 'older', new Date(2026, 10, 19, 10).getTime()) })
  render(<App tabId={3} />)
  await vi.waitFor(() => expect(screen.getAllByRole('option', ROW)).toHaveLength(5))
  const list = screen.getByRole('listbox')
  const text = list.textContent ?? ''
  expect(text.indexOf('Today')).toBeLessThan(text.indexOf('Yesterday'))
  expect(text.indexOf('Yesterday')).toBeLessThan(text.indexOf('Nov 19, 2026'))
  const visit = screen.getByRole('button', { name: '/ requests' })
  expect(visit.getAttribute('aria-expanded')).toBe('true')
  const page = screen.getByRole('option', { name: 'Page Visit /' })
  expect(within(page).getByText('/').classList).toContain('font-mono')
  const started = new Date(now - 60_000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  expect(page.textContent).toContain(`${started} · shop.com · 2 analytics · 1 API`)
  const section = screen.getByRole('group', { name: '/' })
  expect(within(section).getAllByRole('option', ROW)).toHaveLength(3)
  fireEvent.click(visit)
  expect(visit.getAttribute('aria-expanded')).toBe('false')
  expect(screen.getAllByRole('option', ROW)).toHaveLength(2)
  // Requests without a Page Visit still sit under their day.
  expect(optionTitles()).toEqual(['old', 'older'])
})

test('selecting a Page Visit shows its Route and decoded query parameters, and keeps its requests open', async () => {
  setWide(true)
  const home = onPage('v1', 'https://shop.com/?utm_source=mail%20list&gclid=abc')
  await putCapturedRequest({ ...hit('a', 'page_view', 1000), ...home })
  render(<App tabId={3} />)
  const page = await screen.findByRole('option', { name: 'Page Visit /' })
  fireEvent.click(page)
  expect(page.getAttribute('aria-selected')).toBe('true')
  expect(title()).toBe('/')
  const main = screen.getByRole('main')
  expect(main.textContent).toContain('https://shop.com/?utm_source=mail%20list&gclid=abc')
  expect(main.textContent).toContain('shop.com · 2 parameters')
  expect(within(main).getByText('utm_source').nextElementSibling?.textContent).toBe('mail list')
  expect(within(main).getByText('gclid').nextElementSibling?.textContent).toBe('abc')
  expect(within(main).getByRole('button', { name: 'Copy Route' })).toBeDefined()
  expect(within(screen.getByRole('group', { name: '/' })).getAllByRole('option', ROW)).toHaveLength(
    1,
  )
  // Picking a request replaces the page view.
  fireEvent.click(screen.getByRole('option', { name: /page_view/ }))
  expect(title()).toBe('page_view')
})

test('a Page Visit whose Route has no query says so', async () => {
  setWide(true)
  await putCapturedRequest({
    ...hit('a', 'page_view', 1000),
    ...onPage('v1', 'https://shop.com/cart'),
  })
  render(<App tabId={3} />)
  fireEvent.click(await screen.findByRole('option', { name: 'Page Visit /cart' }))
  expect(screen.getByRole('main').textContent).toContain('This Route has no query parameters.')
})

test('the chevron collapses a Page Visit without selecting it, and a collapsed Page Visit stays selectable', async () => {
  setWide(true)
  await putCapturedRequest({
    ...hit('a', 'page_view', 1000),
    ...onPage('v1', 'https://shop.com/?q=1'),
  })
  render(<App tabId={3} />)
  const page = await screen.findByRole('option', { name: 'Page Visit /' })
  fireEvent.click(screen.getByRole('button', { name: '/ requests', expanded: true }))
  expect(page.getAttribute('aria-selected')).toBe('false')
  expect(screen.queryByRole('option', { name: /page_view/ })).toBeNull()
  fireEvent.click(screen.getByRole('option', { name: 'Page Visit /' }))
  expect(title()).toBe('/')
})

test('the arrow keys reach a Page Visit row, and Left and Right collapse and expand it', async () => {
  setWide(true)
  const home = onPage('v1', 'https://shop.com/?q=1')
  await putCapturedRequest({ ...hit('a', 'a', 1000), ...home })
  await putCapturedRequest({ ...hit('b', 'b', 2000), ...home })
  render(<App tabId={3} />)
  await vi.waitFor(() => expect(optionTitles()).toEqual(['b', 'a']))
  fireEvent.keyDown(screen.getAllByRole('option', ROW)[0], { key: 'ArrowUp' })
  const page = screen.getByRole('option', { name: 'Page Visit /' })
  expect(document.activeElement).toBe(page)
  expect(title()).toBe('/')
  fireEvent.keyDown(page, { key: 'ArrowLeft' })
  expect(screen.getByRole('button', { name: '/ requests' }).getAttribute('aria-expanded')).toBe(
    'false',
  )
  expect(screen.queryAllByRole('option', ROW)).toHaveLength(0)
  fireEvent.keyDown(page, { key: 'ArrowRight' })
  expect(optionTitles()).toEqual(['b', 'a'])
})

test('keyboard stepping follows the grouped order and skips collapsed sections', async () => {
  setWide(true)
  const pageA = onPage('va', 'https://a.com/a')
  await putCapturedRequest({ ...hit('c', 'c0', 500), tabId: 9, ...onPage('vc', 'https://a.com/c') })
  await putCapturedRequest({ ...hit('a1', 'a1', 1000), ...pageA })
  await putCapturedRequest({
    ...hit('b', 'b2', 2000),
    tabId: 9,
    ...onPage('vb', 'https://a.com/b'),
  })
  await putCapturedRequest({ ...hit('a3', 'a3', 3000), ...pageA })
  render(<App tabId={3} />)
  await vi.waitFor(() => expect(optionTitles()).toEqual(['a3', 'a1', 'b2', 'c0']))
  expect(title()).toBe('a3')
  const [a3, a1] = screen.getAllByRole('option', ROW)
  fireEvent.keyDown(a3, { key: 'ArrowDown' })
  expect(title()).toBe('a1')
  expect(document.activeElement).toBe(a1)
  fireEvent.click(screen.getByRole('button', { name: '/b requests' }))
  // A collapsed Page Visit's own row is still stepped onto; its requests are skipped.
  fireEvent.keyDown(a1, { key: 'ArrowDown' })
  expect(title()).toBe('/b')
  expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Page Visit /b' }))
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/c')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('c0')
  fireEvent.keyDown(document.body, { key: 'k' })
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/b')
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('a1')
})

test('a row opens a tooltip with the full title, method and URL after a 400 ms hover', async () => {
  setWide(true)
  await putCapturedRequest(hit('g', 'page_view', 1000))
  render(<App tabId={3} />)
  const row = await screen.findByRole('option', ROW)
  vi.useFakeTimers()
  fireEvent.pointerMove(row, { pointerType: 'mouse' })
  act(() => vi.advanceTimersByTime(399))
  expect(screen.queryByRole('tooltip')).toBeNull()
  act(() => vi.advanceTimersByTime(1))
  const tooltip = screen.getByRole('tooltip')
  expect(tooltip.textContent).toContain('page_view')
  expect(tooltip.textContent).toContain('POST')
  expect(tooltip.textContent).toContain('https://a.com/g/collect?v=2&en=page_view')
  fireEvent.pointerLeave(row, { pointerType: 'mouse' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})

test('focusing a row opens its tooltip at once; Escape or scrolling dismisses it', async () => {
  setWide(true)
  await putCapturedRequest(hit('g', 'page_view', 1000))
  render(<App tabId={3} />)
  const row = await screen.findByRole('option', ROW)
  fireEvent.focus(row)
  expect(screen.getByRole('tooltip').textContent).toContain('page_view')
  fireEvent.keyDown(row, { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.blur(row)
  fireEvent.focus(row)
  expect(screen.getByRole('tooltip')).toBeDefined()
  fireEvent.scroll(sidebar())
  expect(screen.queryByRole('tooltip')).toBeNull()
})
