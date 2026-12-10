import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage } from '../domain/messages'
import type { Recording } from '../domain/recording'
import type { Snapshot } from '../domain/snapshot'
import { putCapturedRequest, putRecording, putSnapshot } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { ROW } from '../testing/rows'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>
let wide = true

// jsdom has no matchMedia; `wide` answers the 560px breakpoint.
window.matchMedia = (query: string) =>
  ({
    get matches() {
      return query === '(min-width: 560px)' && wide
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  localStorage.clear()
  wide = true
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:png${++n}`)
  URL.revokeObjectURL = vi.fn()
})

const port = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
/** The panel handles it asynchronously: wait on what it changes, not on time. */
const fromBackground = (message: BackgroundMessage) => act(() => port().peer.postMessage(message))

const START = new Date(2026, 10, 21, 14, 5, 0).getTime()
const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/',
  name: 'shop.example.com – 21 Nov 2026, 14:05',
  startedAt: START,
  stoppedAt: START + 125_000,
}

const request = (path: string, offset: number, visit: string): CapturedRequest => ({
  id: path,
  tabId: 3,
  method: 'GET',
  url: `https://shop.example.com${path}`,
  query: '',
  sentAt: START + offset,
  matchedPattern: 'shop.example.com',
  resourceType: 'xmlhttprequest',
  recordingId: 'rec1',
  page: { visitId: visit, url: `https://shop.example.com/${visit}` },
})

const snapshot = (id: string, offset: number, visit: string): Snapshot => ({
  id,
  recordingId: 'rec1',
  url: `https://shop.example.com/${visit}?q=1`,
  at: START + offset,
  page: { visitId: visit, url: `https://shop.example.com/${visit}` },
  width: 800,
  height: 2000,
  png: new Blob(),
})

const openTimeline = async () => {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))
  fireEvent.click(await screen.findByRole('button', { name: /shop\.example\.com/ }))
}
const timelineList = () => screen.getByRole('listbox', { name: 'Recording timeline' })
const items = () =>
  within(timelineList())
    .queryAllByRole('option', ROW)
    .map((option) => option.textContent)

test('Snapshots sit among the timeline requests in time order with their offsets, and new ones arrive live', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  await putSnapshot(snapshot('s1', 5_000, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(3))
  expect(items()[1]).toContain('Snapshot')
  expect(items()[1]).toContain('+00:05.0')

  await putSnapshot(snapshot('s2', 60_000, 'cart'))
  await fromBackground({ type: 'SNAPSHOT_SAVED', id: 's2', recordingId: 'rec1' })
  await waitFor(() => expect(items()).toHaveLength(4))
  const sections = within(timelineList()).getAllByRole('group')
  expect(sections.map((section) => section.getAttribute('aria-label'))).toEqual(['/home', '/cart'])
  expect(within(sections[1]).getByRole('option', ROW).textContent).toContain('+01:00.0')
})

const warning = () =>
  within(screen.getByRole('region', { name: 'Recording' })).queryByRole('status')?.textContent

test('the timeline warns when Snapshots became unavailable, naming the cause and saying requests are still recorded', async () => {
  await putRecording({ ...recording, snapshots: true })
  render(<App tabId={3} />)
  await openTimeline()
  expect(warning()).toBeUndefined()

  await putRecording({ ...recording, snapshots: true, snapshotsUnavailable: 'debugger_attached' })
  await fromBackground({ type: 'RECORDING_CHANGED', id: 'rec1' })
  await waitFor(() => expect(warning()).toContain('DevTools or another debugger'))
  expect(warning()).toContain('Requests are still recorded')

  await putRecording({ ...recording, snapshots: true, snapshotsUnavailable: 'canceled_by_user' })
  await fromBackground({ type: 'RECORDING_CHANGED', id: 'rec1' })
  await waitFor(() => expect(warning()).toContain('debugging bar'))
  expect(warning()).toContain('whole browser')
  expect(warning()).toContain('Requests are still recorded')
})

const viewer = () => screen.getByRole('region', { name: 'Snapshot' })
// Hidden while it loads, so found by its alt text.
const image = () => within(viewer()).getByAltText('Snapshot')
const openSnapshot = async (stored = snapshot('s1', 5_000, 'home')) => {
  await putRecording(recording)
  await putSnapshot(stored)
  render(<App tabId={3} />)
  await openTimeline()
  fireEvent.click(await within(timelineList()).findByRole('option', ROW))
}

test('opening a Snapshot shows its PNG at full width with its offset, Recording name, URL and Copy URL; Back closes it', async () => {
  await openSnapshot()
  fireEvent.load(image())
  expect(within(viewer()).getByRole('img', { name: 'Snapshot' }).getAttribute('src')).toBe(
    'blob:png1',
  )
  expect(image().classList).toContain('w-full')
  expect(viewer().textContent).toContain('+00:05.0')
  expect(viewer().textContent).toContain(recording.name)
  const url = within(viewer()).getByText('https://shop.example.com/home?q=1')
  expect(url.classList).toContain('truncate')
  fireEvent.focus(url)
  expect((await screen.findByRole('tooltip')).textContent).toBe('https://shop.example.com/home?q=1')
  expect(within(viewer()).getByRole('button', { name: 'Copy URL' })).toBeDefined()

  fireEvent.click(within(viewer()).getByRole('button', { name: 'Back' }))
  expect(screen.queryByRole('region', { name: 'Snapshot' })).toBeNull()
})

test('a visible-area Snapshot shows a Visible area only badge with a tooltip', async () => {
  await openSnapshot({ ...snapshot('s1', 5_000, 'home'), visibleAreaOnly: true })
  const badge = within(viewer()).getByText('Visible area only')
  fireEvent.focus(badge)
  expect((await screen.findByRole('tooltip')).textContent).toContain('Another extension')
})

test('a full-page Snapshot has no Visible area only badge', async () => {
  await openSnapshot()
  expect(within(viewer()).queryByText('Visible area only')).toBeNull()
})

test('the viewer shows Loading until the PNG loads', async () => {
  await openSnapshot()
  expect(within(viewer()).getByRole('status').textContent).toContain('Loading')
  fireEvent.load(image())
  expect(within(viewer()).queryByRole('status')).toBeNull()
})

test("a PNG that won't load shows an error with Retry, which loads it again", async () => {
  await openSnapshot()
  fireEvent.error(image())
  const alert = within(viewer()).getByRole('alert')
  expect(alert.textContent).toContain("Couldn't load")
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
  expect(within(viewer()).queryByRole('alert')).toBeNull()
  expect(within(viewer()).getByRole('status').textContent).toContain('Loading')
  expect(image().getAttribute('src')).toBe('blob:png2')
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:png1')
})

test('a Snapshot whose Recording is deleted while open shows the missing state', async () => {
  await openSnapshot()
  globalThis.indexedDB = new IDBFactory()
  await fromBackground({ type: 'RECORDING_CHANGED', id: 'rec1' })
  await waitFor(() => expect(viewer().textContent).toContain('Recording was deleted'))
  expect(within(viewer()).queryByAltText('Snapshot')).toBeNull()
})

test('closing the viewer revokes its object URL', async () => {
  await openSnapshot()
  expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  fireEvent.click(within(viewer()).getByRole('button', { name: 'Back' }))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:png1')
})

test('on a narrow panel, opening a Snapshot closes the sidebar overlay', async () => {
  wide = false
  await putRecording(recording)
  await putSnapshot(snapshot('s1', 5_000, 'home'))
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
  await openTimeline()
  fireEvent.click(await within(timelineList()).findByRole('option', ROW))
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(viewer()).toBeDefined()
})

test('selecting a request while a Snapshot is open shows it in Request Details', async () => {
  await putRecording(recording)
  await putSnapshot(snapshot('s1', 5_000, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(2))
  fireEvent.click(within(timelineList()).getAllByRole('option', ROW)[0])
  expect(viewer()).toBeDefined()
  fireEvent.click(within(timelineList()).getAllByRole('option', ROW)[1])
  expect(screen.queryByRole('region', { name: 'Snapshot' })).toBeNull()
})

test('arrow keys and j/k step onto Snapshots in the timeline, focusing and opening them', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  await putSnapshot(snapshot('s1', 5_000, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(3))
  const options = () => within(timelineList()).getAllByRole('option', ROW)
  fireEvent.click(options()[0])
  fireEvent.keyDown(options()[0], { key: 'ArrowDown' })
  expect(document.activeElement).toBe(options()[1])
  expect(options()[1].getAttribute('tabindex')).toBe('0')
  expect(viewer()).toBeDefined()

  fireEvent.keyDown(options()[1], { key: 'ArrowDown' })
  expect(document.activeElement).toBe(options()[2])
  expect(screen.queryByRole('region', { name: 'Snapshot' })).toBeNull()

  fireEvent.keyDown(document.body, { key: 'k' })
  expect(viewer()).toBeDefined()
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(options()[0].getAttribute('aria-selected')).toBe('true')
  expect(screen.queryByRole('region', { name: 'Snapshot' })).toBeNull()
})
