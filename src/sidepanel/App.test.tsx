import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { putCapturedRequest } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  fake = installFakeChrome()
})

afterEach(() => {
  vi.useRealTimers()
})

const panelPort = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort

test('shows the empty state before anything is captured', () => {
  render(<App tabId={3} />)
  expect(screen.getByText('No requests captured yet.')).toBeDefined()
})

test('connects to the background for its tab and pings every 20 s', () => {
  vi.useFakeTimers()
  render(<App tabId={3} />)
  expect(fake.chrome.runtime.connect).toHaveBeenCalledWith({ name: 'tracer:monitor:3' })
  const port = panelPort()
  vi.advanceTimersByTime(19_999)
  expect(port.sent).toEqual([])
  vi.advanceTimersByTime(1)
  expect(port.sent).toEqual([{ type: 'PING' }])
  vi.advanceTimersByTime(20_000)
  expect(port.sent).toHaveLength(2)
})

test('closing the panel disconnects and stops pinging', () => {
  vi.useFakeTimers()
  const { unmount } = render(<App tabId={3} />)
  const port = panelPort()
  unmount()
  expect(port.connected).toBe(false)
  vi.advanceTimersByTime(40_000)
  expect(port.sent).toEqual([])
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
  expect(first.sent).toEqual([])
  expect(second.sent).toEqual([{ type: 'PING' }])
  unmount()
  expect(second.connected).toBe(false)
  expect(fake.chrome.runtime.connect).toHaveBeenCalledTimes(2)
})

test('a typed Custom pattern is saved on Enter', async () => {
  render(<App tabId={3} />)
  const input = screen.getByLabelText('Custom pattern')
  fireEvent.change(input, { target: { value: '  g/collect ' } })
  fireEvent.submit(input)
  await vi.waitFor(() =>
    expect(fake.chrome.storage.local.set).toHaveBeenCalledWith({
      matchPatternConfig: { custom: ['g/collect'] },
    }),
  )
})

test('an announced Captured Request shows its method, URL and query', async () => {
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
  expect(screen.getByText('v=2&en=page_view')).toBeDefined()
})
