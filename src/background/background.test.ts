import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import { monitorPortName } from '../domain/messages'
import bridgePath from '../page/bridge.ts?script'
import pageHookPath from '../page/page-hook.ts?script'
import { getCapturedRequest } from '../storage/db'
import { EXTENSION_ID, type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { startBackground } from './background'

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  startBackground()
})

const request = (tabId: number, url: string, method = 'GET') =>
  ({
    requestId: '1',
    tabId,
    url,
    method,
    timeStamp: 1000,
  }) as chrome.webRequest.OnBeforeRequestDetails

function observe(details: chrome.webRequest.OnBeforeRequestDetails) {
  fake.chrome.webRequest.onBeforeRequest.dispatch(details)
}

/** Waits until the panel end of `port` has received `count` messages in all. */
const announced = (panel: FakePort, count: number) =>
  vi.waitFor(() => {
    expect(panel.peer.sent).toHaveLength(count)
    return panel.peer.sent
  })

const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

async function savePattern(pattern: string) {
  await chrome.storage.local.set({ matchPatternConfig: { custom: [pattern] } })
}

test.each(['onInstalled', 'onStartup'] as const)('%s disables the panel globally', (event) => {
  fake.chrome.runtime[event].dispatch()
  expect(fake.chrome.sidePanel.setPanelBehavior).toHaveBeenCalledWith({
    openPanelOnActionClick: false,
  })
  expect(fake.chrome.sidePanel.setOptions).toHaveBeenCalledWith({ enabled: false })
})

test('the toolbar icon enables the panel for that tab, then opens it without awaiting', () => {
  fake.chrome.sidePanel.setOptions.mockReturnValue(new Promise(() => {}))
  fake.chrome.action.onClicked.dispatch({ id: 5 })
  expect(fake.chrome.sidePanel.setOptions).toHaveBeenCalledWith({
    tabId: 5,
    path: 'src/sidepanel/index.html?tabId=5',
    enabled: true,
  })
  expect(fake.chrome.sidePanel.open).toHaveBeenCalledWith({ tabId: 5 })
  expect(fake.chrome.sidePanel.setOptions.mock.invocationCallOrder[0]).toBeLessThan(
    fake.chrome.sidePanel.open.mock.invocationCallOrder[0],
  )
})

test('webRequest is observed only while a panel is connected', () => {
  const { onBeforeRequest } = fake.chrome.webRequest
  expect(onBeforeRequest.hasListeners()).toBe(false)
  const first = fake.connect(monitorPortName(1))
  const second = fake.connect(monitorPortName(2))
  expect(onBeforeRequest.hasListeners()).toBe(true)
  first.disconnect()
  expect(onBeforeRequest.hasListeners()).toBe(true)
  second.disconnect()
  expect(onBeforeRequest.hasListeners()).toBe(false)
})

test('a port from a content script is refused', () => {
  const port = fake.connect(monitorPortName(1), {
    id: EXTENSION_ID,
    url: 'https://a.com/',
    tab: { id: 1 } as chrome.tabs.Tab,
  })
  expect(port.connected).toBe(false)
  expect(fake.chrome.webRequest.onBeforeRequest.hasListeners()).toBe(false)
})

test('a port from another extension is refused', () => {
  const port = fake.connect(monitorPortName(1), {
    id: 'other',
    url: 'chrome-extension://other/x.html',
  })
  expect(port.connected).toBe(false)
})

test('a matching request on the monitored tab is saved and announced by id', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  observe(request(5, 'https://a.com/g/collect?v=2&en=page_view', 'POST'))
  const [message] = await announced(port, 1)
  expect(message).toEqual({ type: 'REQUEST_CAPTURED', id: expect.any(String) })
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    tabId: 5,
    method: 'POST',
    url: 'https://a.com/g/collect?v=2&en=page_view',
    query: 'v=2&en=page_view',
    sentAt: 1000,
    matchedPattern: 'g/collect',
  })
})

test('requests on other tabs or matching no pattern are not saved', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  observe(request(6, 'https://a.com/g/collect'))
  observe(request(5, 'https://a.com/other'))
  observe(request(5, 'https://a.com/g/collect?barrier'))
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    url: 'https://a.com/g/collect?barrier',
  })
})

test('a pattern saved after startup applies to the next request', async () => {
  const port = fake.connect(monitorPortName(5))
  observe(request(5, 'https://a.com/b/ss?before'))
  await savePattern('b/ss')
  observe(request(5, 'https://a.com/b/ss?after'))
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    url: 'https://a.com/b/ss?after',
  })
})

const PAGE_SCRIPT_OPTIONS = {
  matches: ['<all_urls>'],
  allFrames: true,
  matchOriginAsFallback: true,
  runAt: 'document_start',
  persistAcrossSessions: false,
}

test('page scripts are registered while any tab is monitored, and removed after the last', async () => {
  const { registerContentScripts, unregisterContentScripts } = fake.chrome.scripting
  const first = fake.connect(monitorPortName(1))
  const second = fake.connect(monitorPortName(2))
  await vi.waitFor(() => expect(registerContentScripts).toHaveBeenCalledTimes(1))
  expect(registerContentScripts).toHaveBeenCalledWith([
    { id: 'tracer-page-hook', js: [pageHookPath], world: 'MAIN', ...PAGE_SCRIPT_OPTIONS },
    { id: 'tracer-bridge', js: [bridgePath], world: 'ISOLATED', ...PAGE_SCRIPT_OPTIONS },
  ])
  first.disconnect()
  await settled()
  expect(unregisterContentScripts).not.toHaveBeenCalled()
  second.disconnect()
  await vi.waitFor(() =>
    expect(unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['tracer-page-hook', 'tracer-bridge'],
    }),
  )
  expect(registerContentScripts).toHaveBeenCalledTimes(1)
})

test('a newly monitored tab gets both scripts in its open documents, then a start message', async () => {
  const { executeScript } = fake.chrome.scripting
  fake.connect(monitorPortName(5))
  await vi.waitFor(() =>
    expect(fake.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'TAB_MONITORING_STARTED',
    }),
  )
  expect(executeScript.mock.calls.map(([injection]) => injection)).toEqual([
    {
      target: { tabId: 5, allFrames: true },
      files: [pageHookPath],
      world: 'MAIN',
      injectImmediately: true,
    },
    {
      target: { tabId: 5, allFrames: true },
      files: [bridgePath],
      world: 'ISOLATED',
      injectImmediately: true,
    },
  ])
})

test('injection into a restricted page fails silently', async () => {
  const error = vi.spyOn(console, 'error')
  fake.chrome.scripting.executeScript.mockRejectedValue(new Error('Cannot access a chrome:// URL'))
  fake.chrome.tabs.sendMessage.mockRejectedValue(new Error('Receiving end does not exist'))
  fake.connect(monitorPortName(5))
  await settled()
  expect(error).not.toHaveBeenCalled()
})

test('closing a panel tells that tab its monitoring stopped', async () => {
  fake.connect(monitorPortName(5)).disconnect()
  await vi.waitFor(() =>
    expect(fake.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'TAB_MONITORING_STOPPED',
    }),
  )
})

const fromBridge = (tabId: number, message: unknown) => {
  const sendResponse = vi.fn()
  fake.chrome.runtime.onMessage.dispatch(
    message,
    { id: EXTENSION_ID, url: 'https://a.com/', tab: { id: tabId } },
    sendResponse,
  )
  return sendResponse
}

test('a bridge learns whether its tab is monitored', () => {
  fake.connect(monitorPortName(5))
  expect(fromBridge(5, { type: 'IS_TAB_MONITORED' })).toHaveBeenCalledWith(true)
  expect(fromBridge(6, { type: 'IS_TAB_MONITORED' })).toHaveBeenCalledWith(false)
})

test('page observations from a monitored tab arrive checked; malformed or stray ones do not', () => {
  const observed = vi.fn()
  fake = installFakeChrome()
  startBackground({ onPageRequest: observed })
  fake.connect(monitorPortName(5))
  const observation = {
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
  fromBridge(5, { ...observation, extra: true })
  fromBridge(6, observation)
  fromBridge(5, observation)
  expect(observed.mock.calls).toEqual([[5, observation]])
})
