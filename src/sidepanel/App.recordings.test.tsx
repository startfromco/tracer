import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage } from '../domain/messages'
import type { Recording } from '../domain/recording'
import { putCapturedRequest, putRecording, putSnapshot } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { ROW } from '../testing/rows'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>

let wide = true
// jsdom has no matchMedia; a wide panel keeps the sidebar open.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)' && wide,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  wide = true
  fake = installFakeChrome()
  localStorage.clear()
})

afterEach(() => vi.useRealTimers())

const port = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
/** What the panel sent the background, pings and in-flight listings aside. */
const commands = () =>
  port().sent.filter((message) => (message as { type: string }).type.endsWith('_RECORDING'))
/** The panel handles it asynchronously: wait on what it changes, not on time. */
const fromBackground = (message: BackgroundMessage) => act(() => port().peer.postMessage(message))

const openRecordings = () => fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))
const record = () => screen.getByRole('button', { name: 'Record journey' })

const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/',
  name: 'shop.example.com – 30 Oct 2026, 14:05',
  startedAt: 1_000_000,
}

/** Saves `recording` as the background would, then announces it. */
async function changed(next: Recording) {
  await putRecording(next)
  await fromBackground({ type: 'RECORDING_CHANGED', id: next.id })
}

const request = (id: string, recordingId?: string): CapturedRequest => ({
  id,
  tabId: 3,
  method: 'GET',
  url: `https://a.com/g/collect?id=${id}`,
  query: `id=${id}`,
  sentAt: 2_000_000,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
  ...(recordingId ? { recordingId } : {}),
})

test('the sidebar has Requests and Recordings tabs, Requests first and selected', () => {
  render(<App tabId={3} />)
  const tabs = screen.getAllByRole('tab').filter((tab) => tab.closest('aside'))
  expect(tabs.map((tab) => tab.textContent)).toEqual(['Requests', 'Recordings'])
  expect(tabs[0].getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('listbox', { name: 'Captured Requests' })).toBeDefined()
})

test('idle, the Recordings tab offers Record journey with a red dot and says what it saves', async () => {
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(record().getAttribute('aria-disabled')).toBe('false'))
  const dot = record().querySelector<HTMLElement>('.bg-destructive')
  expect(dot?.className).not.toMatch(/rounded/)
  // DESIGN.md Record journey: full width.
  expect(record().classList).toContain('w-full')
  fireEvent.focus(record())
  expect((await screen.findByRole('tooltip')).textContent).toBe(
    'Saves every request that matches your patterns on this tab until you stop. Snapshots are off. Focus Mode is off.',
  )
  fireEvent.click(record())
  expect(commands()).toEqual([{ type: 'START_RECORDING' }])
})

test('with nothing stored, the Recordings tab says there are no Recordings yet', async () => {
  render(<App tabId={3} />)
  openRecordings()
  expect(await screen.findByText(/^No Recordings yet\./)).toBeDefined()
})

test('with Focus Mode on, the Record tooltip says it will turn off other extensions', async () => {
  await chrome.storage.local.set({ recordingSettings: { focusMode: true } })
  render(<App tabId={3} />)
  openRecordings()
  fireEvent.focus(record())
  await vi.waitFor(() =>
    expect(screen.getByRole('tooltip').textContent).toContain(
      'Focus Mode turns off your other extensions and blocks site notifications until the last Recording stops.',
    ),
  )
})

test('with Focus Mode on but its permissions removed, the Record tooltip says it will not engage', async () => {
  await chrome.storage.local.set({ recordingSettings: { focusMode: true } })
  fake.chrome.permissions.contains.mockResolvedValue(false)
  render(<App tabId={3} />)
  openRecordings()
  fireEvent.focus(record())
  await vi.waitFor(() =>
    expect(screen.getByRole('tooltip').textContent).toContain(
      "Focus Mode is on but needs permission again in Settings, so it won't engage.",
    ),
  )
  fake.chrome.permissions.contains.mockResolvedValue(true)
  act(() => void fake.chrome.permissions.onAdded.dispatch({ permissions: ['management'] }))
  await vi.waitFor(() =>
    expect(screen.getByRole('tooltip').textContent).toContain('Focus Mode turns off'),
  )
})

test('when Focus Mode engages, a toast says what it turned off', async () => {
  render(<App tabId={3} />)
  await fromBackground({
    type: 'FOCUS_MODE_ENGAGED',
    disabled: 3,
    notificationsBlocked: true,
    failed: [],
  })
  expect(
    await screen.findByText('Focus Mode turned off 3 extensions and blocked site notifications.'),
  ).toBeTruthy()
})

test('when Focus Mode could not change something, a warning toast lists it', async () => {
  render(<App tabId={3} />)
  await fromBackground({
    type: 'FOCUS_MODE_ENGAGED',
    disabled: 1,
    notificationsBlocked: false,
    failed: ['site notifications', 'Password Keeper'],
  })
  const message = await screen.findByText(
    "Focus Mode turned off 1 extension but couldn't change: site notifications, Password Keeper.",
  )
  expect(message.closest('[data-sonner-toast]')?.getAttribute('data-type')).toBe('warning')
})

test('active, the control is a destructive Stop recording with an MM:SS timer and a live request count', async () => {
  render(<App tabId={3} />)
  openRecordings()
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  vi.setSystemTime(recording.startedAt + 2000)
  await changed(recording)
  const stop = await vi.waitFor(() => screen.getByRole('button', { name: /^Stop recording/ }))
  expect(stop.classList).toContain('bg-destructive')
  const status = screen.getByRole('status', { name: 'Recording' })
  expect(status.textContent).toBe('00:02 · 0 requests')
  act(() => vi.advanceTimersByTime(63_000))
  expect(status.textContent).toBe('01:05 · 0 requests')

  await putCapturedRequest(request('a', 'rec1'))
  await putCapturedRequest(request('b', 'rec1'))
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'a' })
  // Announced twice, counted once: messages are handled in order, so b's count settles both.
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'a' })
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'b' })
  await vi.waitFor(() => expect(status.textContent).toBe('01:05 · 2 requests'))

  fireEvent.click(stop)
  expect(commands()).toEqual([{ type: 'STOP_RECORDING' }])
  await changed({ ...recording, stoppedAt: recording.startedAt + 70_000 })
  await vi.waitFor(() => record())
})

test("another tab's Recording leaves this tab idle", async () => {
  render(<App tabId={3} />)
  openRecordings()
  await changed({ ...recording, tabId: 4 })
  await waitFor(() => expect(rows()).toHaveLength(1))
  expect(record()).toBeDefined()
})

const rows = () =>
  within(screen.getByRole('list', { name: 'Recordings' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)

test('Recordings group by day under sticky headers, rows showing time, host, duration and counts', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 21, 15, 0))
  const today = new Date(2026, 10, 21, 14, 5).getTime()
  await putRecording({ ...recording, id: 'today', startedAt: today, stoppedAt: today + 38_000 })
  await putRecording({
    ...recording,
    id: 'old',
    url: 'https://b.com/x',
    startedAt: new Date(2026, 10, 18, 9, 30).getTime(),
    stoppedAt: new Date(2026, 10, 18, 9, 32, 5).getTime(),
  })
  await putCapturedRequest(request('a', 'today'))
  await putCapturedRequest(request('b', 'today'))
  const db = await openDB('tracer')
  await db.put('snapshots', { id: 's1', recordingId: 'old', url: 'https://b.com/x' })
  db.close()
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(rows()).toHaveLength(2))
  const headers = screen.getAllByRole('heading', { level: 3 })
  expect(headers.map((h) => h.textContent)).toEqual(['Today', 'Nov 18, 2026'])
  expect(headers[0].classList).toContain('sticky')
  expect(rows()).toEqual([
    '14:05shop.example.com38s · 2 requests · 0 Snapshots',
    '09:30b.com2m 5s · 0 requests · 1 Snapshot',
  ])
})

test('a Recording row counts each Snapshot as SNAPSHOT_SAVED announces it', async () => {
  render(<App tabId={3} />)
  openRecordings()
  await changed(recording)
  const snapshot = (id: string) => ({
    id,
    recordingId: 'rec1',
    url: 'https://shop.example.com/',
    at: recording.startedAt,
    width: 800,
    height: 2000,
    png: new Blob(),
  })
  await putSnapshot(snapshot('s1'))
  await fromBackground({ type: 'SNAPSHOT_SAVED', id: 's1', recordingId: 'rec1' })
  await waitFor(() => expect(rows()[0]).toContain('0 requests · 1 Snapshot'))
  // Announced twice, counted once.
  await fromBackground({ type: 'SNAPSHOT_SAVED', id: 's1', recordingId: 'rec1' })
  await putSnapshot(snapshot('s2'))
  await fromBackground({ type: 'SNAPSHOT_SAVED', id: 's2', recordingId: 'rec1' })
  await waitFor(() => expect(rows()[0]).toContain('0 requests · 2 Snapshots'))
})

test('an active Recording shows a live icon and Recording…, and the list follows RECORDING_CHANGED', async () => {
  render(<App tabId={3} />)
  openRecordings()
  await changed(recording)
  const row = await waitFor(() =>
    within(screen.getByRole('list', { name: 'Recordings' })).getByRole('listitem'),
  )
  expect(within(row).getByRole('img', { name: 'Recording' })).toBeDefined()
  expect(row.textContent).toContain('Recording… · 0 requests')
  await changed({ ...recording, stoppedAt: recording.startedAt + 5000 })
  await waitFor(() => expect(row.textContent).toContain('5s · 0 requests'))
  expect(within(row).queryByRole('img')).toBeNull()
  await changed({ ...recording, id: 'rec2', url: 'https://b.com/', startedAt: 3e6, stoppedAt: 4e6 })
  await waitFor(() => expect(rows()).toHaveLength(2))
})

test('search finds Recordings by captured content, and ArrowDown moves into the list', async () => {
  await putRecording({ ...recording, stoppedAt: 2e6 })
  await putRecording({
    ...recording,
    id: 'rec2',
    url: 'https://b.com/',
    startedAt: 3e6,
    stoppedAt: 4e6,
  })
  await putCapturedRequest({
    ...request('p', 'rec1'),
    url: 'https://a.com/g/collect?v=2&en=purchase',
    query: 'v=2&en=purchase',
  })
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(rows()).toHaveLength(2))
  const search = screen.getByRole('searchbox', { name: 'Search Recordings' })
  fireEvent.change(search, { target: { value: 'PURCHASE' } })
  expect(rows()).toHaveLength(1)
  expect(rows()[0]).toContain('shop.example.com')
  fireEvent.keyDown(search, { key: 'ArrowDown' })
  expect(document.activeElement?.closest('li')?.textContent).toContain('shop.example.com')
})

test('the Recordings tab shows a red icon while this tab records', async () => {
  render(<App tabId={3} />)
  const tab = screen.getByRole('tab', { name: 'Recordings' })
  openRecordings()
  expect(tab.querySelector('svg')).toBeNull()
  await changed({ ...recording, tabId: 4 })
  await waitFor(() => expect(rows()).toHaveLength(1))
  expect(tab.querySelector('svg')).toBeNull()
  await changed(recording)
  await waitFor(() => expect(tab.querySelector('svg')?.classList).toContain('text-destructive'))
})

test('screen readers hear that this tab records, and the tab keeps its Recordings name', async () => {
  render(<App tabId={3} />)
  const tab = screen.getByRole('tab', { name: 'Recordings' })
  expect(tab.getAttribute('aria-describedby')).toBeNull()
  await changed(recording)
  await waitFor(() => expect(tab.getAttribute('aria-describedby')).not.toBeNull())
  expect(screen.getByRole('tab', { name: 'Recordings' })).toBe(tab)
  const description = document.getElementById(tab.getAttribute('aria-describedby') ?? '')
  expect(description?.textContent).toBe('This tab is recording')
})

test("Record gives no blocked reason while the tab's URL is still being read", async () => {
  fake.chrome.tabs.get.mockReturnValue(new Promise(() => {}))
  render(<App tabId={3} />)
  openRecordings()
  expect(record().getAttribute('aria-disabled')).toBe('false')
  fireEvent.focus(record())
  expect((await screen.findByRole('tooltip')).textContent).not.toContain('no page')
})

test('a tab Chrome gives no URL for says it has no page to record', async () => {
  fake.chrome.tabs.get.mockResolvedValue({ id: 3 } as chrome.tabs.Tab)
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(record().getAttribute('aria-disabled')).toBe('true'))
  fireEvent.focus(record())
  expect((await screen.findByRole('tooltip')).textContent).toBe('This tab has no page to record')
})

test('on a page Tracer cannot record, Record is disabled with the reason, until the tab navigates', async () => {
  fake.chrome.tabs.get.mockResolvedValue({ id: 3, url: 'chrome://extensions/' } as chrome.tabs.Tab)
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(record().getAttribute('aria-disabled')).toBe('true'))
  fireEvent.focus(record())
  expect((await screen.findByRole('tooltip')).textContent).toBe("Tracer can't record chrome: pages")
  fireEvent.click(record())
  expect(commands()).toEqual([])

  act(() => {
    fake.chrome.tabs.onUpdated.dispatch(4, { url: 'https://a.com/' })
  })
  expect(record().getAttribute('aria-disabled')).toBe('true')
  act(() => {
    fake.chrome.tabs.onUpdated.dispatch(3, { url: 'https://a.com/' })
  })
  expect(record().getAttribute('aria-disabled')).toBe('false')
})

test('a failed start shows an inline error with Retry and Dismiss', async () => {
  render(<App tabId={3} />)
  openRecordings()
  await fromBackground({ type: 'RECORDING_FAILED', command: 'START_RECORDING' })
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain("Couldn't start the Recording")
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
  expect(commands()).toEqual([{ type: 'START_RECORDING' }])
  expect(screen.queryByRole('alert')).toBeNull()

  await fromBackground({ type: 'RECORDING_FAILED', command: 'STOP_RECORDING' })
  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't stop the Recording")
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(commands()).toHaveLength(1)
})

test('requests in a Recording, saved or in flight, stay out of the Requests tab', async () => {
  render(<App tabId={3} />)
  await putCapturedRequest(request('loose'))
  await putCapturedRequest(request('recorded', 'rec1'))
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'loose' })
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'recorded' })
  await fromBackground({
    type: 'IN_FLIGHT_CHANGED',
    requests: [request('pending', 'rec1'), request('open')],
  })
  const ids = () =>
    within(screen.getByRole('listbox', { name: 'Captured Requests' }))
      .queryAllByRole('option', ROW)
      .map((row) => row.getAttribute('data-id'))
      .sort()
  // The in-flight listing comes last, so once it shows, every message has been handled.
  await waitFor(() => expect(ids()).toEqual(['loose', 'open']))
})

test('in the narrow overlay Escape clears a Recordings search first, then closes the overlay', async () => {
  wide = false
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
  openRecordings()
  const search = screen.getByRole('searchbox', { name: 'Search Recordings' }) as HTMLInputElement
  fireEvent.change(search, { target: { value: 'shop' } })
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(search.value).toBe('')
  expect(screen.getByRole('searchbox', { name: 'Search Recordings' })).toBe(search)
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(screen.queryByRole('searchbox', { name: 'Search Recordings' })).toBeNull()
})
