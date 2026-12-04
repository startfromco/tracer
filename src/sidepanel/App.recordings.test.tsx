import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage } from '../domain/messages'
import type { Recording } from '../domain/recording'
import { putCapturedRequest, putRecording } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>

// jsdom has no matchMedia; a wide panel keeps the sidebar open.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  localStorage.clear()
})

afterEach(() => vi.useRealTimers())

const port = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
/** What the panel sent the background, pings and in-flight listings aside. */
const commands = () =>
  port().sent.filter((message) => (message as { type: string }).type.endsWith('_RECORDING'))
const fromBackground = (message: BackgroundMessage) =>
  act(async () => {
    port().peer.postMessage(message)
    await new Promise((resolve) => setTimeout(resolve, 20))
  })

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
  expect(screen.getByRole('listbox', { name: 'Captured requests' })).toBeDefined()
})

test('idle, the Recordings tab offers Record journey with a red dot and says what it saves', async () => {
  render(<App tabId={3} />)
  openRecordings()
  await vi.waitFor(() => expect(record().getAttribute('aria-disabled')).toBe('false'))
  const dot = record().querySelector<HTMLElement>('.bg-destructive')
  expect(dot?.style.borderRadius).toBe('50%')
  fireEvent.focus(record())
  expect((await screen.findByRole('tooltip')).textContent).toBe(
    'Saves every request that matches your patterns on this tab until you stop. Snapshots are off.',
  )
  fireEvent.click(record())
  expect(commands()).toEqual([{ type: 'START_RECORDING' }])
})

test('active, the control is a destructive Stop recording with an MM:SS timer and a live request count', async () => {
  render(<App tabId={3} />)
  openRecordings()
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  vi.setSystemTime(recording.startedAt + 2000)
  await changed(recording)
  const stop = screen.getByRole('button', { name: /^Stop recording/ })
  expect(stop.classList).toContain('bg-destructive')
  const status = screen.getByRole('status', { name: 'Recording' })
  expect(status.textContent).toBe('00:02 · 0 requests')
  act(() => vi.advanceTimersByTime(63_000))
  expect(status.textContent).toBe('01:05 · 0 requests')

  await putCapturedRequest(request('a', 'rec1'))
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'a' })
  // Announced twice, counted once.
  await fromBackground({ type: 'REQUEST_CAPTURED', id: 'a' })
  expect(status.textContent).toBe('01:05 · 1 request')

  fireEvent.click(stop)
  expect(commands()).toEqual([{ type: 'STOP_RECORDING' }])
  await changed({ ...recording, stoppedAt: recording.startedAt + 70_000 })
  expect(record()).toBeDefined()
})

test("another tab's Recording leaves this tab idle", async () => {
  render(<App tabId={3} />)
  openRecordings()
  await changed({ ...recording, tabId: 4 })
  expect(record()).toBeDefined()
})

test('the Recordings tab lists Recording names, newest first, and adds new ones', async () => {
  await putRecording({ ...recording, stoppedAt: 2_000_000 })
  render(<App tabId={3} />)
  openRecordings()
  const list = await screen.findByRole('list', { name: 'Recordings' })
  await vi.waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
  await changed({ ...recording, id: 'rec2', name: 'b.com – 31 Oct 2026, 09:00', startedAt: 3e6 })
  expect(
    within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['b.com – 31 Oct 2026, 09:00', 'shop.example.com – 30 Oct 2026, 14:05'])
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
  const alert = screen.getByRole('alert')
  expect(alert.textContent).toContain("Couldn't start the recording")
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
  expect(commands()).toEqual([{ type: 'START_RECORDING' }])
  expect(screen.queryByRole('alert')).toBeNull()

  await fromBackground({ type: 'RECORDING_FAILED', command: 'STOP_RECORDING' })
  expect(screen.getByRole('alert').textContent).toContain("Couldn't stop the recording")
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
  const rows = within(screen.getByRole('listbox', { name: 'Captured requests' })).getAllByRole(
    'option',
  )
  expect(rows.map((row) => row.getAttribute('data-id')).sort()).toEqual(['loose', 'open'])
})
