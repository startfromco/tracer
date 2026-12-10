import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { toast } from 'sonner'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage } from '../domain/messages'
import type { Recording } from '../domain/recording'
import { putCapturedRequest, putRecording } from '../storage/db'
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

/** A request on `path`, `offset` ms into the Recording, during Page Visit `visit`. */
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

const openRecordings = () => fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))
const openTimeline = async () => {
  openRecordings()
  fireEvent.click(await screen.findByRole('button', { name: /shop\.example\.com/ }))
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent

test('clicking a Recording opens its timeline, whose header has a back button, host, start and duration', async () => {
  await putRecording(recording)
  render(<App tabId={3} />)
  await openTimeline()
  const header = screen.getByRole('region', { name: 'Recording' })
  expect(within(header).getByRole('heading', { level: 2 }).textContent).toBe('shop.example.com')
  expect(header.textContent).toContain(new Date(START).toLocaleString())
  expect(header.textContent).toContain('2m 5s')
  expect(screen.queryByRole('list', { name: 'Recordings' })).toBeNull()

  fireEvent.click(within(header).getByRole('button', { name: 'All Recordings' }))
  expect(screen.getByRole('list', { name: 'Recordings' })).toBeDefined()
})

const timelineList = () => screen.getByRole('listbox', { name: 'Recording timeline' })
const items = () =>
  within(timelineList())
    .getAllByRole('option', ROW)
    .map((option) => option.textContent)

test('the timeline lists requests oldest first in collapsible Page Visit sections, each with its offset', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/cart-api', 3_723_400, 'cart'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(3))
  const sections = within(timelineList()).getAllByRole('group')
  expect(sections.map((section) => section.getAttribute('aria-label'))).toEqual(['/home', '/cart'])
  expect(items()[0]).toContain('/home-hit')
  expect(items()[0]).toContain('+00:00.5')
  expect(items()[1]).toContain('+00:12.3')
  expect(items()[2]).toContain('+1:02:03.4')
  // Recorded requests can't be pinned.
  expect(within(timelineList()).queryByRole('button', { name: 'Pin' })).toBeNull()

  fireEvent.click(within(sections[0]).getByRole('button', { expanded: true }))
  expect(items()).toHaveLength(1)
})

test('selecting a timeline Page Visit shows its page view', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  fireEvent.click(await within(timelineList()).findByRole('option', { name: 'Page Visit /home' }))
  expect(title()).toBe('/home')
  expect(screen.getByRole('main').textContent).toContain('https://shop.example.com/home')
})

test('selecting a timeline request shows it in Request Details', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(2))
  fireEvent.click(within(timelineList()).getAllByRole('option', ROW)[0])
  expect(title()).toBe('/home-hit')
  expect(within(timelineList()).getAllByRole('option', ROW)[0].getAttribute('aria-selected')).toBe(
    'true',
  )
})

test('a timeline from another tab, with nothing selected, still has one tabbable row: its first Page Visit', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  render(<App tabId={9} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(2))
  const options = within(timelineList()).getAllByRole('option')
  expect(options.filter((o) => o.tabIndex === 0)).toEqual([
    within(timelineList()).getByRole('option', { name: 'Page Visit /home' }),
  ])
})

test('on a narrow panel, selecting a timeline request closes the sidebar overlay', async () => {
  wide = false
  await putRecording(recording)
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  render(<App tabId={3} />)
  fireEvent.click(screen.getByRole('button', { name: 'Show Captured Requests' }))
  await openTimeline()
  fireEvent.click(await within(timelineList()).findByRole('option', ROW))
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(title()).toBe('/home-hit')
})

/** Saves a request as the background would, then announces it. */
async function capture(next: CapturedRequest) {
  await putCapturedRequest(next)
  await fromBackground({ type: 'REQUEST_CAPTURED', id: next.id })
}

test("while recording, this tab's newest request is added live and selected, unless the user picked an older one", async () => {
  await putRecording({ ...recording, stoppedAt: undefined })
  render(<App tabId={3} />)
  await openTimeline()
  await capture(request('/one', 1000, 'home'))
  await waitFor(() => expect(title()).toBe('/one'))
  await capture(request('/two', 2000, 'home'))
  await waitFor(() => expect(items()).toHaveLength(2))
  expect(title()).toBe('/two')
  // Another tab's request in the same Recording doesn't take the selection.
  await capture({ ...request('/elsewhere', 3000, 'home'), tabId: 9 })
  await waitFor(() => expect(items()).toHaveLength(3))
  expect(title()).toBe('/two')

  fireEvent.click(within(timelineList()).getAllByRole('option', ROW)[0])
  await capture(request('/three', 4000, 'home'))
  await waitFor(() => expect(items()).toHaveLength(4))
  expect(title()).toBe('/one')
})

test('j and k step through the timeline in its order', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('/cart-hit', 60_000, 'cart'))
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  await putCapturedRequest(request('/home-api', 12_345, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  await waitFor(() => expect(items()).toHaveLength(3))
  fireEvent.click(within(timelineList()).getAllByRole('option', ROW)[0])
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/home-api')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/cart')
  fireEvent.keyDown(document.body, { key: 'j' })
  expect(title()).toBe('/cart-hit')
  fireEvent.keyDown(document.body, { key: 'k' })
  fireEvent.keyDown(document.body, { key: 'k' })
  expect(title()).toBe('/home-api')
})

test('starting a Recording opens its timeline', async () => {
  render(<App tabId={3} />)
  openRecordings()
  const record = await screen.findByRole('button', { name: 'Record journey' })
  await waitFor(() => expect(record.getAttribute('aria-disabled')).toBe('false'))
  fireEvent.click(record)
  await putRecording({ ...recording, stoppedAt: undefined })
  await fromBackground({ type: 'RECORDING_CHANGED', id: recording.id })
  const header = await screen.findByRole('region', { name: 'Recording' })
  expect(header.textContent).toContain('Recording…')
  expect(screen.getByRole('button', { name: 'Stop recording' })).toBeDefined()
})

const header = () => screen.getByRole('region', { name: 'Recording' })
const deleteButton = () => within(header()).getByRole('button', { name: 'Delete Recording' })
const deletes = () =>
  port().sent.filter((message) => (message as { type: string }).type === 'DELETE_RECORDING')

test('Delete recording is disabled while the Recording is active, saying why', async () => {
  await putRecording({ ...recording, stoppedAt: undefined })
  render(<App tabId={3} />)
  await openTimeline()
  expect(deleteButton().getAttribute('aria-disabled')).toBe('true')
  fireEvent.focus(deleteButton())
  expect((await screen.findByRole('tooltip')).textContent).toBe(
    'Stop the Recording before deleting it',
  )
  fireEvent.click(deleteButton())
  expect(within(header()).queryByRole('button', { name: 'Delete' })).toBeNull()
})

test('Delete recording confirms inline; Cancel keeps it and Delete asks the background', async () => {
  await putRecording(recording)
  render(<App tabId={3} />)
  await openTimeline()
  fireEvent.click(deleteButton())
  fireEvent.click(within(header()).getByRole('button', { name: 'Cancel' }))
  expect(within(header()).queryByRole('button', { name: 'Delete' })).toBeNull()
  expect(deletes()).toEqual([])

  fireEvent.click(deleteButton())
  fireEvent.click(within(header()).getByRole('button', { name: 'Delete' }))
  expect(deletes()).toEqual([{ type: 'DELETE_RECORDING', id: 'rec1' }])
})

test('a deleted Recording leaves the panel showing its timeline: back to the list without it, details empty', async () => {
  await putRecording(recording)
  await putRecording({ ...recording, id: 'rec2', url: 'https://other.example.com/' })
  await putCapturedRequest(request('/home-hit', 500, 'home'))
  render(<App tabId={3} />)
  await openTimeline()
  fireEvent.click(await within(timelineList()).findByRole('option', ROW))
  expect(title()).toBe('/home-hit')
  // The background has already deleted it when it says so.
  globalThis.indexedDB = new IDBFactory()
  await putRecording({ ...recording, id: 'rec2', url: 'https://other.example.com/' })
  await fromBackground({ type: 'RECORDING_CHANGED', id: 'rec1' })
  const list = await screen.findByRole('list', { name: 'Recordings' })
  expect(screen.queryByRole('region', { name: 'Recording' })).toBeNull()
  expect(list.textContent).toContain('other.example.com')
  expect(list.textContent).not.toContain('shop.example.com')
  expect(screen.getByText("Tracer isn't capturing")).toBeDefined()
})

test('a failed delete shows a toast and leaves the Recording in place', async () => {
  const error = vi.spyOn(toast, 'error')
  await putRecording(recording)
  render(<App tabId={3} />)
  await openTimeline()
  await fromBackground({ type: 'DELETE_FAILED', recordingId: 'rec1' })
  await waitFor(() => expect(error).toHaveBeenCalledWith("Couldn't delete the Recording"))
  expect(header()).toBeDefined()
})
