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
  const page = { postMessage: vi.fn() }
  startBridge(page as unknown as Window)
  await settled()
  return page
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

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
  await settled()
  expect(hook(page).init).toEqual({ type: PAGE_HOOK_INIT, patterns: ['g/collect'] })
})

test('a later start does not open a second channel', async () => {
  const page = await bridge(true)
  background('TAB_MONITORING_STARTED')
  await settled()
  expect(page.postMessage).toHaveBeenCalledTimes(1)
})

test('observations within the limits are relayed to the background; others are dropped', async () => {
  const { port } = hook(await bridge(true))
  port.postMessage({ ...observation, hookId: 'x'.repeat(65) })
  port.postMessage({ ...observation, requestBody: 'x'.repeat(256 * 1024 + 1) })
  port.postMessage('garbage')
  port.postMessage(observation)
  await settled()
  expect(relayed()).toEqual([observation])
})

test('pattern changes reach the page-hook', async () => {
  const { received } = hook(await bridge(true))
  await chrome.storage.local.set({ matchPatternConfig: { custom: ['b/ss'] } })
  await settled()
  expect(received).toEqual([{ type: 'PATTERNS_CHANGED', patterns: ['b/ss'] }])
})

test('stopping silences the bridge and the page-hook; starting again wakes both', async () => {
  const { port, received } = hook(await bridge(true))
  background('TAB_MONITORING_STOPPED')
  port.postMessage(observation)
  await settled()
  expect(relayed()).toEqual([])
  expect(received).toEqual([{ type: 'PATTERNS_CHANGED', patterns: [] }])
  background('TAB_MONITORING_STARTED')
  await settled()
  port.postMessage(observation)
  await settled()
  expect(relayed()).toEqual([observation])
  expect(received.at(-1)).toEqual({ type: 'PATTERNS_CHANGED', patterns: ['g/collect'] })
})

test('a second bridge in the same frame does nothing', async () => {
  const page = await bridge(true)
  startBridge(page as unknown as Window)
  await settled()
  expect(page.postMessage).toHaveBeenCalledTimes(1)
})
