import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PAGE_HOOK_INIT, type PageRequestObserved } from '../domain/page-messages'
import { installFakeChrome } from '../testing/fake-chrome'
import { startBridge } from './start-bridge'

let fake: ReturnType<typeof installFakeChrome>
const ports: MessagePort[] = []

beforeEach(() => {
  fake = installFakeChrome()
})
afterEach(() => {
  for (const port of ports.splice(0)) port.close()
})

const observation: PageRequestObserved = {
  type: 'PAGE_REQUEST_OBSERVED',
  hookId: 'h1',
  via: 'sendBeacon',
  method: 'POST',
  url: 'https://a.com/g/collect',
  requestHeaders: {},
  requestBody: 'en=page_view',
  sentAt: 1000,
  sourceUrl: 'https://a.com/',
}

/** Starts a bridge on a page whose tab the background reports as `monitored`. */
async function bridge(monitored: boolean, patterns = ['g/collect']) {
  await chrome.storage.local.set({ matchPatternConfig: { custom: patterns } })
  fake.chrome.runtime.sendMessage.mockImplementation(async (message) =>
    (message as { type: string }).type === 'IS_TAB_MONITORED' ? monitored : undefined,
  )
  const page = Object.assign(new EventTarget(), {
    postMessage: vi.fn(),
    location: { href: 'https://a.com/start' },
  })
  startBridge(page as unknown as Window)
  if (monitored) await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalled())
  else await flushed()
  return page
}

/**
 * Runs every queued promise callback and port delivery. Only for checks that nothing happened
 * where the bridge offers no later event to wait on: the fakes it awaits are all promises.
 */
const flushed = () => new Promise((resolve) => setImmediate(resolve))

/** Plays the page-hook on the port the bridge handed over. */
function hook(page: { postMessage: ReturnType<typeof vi.fn> }) {
  expect(page.postMessage).toHaveBeenCalledTimes(1)
  const [data, , [port]] = page.postMessage.mock.calls[0] as [unknown, string, MessagePort[]]
  ports.push(port)
  const received: unknown[] = []
  port.onmessage = (event) => received.push(event.data)
  return { init: data, port, received }
}

const background = (type: 'TAB_MONITORING_STARTED' | 'TAB_MONITORING_STOPPED') =>
  fake.chrome.runtime.onMessage.dispatch({ type }, { id: chrome.runtime.id }, () => {})

const relayed = () =>
  fake.chrome.runtime.sendMessage.mock.calls
    .map(([message]) => message)
    .filter((message) => (message as { type: string }).type === 'PAGE_REQUEST_OBSERVED')

test('on a monitored tab the bridge hands the page-hook a port and the active patterns', async () => {
  const page = await bridge(true)
  expect(hook(page).init).toEqual({ type: PAGE_HOOK_INIT, patterns: ['g/collect'] })
})

test('on an unmonitored tab the bridge stays dormant until monitoring starts', async () => {
  const page = await bridge(false)
  expect(page.postMessage).not.toHaveBeenCalled()
  background('TAB_MONITORING_STARTED')
  await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalled())
  expect(hook(page).init).toEqual({ type: PAGE_HOOK_INIT, patterns: ['g/collect'] })
})

test('a later start does not open a second channel', async () => {
  const page = await bridge(true)
  background('TAB_MONITORING_STARTED')
  await flushed()
  expect(page.postMessage).toHaveBeenCalledTimes(1)
})

test('observations within the limits are relayed to the background; others are dropped', async () => {
  const { port } = hook(await bridge(true))
  port.postMessage({ ...observation, hookId: 'x'.repeat(65) })
  port.postMessage({ ...observation, requestBody: 'x'.repeat(256 * 1024 + 1) })
  port.postMessage('garbage')
  port.postMessage(observation)
  // The port delivers in order, so a dropped one relayed by mistake would arrive first.
  await vi.waitFor(() => expect(relayed()).toContainEqual(observation))
  expect(relayed()).toEqual([observation])
})

test('pattern changes reach the page-hook', async () => {
  const { received } = hook(await bridge(true))
  await chrome.storage.local.set({ matchPatternConfig: { custom: ['b/ss'] } })
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received).toEqual([{ type: 'PATTERNS_CHANGED', patterns: ['b/ss'] }])
})

test('stopping silences the bridge and the page-hook; starting again wakes both', async () => {
  const { port, received } = hook(await bridge(true))
  background('TAB_MONITORING_STOPPED')
  port.postMessage(observation)
  // A stopped bridge does nothing observable with a report, so there is nothing later to wait on.
  await flushed()
  expect(relayed()).toEqual([])
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received).toEqual([{ type: 'PATTERNS_CHANGED', patterns: [] }])
  background('TAB_MONITORING_STARTED')
  await vi.waitFor(() => expect(received).toHaveLength(2))
  port.postMessage(observation)
  await vi.waitFor(() => expect(relayed()).toHaveLength(1))
  expect(relayed()).toEqual([observation])
  expect(received.at(-1)).toEqual({ type: 'PATTERNS_CHANGED', patterns: ['g/collect'] })
})

test('a second bridge in the same frame does nothing', async () => {
  const page = await bridge(true)
  startBridge(page as unknown as Window)
  await flushed()
  expect(page.postMessage).toHaveBeenCalledTimes(1)
})

const routes = () =>
  fake.chrome.runtime.sendMessage.mock.calls
    .map(([message]) => message as { type: string; url: string; at: number })
    .filter((message) => message.type === 'ROUTE_CHANGED')

test('on a monitored tab the bridge reports the page it loaded on', async () => {
  await bridge(true)
  expect(routes()).toEqual([
    { type: 'ROUTE_CHANGED', url: 'https://a.com/start', at: expect.any(Number) },
  ])
})

test.each(['popstate', 'hashchange'])(
  'a %s is reported with the URL from location',
  async (event) => {
    const page = await bridge(true)
    page.location.href = 'https://a.com/next'
    page.dispatchEvent(new Event(event))
    expect(routes().at(-1)?.url).toBe('https://a.com/next')
  },
)

test('a pushState signalled by the page-hook is reported with location, not the page’s URL', async () => {
  const page = await bridge(true)
  const { port } = hook(page)
  page.location.href = 'https://a.com/pushed'
  port.postMessage({ type: 'HISTORY_PUSHED', at: 5, url: 'https://evil.com/' })
  await vi.waitFor(() => expect(routes()).toHaveLength(2))
  expect(routes().at(-1)).toEqual({ type: 'ROUTE_CHANGED', url: 'https://a.com/pushed', at: 5 })
})

test('a pushState time from the future is clamped to now', async () => {
  const page = await bridge(true)
  const { port } = hook(page)
  port.postMessage({ type: 'HISTORY_PUSHED', at: Date.now() + 60_000 })
  await vi.waitFor(() => expect(routes()).toHaveLength(2))
  expect(routes().at(-1)?.at).toBeLessThanOrEqual(Date.now())
})

test('no Route changes are reported while the tab is not monitored', async () => {
  const page = await bridge(false)
  page.dispatchEvent(new Event('popstate'))
  expect(routes()).toEqual([])
})

const consoleEntry = {
  type: 'CONSOLE_OBSERVED',
  level: 'error',
  source: 'console',
  message: 'boom',
  args: ['boom'],
  sourceUrl: 'https://a.com/app.js',
  lineNumber: 1,
  columnNumber: 2,
  timestamp: 1000,
}

const consoleRelayed = () =>
  fake.chrome.runtime.sendMessage.mock.calls
    .map(([message]) => message)
    .filter((message) => (message as { type: string }).type === 'CONSOLE_OBSERVED')

test('a Console Entry is relayed with the page URL read from location, not the page', async () => {
  const page = await bridge(true)
  const { port } = hook(page)
  page.location.href = 'https://a.com/now'
  port.postMessage({ ...consoleEntry, pageUrl: 'https://evil.com/' })
  await vi.waitFor(() => expect(consoleRelayed()).toHaveLength(1))
  expect(consoleRelayed()).toEqual([{ ...consoleEntry, pageUrl: 'https://a.com/now' }])
})

test.each([
  ['a message over 32 KB', { message: 'x'.repeat(32 * 1024 + 1) }],
  ['an argument over 32 KB', { args: ['x'.repeat(32 * 1024 + 1)] }],
  ['a stack over 32 KB', { stack: 'x'.repeat(32 * 1024 + 1) }],
  ['over 20 arguments', { args: Array.from({ length: 21 }, () => 'a') }],
  ['a source URL over 8 KB', { sourceUrl: `https://a.com/${'x'.repeat(8 * 1024)}` }],
])('a Console Entry with %s is dropped', async (_, change) => {
  const { port } = hook(await bridge(true))
  port.postMessage({ ...consoleEntry, ...change })
  port.postMessage({ ...consoleEntry, message: 'next' })
  // The port delivers in order, so the dropped one relayed by mistake would arrive first.
  await vi.waitFor(() => expect(consoleRelayed()).toHaveLength(1))
  expect(consoleRelayed()).toEqual([
    { ...consoleEntry, message: 'next', pageUrl: 'https://a.com/start' },
  ])
})

test('Console Entries stop when the tab stops being monitored', async () => {
  const { port, received } = hook(await bridge(true))
  background('TAB_MONITORING_STOPPED')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  port.postMessage(consoleEntry)
  // A stopped bridge does nothing observable with it, so there is nothing later to wait on.
  await flushed()
  expect(consoleRelayed()).toEqual([])
  background('TAB_MONITORING_STARTED')
  await vi.waitFor(() => expect(received).toHaveLength(2))
  port.postMessage({ ...consoleEntry, message: 'back' })
  await vi.waitFor(() => expect(consoleRelayed()).toHaveLength(1))
  expect(consoleRelayed()).toEqual([
    { ...consoleEntry, message: 'back', pageUrl: 'https://a.com/start' },
  ])
})
