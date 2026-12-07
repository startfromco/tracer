import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { BackgroundMessage } from '../domain/messages'
import type { Recording } from '../domain/recording'
import { putCapturedRequest, putRecording, putSnapshot } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'
import { exportTimeline } from './ExportDialog'

let fake: ReturnType<typeof installFakeChrome>
/** Each file the panel saved: its name and contents. */
let downloads: { name: string; text: Promise<string> }[]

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
  downloads = []
  const blobs = new Map<string, Blob>()
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:export${blobs.size}`
    blobs.set(url, blob)
    return url
  })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = blobs.get(this.href)
    if (blob) downloads.push({ name: this.download, text: blob.text() })
  })
})

const port = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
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

const request = (id: string, offset: number): CapturedRequest => ({
  id,
  tabId: 3,
  method: 'GET',
  url: `https://shop.example.com/${id}`,
  query: '',
  sentAt: START + offset,
  matchedPattern: 'shop.example.com',
  resourceType: 'xmlhttprequest',
  recordingId: 'rec1',
  requestHeaders: [{ name: 'Cookie', value: 'sid=secret-cookie' }],
})

const openTimeline = async (row: RegExp = /saved-hit/) => {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))
  fireEvent.click(await screen.findByRole('button', { name: /shop\.example\.com/ }))
  await screen.findByRole('option', { name: row })
}
const openExport = () => {
  const header = screen.getByRole('region', { name: 'Recording' })
  fireEvent.click(within(header).getByRole('button', { name: 'Export' }))
  return screen.getByRole('dialog', { name: 'Export Recording' })
}

test('Export opens a dialog offering the Timeline, with Include credentials off', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('saved-hit', 1_000))
  render(<App tabId={3} />)
  await openTimeline()
  const dialog = openExport()
  expect(
    within(dialog)
      .getByRole('radio', { name: /Timeline/ })
      .getAttribute('aria-checked'),
  ).toBe('true')
  expect(
    within(dialog)
      .getByRole('switch', { name: 'Include credentials' })
      .getAttribute('aria-checked'),
  ).toBe('false')
})

test('exporting saves the Timeline as a named HTML file, credentials hidden and In-flight Requests left out', async () => {
  await putRecording({ ...recording, stoppedAt: undefined })
  await putCapturedRequest(request('saved-hit', 1_000))
  render(<App tabId={3} />)
  await fromBackground({ type: 'IN_FLIGHT_CHANGED', requests: [request('pending-hit', 2_000)] })
  await openTimeline()
  fireEvent.click(within(openExport()).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  expect(downloads[0].name).toBe('tracer-shop.example.com-2026-11-21-1405.html')
  const html = await downloads[0].text
  expect(html).toContain('/saved-hit')
  expect(html).not.toContain('pending-hit')
  expect(html).not.toContain('secret-cookie')
  expect(html).toContain('[hidden]')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('with Include credentials on, the file keeps credential headers', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('saved-hit', 1_000))
  render(<App tabId={3} />)
  await openTimeline()
  const dialog = openExport()
  fireEvent.click(within(dialog).getByRole('switch', { name: 'Include credentials' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  expect(await downloads[0].text).toContain('secret-cookie')
})

test('a Snapshot PNG is embedded as base64 data', async () => {
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
  await exportTimeline({
    recording,
    requests: [],
    snapshots: [
      { id: 's1', recordingId: 'rec1', url: recording.url, at: START, width: 1, height: 1, png },
    ],
    includeCredentials: false,
  })
  await waitFor(() => expect(downloads).toHaveLength(1))
  expect(await downloads[0].text).toContain('src="data:image/png;base64,iVBORw=="')
})

test('a Snapshot saved without a broadcast is still exported', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('saved-hit', 1_000))
  render(<App tabId={3} />)
  await openTimeline()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await putSnapshot({
    id: 's1',
    recordingId: 'rec1',
    url: 'https://shop.example.com/quiet-snapshot',
    at: START + 500,
    width: 1,
    height: 1,
    png: new Blob(),
  })
  fireEvent.click(within(openExport()).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  // jsdom's Blob does not survive fake-indexeddb, so the image itself is unreadable here; the Snapshot must still be in the file.
  expect(await downloads[0].text).toContain(
    'https://shop.example.com/quiet-snapshot</span></figcaption>',
  )
})

test('choosing Analytics Data saves the GA4 and Adobe events as named JSON, In-flight Requests left out', async () => {
  const ga = (id: string, offset: number): CapturedRequest => ({
    ...request(id, offset),
    url: `https://region1.google-analytics.com/g/collect?v=2&tid=G-1&en=${id}`,
    query: `v=2&tid=G-1&en=${id}`,
  })
  await putRecording({ ...recording, stoppedAt: undefined })
  await putCapturedRequest(request('saved-hit', 1_000))
  await putCapturedRequest(ga('page_view', 1_500))
  render(<App tabId={3} />)
  await fromBackground({ type: 'IN_FLIGHT_CHANGED', requests: [ga('pending_event', 2_000)] })
  await openTimeline()
  const dialog = openExport()
  fireEvent.click(within(dialog).getByRole('radio', { name: /Analytics Data/ }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  expect(downloads[0].name).toBe('tracer-shop.example.com-2026-11-21-1405-analytics.json')
  const data = JSON.parse(await downloads[0].text)
  expect(data.format).toBe('tracer.analytics')
  expect(data.pages.flatMap((page: { events: { name: string }[] }) => page.events)).toEqual([
    expect.objectContaining({ name: 'page_view', vendor: 'ga' }),
  ])
})

test('choosing Analytics Comparison saves the Adobe Hits compared in a named HTML file', async () => {
  await putRecording(recording)
  await putCapturedRequest({
    ...request('saved-hit', 1_000),
    url: 'https://shop.sc.omtrdc.net/b/ss/shopprod/1/s1?pageName=Home&v1=first',
    query: 'pageName=Home&v1=first',
  })
  render(<App tabId={3} />)
  await openTimeline(/Home/)
  const dialog = openExport()
  fireEvent.click(within(dialog).getByRole('radio', { name: /Analytics Comparison/ }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  expect(downloads[0].name).toBe('tracer-shop.example.com-2026-11-21-1405-analytics.html')
  const html = await downloads[0].text
  expect(html).toContain('data-key="eVar1"')
  expect(html).toContain('Baseline')
})

test('the Analytics Comparison puts the parameters pinned in the panel on top', async () => {
  localStorage.setItem('tracer:pinned-keys', '["pagename"]')
  await putRecording(recording)
  await putCapturedRequest({
    ...request('saved-hit', 1_000),
    url: 'https://shop.sc.omtrdc.net/b/ss/shopprod/1/s1?pageName=Home&v1=first',
    query: 'pageName=Home&v1=first',
  })
  render(<App tabId={3} />)
  await openTimeline(/Home/)
  const dialog = openExport()
  fireEvent.click(within(dialog).getByRole('radio', { name: /Analytics Comparison/ }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(downloads).toHaveLength(1))
  const page = new DOMParser().parseFromString(await downloads[0].text, 'text/html')
  const first = page.querySelector('tbody tr[data-key]')
  expect(first?.getAttribute('data-key')).toBe('pageName')
  expect(first?.querySelector('th')?.textContent).toContain('Pinned')
})

test('Include credentials shows only while the Timeline is chosen', async () => {
  await putRecording(recording)
  await putCapturedRequest(request('saved-hit', 1_000))
  render(<App tabId={3} />)
  await openTimeline()
  const dialog = openExport()
  for (const format of [/Analytics Data/, /Analytics Comparison/]) {
    fireEvent.click(within(dialog).getByRole('radio', { name: format }))
    expect(within(dialog).queryByRole('switch', { name: 'Include credentials' })).toBeNull()
  }
  fireEvent.click(within(dialog).getByRole('radio', { name: /Timeline/ }))
  within(dialog).getByRole('switch', { name: 'Include credentials' })
})
