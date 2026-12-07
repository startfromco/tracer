// @vitest-environment node
// A service worker has no DOM; node also gives IndexedDB a Blob it can clone.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { ConsoleEntry } from '../domain/console'
import { monitorPortName } from '../domain/messages'
import type { Recording } from '../domain/recording'
import bridgePath from '../page/bridge.ts?script'
import pageHookPath from '../page/page-hook.ts?script'
import {
  getCapturedRequest,
  getRecording,
  listRecordings,
  listSnapshots,
  putCapturedRequest,
  putRecording,
} from '../storage/db'
import { EXTENSION_ID, FAKE_PNG, type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { startBackground } from './background'

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  startBackground()
})

let nextRequestId = 0

const request = (tabId: number, url: string, method = 'GET') =>
  ({
    requestId: String(++nextRequestId),
    tabId,
    url,
    method,
    // Not a type the page-hook reports, so no test waits for a page observation.
    type: 'other',
    timeStamp: 1000,
  }) as chrome.webRequest.OnBeforeRequestDetails

/** Sends `details` through Chrome's events for a request that completes with 204. */
function observe(details: chrome.webRequest.OnBeforeRequestDetails) {
  const { webRequest } = fake.chrome
  webRequest.onBeforeRequest.dispatch(details)
  webRequest.onSendHeaders.dispatch({ ...details, requestHeaders: [] })
  webRequest.onCompleted.dispatch({
    ...details,
    statusCode: 204,
    statusLine: 'HTTP/1.1 204 No Content',
    responseHeaders: [],
  })
}

/** The REQUEST_CAPTURED messages the panel end of `port` has received. */
const captured = (panel: FakePort) =>
  panel.peer.sent.filter((message) => (message as { type: string }).type === 'REQUEST_CAPTURED')

/** Waits until the panel end of `port` has received `count` REQUEST_CAPTURED messages in all. */
const announced = (panel: FakePort, count: number) =>
  vi.waitFor(() => {
    expect(captured(panel)).toHaveLength(count)
    return captured(panel)
  })

/** The In-flight Requests the panel end of `port` knows of, replayed from every in-flight message it received. */
const inFlight = (panel: FakePort) => {
  let requests: CapturedRequest[] | undefined
  for (const message of panel.peer.sent as { type: string }[]) {
    if (message.type === 'IN_FLIGHT_CHANGED')
      requests = (message as unknown as { requests: CapturedRequest[] }).requests
    else if (message.type === 'IN_FLIGHT_UPSERTED') {
      const { request } = message as unknown as { request: CapturedRequest }
      requests = [...(requests ?? []).filter(({ id }) => id !== request.id), request]
    } else if (message.type === 'IN_FLIGHT_REMOVED') {
      const { id } = message as unknown as { id: string }
      requests = (requests ?? []).filter((request) => request.id !== id)
    }
  }
  return requests
}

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

const WEB_REQUEST_EVENTS = [
  ['onBeforeRequest', ['requestBody']],
  ['onSendHeaders', ['requestHeaders', 'extraHeaders']],
  ['onCompleted', ['responseHeaders', 'extraHeaders']],
  ['onErrorOccurred', undefined],
] as const

test.each(WEB_REQUEST_EVENTS)(
  '%s is observed for every URL and type only while a panel is connected',
  (event, extraInfo) => {
    const target = fake.chrome.webRequest[event]
    const addListener = vi.spyOn(target, 'addListener')
    expect(target.hasListeners()).toBe(false)
    const first = fake.connect(monitorPortName(1))
    const second = fake.connect(monitorPortName(2))
    expect(target.hasListeners()).toBe(true)
    expect(addListener).toHaveBeenCalledTimes(1)
    expect(addListener.mock.calls[0].slice(1)).toEqual(
      extraInfo ? [{ urls: ['<all_urls>'] }, extraInfo] : [{ urls: ['<all_urls>'] }],
    )
    first.disconnect()
    expect(target.hasListeners()).toBe(true)
    second.disconnect()
    expect(target.hasListeners()).toBe(false)
  },
)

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

test('a completed request is saved with its type, headers and status', async () => {
  await savePattern('b/ss')
  const port = fake.connect(monitorPortName(5))
  const details = { ...request(5, 'https://a.com/b/ss/x', 'PUT'), type: 'image' as const }
  const { webRequest } = fake.chrome
  webRequest.onBeforeRequest.dispatch(details)
  webRequest.onSendHeaders.dispatch({
    ...details,
    requestHeaders: [{ name: 'Cookie', value: 's=1' }],
  })
  expect(captured(port)).toEqual([])
  webRequest.onCompleted.dispatch({
    ...details,
    statusCode: 200,
    statusLine: 'HTTP/1.1 200 OK',
    responseHeaders: [{ name: 'Set-Cookie', value: 's=2' }],
  })
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    method: 'PUT',
    resourceType: 'image',
    requestHeaders: [{ name: 'Cookie', value: 's=1' }],
    statusCode: 200,
    statusLine: 'HTTP/1.1 200 OK',
    responseHeaders: [{ name: 'Set-Cookie', value: 's=2' }],
  })
})

test('a failed request is saved with its error', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  const details = request(5, 'https://a.com/g/collect')
  fake.chrome.webRequest.onBeforeRequest.dispatch(details)
  fake.chrome.webRequest.onErrorOccurred.dispatch({
    ...details,
    error: 'net::ERR_BLOCKED_BY_CLIENT',
  })
  const [message] = await announced(port, 1)
  const saved = await getCapturedRequest((message as { id: string }).id)
  expect(saved).toMatchObject({ error: 'net::ERR_BLOCKED_BY_CLIENT' })
  expect(saved).not.toHaveProperty('statusCode')
})

test('a saved request is announced to the panels of every monitored tab', async () => {
  await savePattern('g/collect')
  const own = fake.connect(monitorPortName(5))
  const other = fake.connect(monitorPortName(6))
  observe(request(5, 'https://a.com/g/collect'))
  const [message] = await announced(own, 1)
  expect(await announced(other, 1)).toEqual([message])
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
  // The script queue is promises over the fake's async calls; nothing later goes through it to wait on.
  await new Promise((resolve) => setImmediate(resolve))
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
  await vi.waitFor(() =>
    expect(fake.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
      type: 'TAB_MONITORING_STARTED',
    }),
  )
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

const pageObservation = {
  type: 'PAGE_REQUEST_OBSERVED',
  hookId: 'h1',
  via: 'fetch',
  method: 'POST',
  url: 'https://a.com/g/collect',
  requestHeaders: { 'content-type': 'text/plain' },
  requestBody: 'en=page_view',
  sentAt: 1000,
  sourceUrl: 'https://a.com/',
  response: {
    status: 200,
    statusText: 'OK',
    headers: {},
    body: '{"ok":true}',
    bodyTruncated: false,
  },
}

test('a fetch seen by both channels is saved once, with the real Cookie and the response body', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  const details = {
    ...request(5, 'https://a.com/g/collect', 'POST'),
    type: 'xmlhttprequest' as const,
  }
  const { webRequest } = fake.chrome
  webRequest.onBeforeRequest.dispatch(details)
  webRequest.onSendHeaders.dispatch({
    ...details,
    requestHeaders: [{ name: 'Cookie', value: 's=1' }],
  })
  webRequest.onCompleted.dispatch({
    ...details,
    statusCode: 200,
    statusLine: 'HTTP/1.1 200 OK',
    responseHeaders: [],
  })
  // Saves are announced in order, so had webRequest alone saved it, that record would be announced first.
  fromBridge(5, pageObservation)
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    requestBody: 'en=page_view',
    requestHeaders: [{ name: 'Cookie', value: 's=1' }],
    statusCode: 200,
    responseBody: '{"ok":true}',
  })
  // A later request down the same path: once it is announced, a second save would have been too.
  observe(request(5, 'https://a.com/g/collect?after'))
  const [, after] = await announced(port, 2)
  expect(await getCapturedRequest((after as { id: string }).id)).toMatchObject({
    url: 'https://a.com/g/collect?after',
  })
})

test('malformed, stray or unmatched page observations are not captured', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fromBridge(5, { ...pageObservation, extra: true })
  fromBridge(6, pageObservation)
  fromBridge(5, { ...pageObservation, url: 'https://a.com/other' })
  fromBridge(5, { ...pageObservation, url: 'https://a.com/g/collect?kept' })
  vi.advanceTimersByTime(10_000)
  vi.useRealTimers()
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    url: 'https://a.com/g/collect?kept',
    responseBody: '{"ok":true}',
  })
})

test('a deleted pattern stops capture at once', async () => {
  await chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect', 'b/ss'] } })
  const port = fake.connect(monitorPortName(5))
  await savePattern('b/ss')
  observe(request(5, 'https://a.com/g/collect?deleted'))
  observe(request(5, 'https://a.com/b/ss?kept'))
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    url: 'https://a.com/b/ss?kept',
    matchedPattern: 'b/ss',
  })
})

async function savedBody(requestBody: chrome.webRequest.OnBeforeRequestDetails['requestBody']) {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  observe({ ...request(5, 'https://a.com/g/collect', 'POST'), requestBody })
  const [message] = await announced(port, 1)
  return (await getCapturedRequest((message as { id: string }).id))?.requestBody
}

test('a form body is saved URL-encoded', async () => {
  expect(await savedBody({ formData: { en: ['page view'], ep: ['a', 'b&c'] } })).toBe(
    'en=page+view&ep=a&ep=b%26c',
  )
})

test('a raw body is saved as UTF-8 text joined across parts', async () => {
  const bytes = (text: string) => ({ bytes: new TextEncoder().encode(text).buffer })
  expect(await savedBody({ raw: [bytes('{"name":"é'), { file: '/tmp/x' }, bytes('"}')] })).toBe(
    '{"name":"é"}',
  )
})

test('a raw body is cut to its first 256 KB', async () => {
  const body = 'a'.repeat(256 * 1024 + 10)
  expect(await savedBody({ raw: [{ bytes: new TextEncoder().encode(body).buffer }] })).toBe(
    'a'.repeat(256 * 1024),
  )
})

test('a request without a body saves none', async () => {
  expect(await savedBody(undefined)).toBeUndefined()
})

test('a matching request with no query and no body is still saved', async () => {
  await savePattern('a.com/ping')
  const port = fake.connect(monitorPortName(5))
  observe(request(5, 'https://a.com/ping'))
  const [message] = await announced(port, 1)
  const saved = await getCapturedRequest((message as { id: string }).id)
  expect(saved).toMatchObject({ query: '' })
  expect(saved?.requestBody).toBeUndefined()
})

const xhr = (tabId: number, url: string) => ({
  ...request(tabId, url, 'POST'),
  type: 'xmlhttprequest' as const,
})

test('a matching request is broadcast in flight to its tab, never saved, then completes under the same id', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  const other = fake.connect(monitorPortName(6))
  const details = xhr(5, 'https://a.com/g/collect?v=2')
  fake.chrome.webRequest.onBeforeRequest.dispatch(details)
  const [pending] = inFlight(port) ?? []
  expect(pending).toMatchObject({ tabId: 5, url: 'https://a.com/g/collect?v=2' })
  expect(inFlight(other)).toBeUndefined()
  // Saves are announced in order, so this later request's announcement means none came before it.
  observe(request(5, 'https://a.com/g/collect?later'))
  const [later] = await announced(port, 1)
  expect(await getCapturedRequest((later as { id: string }).id)).toMatchObject({
    url: 'https://a.com/g/collect?later',
  })
  expect(await getCapturedRequest(pending.id)).toBeUndefined()

  const late = fake.connect(monitorPortName(5))
  late.postMessage({ type: 'LIST_IN_FLIGHT' })
  expect(late.peer.sent).toEqual([{ type: 'IN_FLIGHT_CHANGED', requests: [pending] }])

  fake.chrome.webRequest.onCompleted.dispatch({ ...details, statusCode: 204, responseHeaders: [] })
  fromBridge(5, { ...pageObservation, url: 'https://a.com/g/collect?v=2' })
  const [, message] = await announced(port, 2)
  expect(message).toEqual({ type: 'REQUEST_CAPTURED', id: pending.id })
  // The saved record is announced before the in-flight one goes, so the panel can swap it in place.
  expect(port.peer.sent.slice(-2)).toEqual([message, { type: 'IN_FLIGHT_REMOVED', id: pending.id }])
})

test('an in-flight change sends one request, not the list', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  port.postMessage({ type: 'LIST_IN_FLIGHT' })
  fake.chrome.webRequest.onBeforeRequest.dispatch(xhr(5, 'https://a.com/g/collect?one'))
  fake.chrome.webRequest.onBeforeRequest.dispatch(xhr(5, 'https://a.com/g/collect?two'))
  expect(inFlight(port)).toHaveLength(2)
  const sent = port.peer.sent as { type: string }[]
  expect(sent.filter(({ type }) => type === 'IN_FLIGHT_CHANGED')).toEqual([
    { type: 'IN_FLIGHT_CHANGED', requests: [] },
  ])
  expect(sent.filter(({ type }) => type === 'IN_FLIGHT_UPSERTED').at(-1)).toEqual({
    type: 'IN_FLIGHT_UPSERTED',
    request: expect.objectContaining({ url: 'https://a.com/g/collect?two' }),
  })
})

test('an in-flight request is dropped, and not saved, once its pattern stops matching', async () => {
  await chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect', 'b/ss'] } })
  const port = fake.connect(monitorPortName(5))
  const details = xhr(5, 'https://a.com/g/collect')
  fake.chrome.webRequest.onBeforeRequest.dispatch(details)
  fake.chrome.webRequest.onBeforeRequest.dispatch(xhr(5, 'https://a.com/b/ss'))
  expect(inFlight(port)).toHaveLength(2)
  await savePattern('b/ss')
  expect(inFlight(port)).toEqual([expect.objectContaining({ url: 'https://a.com/b/ss' })])
  fake.chrome.webRequest.onErrorOccurred.dispatch({ ...details, error: 'net::ERR_ABORTED' })
  // Saves are announced in order, so only this later request's announcement means the first was dropped.
  observe(request(5, 'https://a.com/b/ss?later'))
  const [later] = await announced(port, 1)
  expect(await getCapturedRequest((later as { id: string }).id)).toMatchObject({
    url: 'https://a.com/b/ss?later',
  })
})

test('an in-flight request is dropped when saving it fails', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  })
  const details = request(5, 'https://a.com/g/collect')
  fake.chrome.webRequest.onBeforeRequest.dispatch(details)
  expect(inFlight(port)).toHaveLength(1)
  fake.chrome.webRequest.onErrorOccurred.dispatch({ ...details, error: 'net::ERR_FAILED' })
  await vi.waitFor(() => expect(inFlight(port)).toEqual([]))
  expect(captured(port)).toEqual([])
  expect(error).toHaveBeenCalled()
})

test('an in-flight request not completed within 15 s is dropped', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  // A save that never finishes keeps the request in flight past the capture timeout.
  vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest)
  fake.chrome.webRequest.onBeforeRequest.dispatch(xhr(5, 'https://a.com/g/collect'))
  vi.advanceTimersByTime(14_999)
  expect(inFlight(port)).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(inFlight(port)).toEqual([])
  vi.useRealTimers()
})

test('a request is saved with the origin of the page that sent it', async () => {
  await savePattern('g/collect')
  const port = fake.connect(monitorPortName(5))
  observe({ ...request(5, 'https://t.example/g/collect'), initiator: 'https://shop.example.com' })
  const [message] = await announced(port, 1)
  expect(await getCapturedRequest((message as { id: string }).id)).toMatchObject({
    initiator: 'https://shop.example.com',
  })
})

describe('Page Visits', () => {
  const PAGE_TRACKER = 'page-tracker'
  const at = (url: string, ms: number) => ({ type: 'ROUTE_CHANGED', url, at: ms })

  /** Sends a top-level navigation of `tabId` to `url` at `timeStamp`. */
  const navigate = (tabId: number, url: string, timeStamp: number) =>
    fake.chrome.webRequest.onBeforeRequest.dispatch({
      ...request(tabId, url),
      type: 'main_frame',
      frameId: 0,
      timeStamp,
    })

  /** A Route change reported by the bridge in `frameId` of `tabId`. */
  const routeChanged = (tabId: number, message: unknown, frameId = 0) =>
    fake.chrome.runtime.onMessage.dispatch(
      message,
      { id: EXTENSION_ID, url: 'https://a.com/', tab: { id: tabId }, frameId },
      vi.fn(),
    )

  /** Captures a matching request sent at `sentAt` and returns its saved `page`. */
  async function pageOf(panel: FakePort, sentAt: number, frameId = 0) {
    const count = captured(panel).length
    observe({ ...request(5, `https://a.com/g/collect?n=${sentAt}`), timeStamp: sentAt, frameId })
    const message = (await announced(panel, count + 1)).at(-1) as { id: string }
    return (await getCapturedRequest(message.id))?.page
  }

  const landings = async () =>
    (await chrome.storage.session.get(PAGE_TRACKER))[PAGE_TRACKER] as
      | { tabId: number; url: string; at: number; visitId: string }[]
      | undefined

  let panel: FakePort
  beforeEach(async () => {
    await savePattern('g/collect')
    panel = fake.connect(monitorPortName(5))
  })

  test('a request is saved with the Page Visit its tab navigated to before its Sent Time', async () => {
    navigate(5, 'https://a.com/home', 100)
    expect(await pageOf(panel, 200)).toEqual({
      visitId: expect.any(String),
      url: 'https://a.com/home',
    })
  })

  test('a Route change starts a new Page Visit for requests sent after it', async () => {
    navigate(5, 'https://a.com/home', 100)
    routeChanged(5, at('https://a.com/cart', 300))
    const before = await pageOf(panel, 200)
    const after = await pageOf(panel, 400)
    expect(after?.url).toBe('https://a.com/cart')
    expect(after?.visitId).not.toBe(before?.visitId)
  })

  test('a reload or query change stays in the same Page Visit', async () => {
    navigate(5, 'https://a.com/home', 100)
    routeChanged(5, at('https://a.com/home?tab=2', 200))
    navigate(5, 'https://a.com/home?tab=2', 300)
    const first = await pageOf(panel, 150)
    const last = await pageOf(panel, 400)
    expect(last).toEqual({ visitId: first?.visitId, url: 'https://a.com/home?tab=2' })
  })

  test('an iframe request is saved with the top-level Page Visit', async () => {
    navigate(5, 'https://a.com/home', 100)
    expect((await pageOf(panel, 200, 3))?.url).toBe('https://a.com/home')
  })

  test('iframe navigations, iframe Route changes and malformed or unmonitored ones are ignored', async () => {
    navigate(5, 'https://a.com/home', 100)
    fake.chrome.webRequest.onBeforeRequest.dispatch({
      ...request(5, 'https://ads.com/frame'),
      type: 'sub_frame',
      frameId: 3,
      timeStamp: 110,
    })
    routeChanged(5, at('https://ads.com/frame#x', 120), 3)
    routeChanged(5, { ...at('https://a.com/x', 130), extra: 1 })
    routeChanged(5, at('x'.repeat(8 * 1024 + 1), 140))
    routeChanged(6, at('https://a.com/other-tab', 150))
    navigate(6, 'https://a.com/other-tab', 150)
    expect((await pageOf(panel, 200))?.url).toBe('https://a.com/home')
    expect((await landings())?.map(({ tabId, url }) => [tabId, url])).toEqual([
      [5, 'https://a.com/home'],
    ])
  })

  test('landings are kept in session storage and survive a service-worker restart', async () => {
    navigate(5, 'https://a.com/home', 100)
    await vi.waitFor(async () =>
      expect(await landings()).toEqual([
        { tabId: 5, url: 'https://a.com/home', at: 100, visitId: expect.any(String) },
      ]),
    )
    const saved = await landings()
    fake = installFakeChrome()
    await chrome.storage.session.set({ [PAGE_TRACKER]: saved })
    startBackground()
    await savePattern('g/collect')
    const restarted = fake.connect(monitorPortName(5))
    expect(await pageOf(restarted, 200)).toEqual({
      visitId: saved?.[0].visitId,
      url: 'https://a.com/home',
    })
  })

  test('a tab’s landings are dropped when it stops being monitored', async () => {
    const other = fake.connect(monitorPortName(6))
    navigate(5, 'https://a.com/home', 100)
    navigate(6, 'https://b.com/', 100)
    panel.disconnect()
    await vi.waitFor(async () => expect((await landings())?.map(({ tabId }) => tabId)).toEqual([6]))
    other.disconnect()
  })
})

const stored = (id: string, recordingId?: string): CapturedRequest => ({
  id,
  tabId: 1,
  method: 'GET',
  url: `https://a.com/${id}`,
  query: '',
  sentAt: 1000,
  matchedPattern: 'a.com',
  resourceType: 'other',
  ...(recordingId ? { recordingId } : {}),
})

test('DELETE_CAPTURED_REQUESTS deletes only requests outside a Recording and tells every panel', async () => {
  await putCapturedRequest(stored('loose'))
  await putCapturedRequest(stored('kept', 'rec'))
  const panel = fake.connect(monitorPortName(1))
  const other = fake.connect(monitorPortName(2))
  panel.postMessage({ type: 'DELETE_CAPTURED_REQUESTS' })
  const deleted = { type: 'REQUESTS_DELETED', ids: ['loose'] }
  await vi.waitFor(() => expect(other.peer.sent).toContainEqual(deleted))
  expect(panel.peer.sent).toContainEqual(deleted)
  expect(await getCapturedRequest('loose')).toBeUndefined()
  expect(await getCapturedRequest('kept')).toBeDefined()
})

test('a failed delete tells only the asking panel', async () => {
  const panel = fake.connect(monitorPortName(1))
  const other = fake.connect(monitorPortName(2))
  globalThis.indexedDB = {
    open: () => {
      throw new Error('broken')
    },
  } as unknown as IDBFactory
  panel.postMessage({ type: 'DELETE_CAPTURED_REQUESTS' })
  await vi.waitFor(() => expect(panel.peer.sent).toContainEqual({ type: 'DELETE_FAILED' }))
  expect(other.peer.sent).not.toContainEqual({ type: 'DELETE_FAILED' })
})

describe('SAVE_MANUAL_PASTE', () => {
  const replies = (panel: FakePort) =>
    panel.peer.sent.filter((message) =>
      (message as { type: string }).type.startsWith('MANUAL_PASTE_'),
    )

  test('saves the paste as a manual Captured Request of the panel tab and announces it', async () => {
    const port = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    port.postMessage({ type: 'SAVE_MANUAL_PASTE', text: 'en=page_view&cid=1' })
    const [reply] = await vi.waitFor(() => {
      expect(replies(port)).toHaveLength(1)
      return replies(port) as { type: string; id: string }[]
    })
    expect(reply).toEqual({ type: 'MANUAL_PASTE_SAVED', id: expect.any(String) })
    expect(await getCapturedRequest(reply.id)).toMatchObject({
      tabId: 5,
      source: 'manual',
      method: 'MANUAL',
      requestBody: 'en=page_view&cid=1',
    })
    // Announced to every panel, before the reply, so the panel lists it before selecting it.
    expect(captured(other)).toEqual([{ type: 'REQUEST_CAPTURED', id: reply.id }])
    expect(port.peer.sent.slice(-2)).toEqual([{ type: 'REQUEST_CAPTURED', id: reply.id }, reply])
  })

  test.each([
    { type: 'SAVE_MANUAL_PASTE', text: '  \n ' },
    { type: 'SAVE_MANUAL_PASTE', text: 5 },
    { type: 'SAVE_MANUAL_PASTE' },
  ])('ignores a malformed or empty paste: %j', async (message) => {
    const port = fake.connect(monitorPortName(5))
    port.postMessage(message)
    // Messages are handled in order, so a valid paste's reply means the malformed one was ignored.
    port.postMessage({ type: 'SAVE_MANUAL_PASTE', text: 'en=x' })
    const [reply] = await vi.waitFor(() => {
      expect(replies(port)).toHaveLength(1)
      return replies(port) as { type: string; id: string }[]
    })
    expect(await getCapturedRequest(reply.id)).toMatchObject({ requestBody: 'en=x' })
    expect(port.peer.sent).toEqual([{ type: 'REQUEST_CAPTURED', id: reply.id }, reply])
  })

  test('a panel that closes during the save gets no reply', async () => {
    const port = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    port.postMessage({ type: 'SAVE_MANUAL_PASTE', text: 'en=x' })
    port.disconnect()
    // The other panel hearing about the save proves the write and the reply step ran.
    await announced(other, 1)
    expect(replies(port)).toEqual([])
  })

  test('a storage failure is reported back to the panel', async () => {
    globalThis.indexedDB = {
      open: () => {
        throw new Error('quota')
      },
    } as unknown as IDBFactory
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const port = fake.connect(monitorPortName(5))
    port.postMessage({ type: 'SAVE_MANUAL_PASTE', text: 'en=x' })
    await vi.waitFor(() => expect(replies(port)).toEqual([{ type: 'MANUAL_PASTE_FAILED' }]))
    expect(captured(port)).toEqual([])
  })
})

describe('Recordings', () => {
  afterEach(() => vi.restoreAllMocks())
  const START = { type: 'START_RECORDING' }
  const STOP = { type: 'STOP_RECORDING' }
  const changes = (panel: FakePort) =>
    panel.peer.sent.filter((message) => (message as { type: string }).type === 'RECORDING_CHANGED')
  const failures = (panel: FakePort) =>
    panel.peer.sent.filter((message) => (message as { type: string }).type === 'RECORDING_FAILED')
  /** Sends `command` at `now` and waits for the background's answer to the asking panel. */
  async function command(panel: FakePort, message: unknown, now = 10_000) {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const before = changes(panel).length + failures(panel).length
    panel.postMessage(message)
    await vi.waitFor(() => expect(changes(panel).length + failures(panel).length).toBe(before + 1))
    // A FOCUS_MODE_ENGAGED may follow the answer.
    return [...changes(panel), ...failures(panel)]
      .sort((a, b) => panel.peer.sent.indexOf(a) - panel.peer.sent.indexOf(b))
      .at(-1) as { type: string; id: string }
  }

  test('Start writes an active Recording named after the tab and tells every panel', async () => {
    const startedAt = new Date(2026, 9, 30, 14, 5).getTime()
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const changed = await command(panel, START, startedAt)
    expect(changed).toEqual({ type: 'RECORDING_CHANGED', id: expect.any(String) })
    expect(changes(other)).toEqual([changed])
    expect(fake.chrome.tabs.get).toHaveBeenCalledWith(5)
    expect(await getRecording(changed.id)).toEqual({
      id: changed.id,
      tabId: 5,
      url: 'https://shop.example.com/cart',
      name: 'shop.example.com – 30 Oct 2026, 14:05',
      startedAt,
    })
  })

  test('Stop sets the stop time and tells every panel', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    expect(await command(panel, STOP, 2000)).toEqual({ type: 'RECORDING_CHANGED', id })
    expect(changes(other)).toHaveLength(2)
    expect(await getRecording(id)).toMatchObject({ startedAt: 1000, stoppedAt: 2000 })
  })

  test('a tab has at most one active Recording; other tabs can overlap', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    await command(panel, START)
    expect(await command(panel, START)).toEqual({
      type: 'RECORDING_FAILED',
      command: 'START_RECORDING',
    })
    expect(await command(other, START)).toMatchObject({ type: 'RECORDING_CHANGED' })
    expect(await listRecordings()).toHaveLength(2)
  })

  test('two Starts sent together make one Recording', async () => {
    const panel = fake.connect(monitorPortName(5))
    panel.postMessage(START)
    panel.postMessage(START)
    await vi.waitFor(() => expect(changes(panel).length + failures(panel).length).toBe(2))
    expect(failures(panel)).toEqual([{ type: 'RECORDING_FAILED', command: 'START_RECORDING' }])
    expect(await listRecordings()).toHaveLength(1)
  })

  test('a Stop sent during a Start stops that Recording', async () => {
    const panel = fake.connect(monitorPortName(5))
    panel.postMessage(START)
    panel.postMessage(STOP)
    await vi.waitFor(() => expect(changes(panel)).toHaveLength(2))
    expect(failures(panel)).toEqual([])
    const all = await listRecordings()
    expect(all).toHaveLength(1)
    expect(all[0].stoppedAt).toBeDefined()
  })

  test('a panel that closes during a Start leaves no active Recording', async () => {
    const panel = fake.connect(monitorPortName(5))
    panel.postMessage(START)
    panel.disconnect()
    await vi.waitFor(async () => {
      const all = await listRecordings()
      expect(all).toHaveLength(1)
      expect(all[0].stoppedAt).toBeDefined()
    })
  })

  test('Stop with no active Recording fails', async () => {
    const panel = fake.connect(monitorPortName(5))
    expect(await command(panel, STOP)).toEqual({
      type: 'RECORDING_FAILED',
      command: 'STOP_RECORDING',
    })
  })

  test.each(['chrome://extensions/', 'https://chromewebstore.google.com/detail/x', undefined])(
    'Start fails on a page Tracer cannot record: %s',
    async (url) => {
      fake.chrome.tabs.get.mockResolvedValue({ id: 5, url } as chrome.tabs.Tab)
      const panel = fake.connect(monitorPortName(5))
      expect(await command(panel, START)).toEqual({
        type: 'RECORDING_FAILED',
        command: 'START_RECORDING',
      })
      expect(await listRecordings()).toEqual([])
    },
  )

  test('Start fails when the tab cannot be read', async () => {
    fake.chrome.tabs.get.mockRejectedValue(new Error('No tab with id: 5'))
    const panel = fake.connect(monitorPortName(5))
    expect(await command(panel, START)).toMatchObject({ type: 'RECORDING_FAILED' })
  })

  test('a port from a content script cannot start a Recording', async () => {
    const port = fake.connect(monitorPortName(5), {
      id: EXTENSION_ID,
      url: 'https://a.com/',
      tab: { id: 5 } as chrome.tabs.Tab,
    })
    port.postMessage(START)
    // Commands run in order: had that Start worked, this one would fail as a second on tab 5.
    const panel = fake.connect(monitorPortName(5))
    expect(await command(panel, START)).toMatchObject({ type: 'RECORDING_CHANGED' })
    expect(await listRecordings()).toHaveLength(1)
  })

  test('closing the panel stops its tab’s active Recording and tells every panel', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    vi.spyOn(Date, 'now').mockReturnValue(3000)
    panel.disconnect()
    await vi.waitFor(() => expect(changes(other)).toHaveLength(2))
    expect(changes(other)[1]).toEqual({ type: 'RECORDING_CHANGED', id })
    expect(await getRecording(id)).toMatchObject({ stoppedAt: 3000 })
  })

  test('closing the tab stops its active Recording and tells every panel', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    vi.spyOn(Date, 'now').mockReturnValue(3000)
    fake.chrome.tabs.onRemoved.dispatch(5, { windowId: 1, isWindowClosing: false })
    await vi.waitFor(() => expect(changes(other)).toHaveLength(2))
    expect(changes(other)[1]).toEqual({ type: 'RECORDING_CHANGED', id })
    expect(await getRecording(id)).toMatchObject({ stoppedAt: 3000 })
  })

  test('Delete removes a stopped Recording with its requests and tells every panel', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    await command(panel, STOP, 2000)
    await putCapturedRequest(stored('in-it', id))
    panel.postMessage({ type: 'DELETE_RECORDING', id })
    await vi.waitFor(() => expect(changes(other)).toHaveLength(3))
    expect(changes(other)[2]).toEqual({ type: 'RECORDING_CHANGED', id })
    expect(await getRecording(id)).toBeUndefined()
    expect(await getCapturedRequest('in-it')).toBeUndefined()
  })

  test('deleting an active Recording fails for the asking panel only and keeps it', async () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    panel.postMessage({ type: 'DELETE_RECORDING', id })
    const failed = { type: 'DELETE_FAILED', recordingId: id }
    await vi.waitFor(() => expect(panel.peer.sent).toContainEqual(failed))
    expect(other.peer.sent).not.toContainEqual(failed)
    expect(await getRecording(id)).toBeDefined()
  })

  const sentAt = (timeStamp: number) => ({
    ...request(5, `https://a.com/g/collect?t=${timeStamp}`),
    timeStamp,
  })
  /** Waits for `count` announcements, then gives each saved request's tab, Sent Time and Recording. */
  const saved = async (panel: FakePort, count: number) =>
    (
      await Promise.all(
        (
          await announced(panel, count)
        ).map((message) => getCapturedRequest((message as { id: string }).id)),
      )
    )
      .map((saved) => [saved?.tabId, saved?.sentAt, saved?.recordingId])
      .sort((a, b) => Number(a[0]) - Number(b[0]) || Number(a[1]) - Number(b[1]))

  test('requests from the tab sent between Start and Stop inclusive are tagged with the Recording', async () => {
    await savePattern('g/collect')
    const panel = fake.connect(monitorPortName(5))
    fake.connect(monitorPortName(6))
    const { id } = await command(panel, START, 1000)
    for (const at of [999, 1000, 1500]) observe(sentAt(at))
    observe({ ...sentAt(1500), tabId: 6 })
    await announced(panel, 4)
    await command(panel, STOP, 2000)
    for (const at of [2000, 2001]) observe(sentAt(at))
    expect(await saved(panel, 6)).toEqual([
      [5, 999, undefined],
      [5, 1000, id],
      [5, 1500, id],
      [5, 2000, id],
      [5, 2001, undefined],
      [6, 1500, undefined],
    ])
  })

  test('a request sent before Stop that completes afterwards stays in the Recording', async () => {
    await savePattern('g/collect')
    const panel = fake.connect(monitorPortName(5))
    const { id } = await command(panel, START, 1000)
    const late = sentAt(1999)
    fake.chrome.webRequest.onBeforeRequest.dispatch(late)
    await command(panel, STOP, 2000)
    fake.chrome.webRequest.onCompleted.dispatch({ ...late, statusCode: 204, responseHeaders: [] })
    expect(await saved(panel, 1)).toEqual([[5, 1999, id]])
  })

  test('an in-flight request during a Recording carries its id', async () => {
    await savePattern('g/collect')
    const panel = fake.connect(monitorPortName(5))
    const { id } = await command(panel, START, 1000)
    fake.chrome.webRequest.onBeforeRequest.dispatch(xhr(5, 'https://a.com/g/collect?v=2'))
    expect(inFlight(panel)).toEqual([expect.objectContaining({ recordingId: id })])
  })

  describe('Focus Mode', () => {
    const focusModeOn = (focusModeExcludedExtensionIds: string[] = []) =>
      chrome.storage.local.set({
        recordingSettings: { focusMode: true, focusModeExcludedExtensionIds },
      })
    const extension = (id: string, info: Partial<chrome.management.ExtensionInfo> = {}) =>
      ({
        id,
        name: `Extension ${id}`,
        type: 'extension',
        enabled: true,
        mayDisable: true,
        ...info,
      }) as chrome.management.ExtensionInfo
    const storedState = async () => (await chrome.storage.local.get('focusMode')).focusMode
    const disabledIds = () =>
      fake.chrome.management.setEnabled.mock.calls
        .filter(([, enabled]) => !enabled)
        .map(([id]) => id)
    const BLOCK = { primaryPattern: '<all_urls>', setting: 'block' }

    test('Start disables every enabled extension it may, except Tracer and excluded ones, and blocks notifications', async () => {
      await focusModeOn(['kept'])
      fake.chrome.management.getAll.mockResolvedValue([
        extension('a'),
        extension(EXTENSION_ID),
        extension('kept'),
        extension('off', { enabled: false }),
        extension('policy', { mayDisable: false }),
        extension('app', { type: 'hosted_app' }),
        extension('b'),
      ])
      const panel = fake.connect(monitorPortName(5))
      await command(panel, START)
      await vi.waitFor(() =>
        expect(fake.chrome.contentSettings.notifications.set).toHaveBeenCalledWith(BLOCK),
      )
      await vi.waitFor(() => expect(disabledIds()).toEqual(['a', 'b']))
      expect(await storedState()).toEqual({
        disabledExtensionIds: ['a', 'b'],
        notificationsBlocked: true,
      })
    })

    test('the state is saved before each change', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue([extension('a'), extension('b')])
      const seen: unknown[] = []
      fake.chrome.contentSettings.notifications.set.mockImplementation(async () => {
        seen.push(await storedState())
      })
      fake.chrome.management.setEnabled.mockImplementation(async () => {
        seen.push(await storedState())
      })
      await command(fake.connect(monitorPortName(5)), START)
      await vi.waitFor(() => expect(seen).toHaveLength(3))
      expect(seen).toEqual([
        { disabledExtensionIds: [], notificationsBlocked: true },
        { disabledExtensionIds: ['a'], notificationsBlocked: true },
        { disabledExtensionIds: ['a', 'b'], notificationsBlocked: true },
      ])
    })

    const summaries = (panel: FakePort) =>
      panel.peer.sent.filter(
        (message) => (message as { type: string }).type === 'FOCUS_MODE_ENGAGED',
      )

    test('the panel that started the Recording is told what Focus Mode turned off', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue([extension('a'), extension('b')])
      const panel = fake.connect(monitorPortName(5))
      const other = fake.connect(monitorPortName(6))
      await command(panel, START)
      await vi.waitFor(() =>
        expect(summaries(panel)).toEqual([
          { type: 'FOCUS_MODE_ENGAGED', disabled: 2, notificationsBlocked: true, failed: [] },
        ]),
      )
      expect(summaries(other)).toEqual([])
    })

    test('what Focus Mode could not change is listed by name and left out of the saved state', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue([extension('a'), extension('b')])
      fake.chrome.management.setEnabled.mockImplementation(async (id) => {
        if (id === 'b') throw new Error('refused')
      })
      fake.chrome.contentSettings.notifications.set.mockRejectedValue(new Error('refused'))
      const panel = fake.connect(monitorPortName(5))
      await command(panel, START)
      await vi.waitFor(() =>
        expect(summaries(panel)).toEqual([
          {
            type: 'FOCUS_MODE_ENGAGED',
            disabled: 1,
            notificationsBlocked: false,
            failed: ['site notifications', 'Extension b'],
          },
        ]),
      )
      expect(await storedState()).toEqual({
        disabledExtensionIds: ['a'],
        notificationsBlocked: false,
      })
    })

    test('a Focus Mode failure does not stop a Recording starting or stopping', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockRejectedValue(new Error('management is gone'))
      const panel = fake.connect(monitorPortName(5))
      const { id } = await command(panel, START, 1000)
      expect(await getRecording(id)).toMatchObject({ startedAt: 1000 })
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('management is gone'))
      expect(await command(panel, STOP, 2000)).toEqual({ type: 'RECORDING_CHANGED', id })
      expect(await getRecording(id)).toMatchObject({ stoppedAt: 2000 })
    })

    test.each([
      ['Focus Mode is off', () => chrome.storage.local.set({ recordingSettings: {} })],
      [
        'its permissions were removed',
        async () => {
          await focusModeOn()
          fake.chrome.permissions.contains.mockResolvedValue(false)
        },
      ],
    ])('nothing is turned off when %s', async (_, setUp) => {
      await setUp()
      fake.chrome.management.getAll.mockResolvedValue([extension('a')])
      const panel = fake.connect(monitorPortName(5))
      await command(panel, START)
      await command(panel, STOP)
      // Engaging runs in order, so this later engage arriving proves the first was skipped.
      await focusModeOn()
      fake.chrome.permissions.contains.mockResolvedValue(true)
      await command(panel, START)
      await vi.waitFor(() => expect(summaries(panel)).toHaveLength(1))
      expect(disabledIds()).toEqual(['a'])
      expect(fake.chrome.contentSettings.notifications.set).toHaveBeenCalledTimes(1)
    })

    /** Waits until the background has put back what Focus Mode saved. */
    const released = () => vi.waitFor(async () => expect(await storedState()).toBeUndefined())

    test('overlapping Recordings engage once and release when the last one stops', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue([extension('a')])
      const panel = fake.connect(monitorPortName(5))
      const other = fake.connect(monitorPortName(6))
      await command(panel, START)
      await vi.waitFor(() => expect(disabledIds()).toEqual(['a']))
      await command(other, START)
      await command(panel, STOP)
      await command(fake.connect(monitorPortName(7)), START)
      await command(other, STOP)
      // Tab 7 is still recording.
      expect(fake.chrome.management.setEnabled).not.toHaveBeenCalledWith('a', true)
      expect(fake.chrome.management.getAll).toHaveBeenCalledTimes(1)
      fake.chrome.tabs.onRemoved.dispatch(7, { windowId: 1, isWindowClosing: false })
      await released()
      expect(fake.chrome.management.setEnabled).toHaveBeenLastCalledWith('a', true)
      expect(fake.chrome.contentSettings.notifications.clear).toHaveBeenCalledWith({})
    })

    test('an id Chrome will not turn back on stays saved; the rest are removed', async () => {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue([extension('a'), extension('stuck')])
      const panel = fake.connect(monitorPortName(5))
      await command(panel, START)
      await vi.waitFor(() => expect(disabledIds()).toEqual(['a', 'stuck']))
      fake.chrome.management.setEnabled.mockImplementation(async (id, enabled) => {
        if (id === 'stuck' && enabled) throw new Error('needs a user gesture')
      })
      await command(panel, STOP)
      await vi.waitFor(async () =>
        expect(await storedState()).toEqual({
          disabledExtensionIds: ['stuck'],
          notificationsBlocked: false,
        }),
      )
      expect(fake.chrome.management.setEnabled).toHaveBeenCalledWith('a', true)
    })

    /** Engages Focus Mode on tab 5 over `ids`, then gives the panel. */
    async function engaged(...ids: string[]) {
      await focusModeOn()
      fake.chrome.management.getAll.mockResolvedValue(ids.map((id) => extension(id)))
      const panel = fake.connect(monitorPortName(5))
      await command(panel, START)
      await vi.waitFor(() => expect(disabledIds()).toEqual(ids))
      return panel
    }

    test('a restore keeps an id Chrome still reports off, and drops one that no longer exists', async () => {
      const panel = await engaged('a', 'quiet', 'gone')
      fake.chrome.management.get.mockImplementation(async (id) => {
        if (id === 'gone') throw new Error('no such extension')
        return { id, enabled: id === 'a' } as chrome.management.ExtensionInfo
      })
      fake.chrome.management.setEnabled.mockImplementation(async (id) => {
        if (id === 'gone') throw new Error('no such extension')
      })
      await command(panel, STOP)
      await vi.waitFor(async () =>
        expect(await storedState()).toEqual({
          disabledExtensionIds: ['quiet'],
          notificationsBlocked: false,
        }),
      )
    })

    const LEFT_OVER = { disabledExtensionIds: ['a'], notificationsBlocked: true }
    /** Starts a fresh worker with LEFT_OVER saved, and `recording` left active when given. */
    async function restartWithLeftOver(recording?: Recording) {
      if (recording) await putRecording(recording)
      fake = installFakeChrome()
      await chrome.storage.local.set({ focusMode: LEFT_OVER })
      startBackground()
    }

    test('a restarted worker with no surviving Recording restores what was left behind', async () => {
      await restartWithLeftOver()
      await released()
      expect(fake.chrome.management.setEnabled).toHaveBeenCalledWith('a', true)
      expect(fake.chrome.contentSettings.notifications.clear).toHaveBeenCalledWith({})
    })

    test('a restarted worker leaves Focus Mode engaged while a Recording survived', async () => {
      await restartWithLeftOver({
        id: 'rec',
        tabId: 5,
        url: 'https://a.com/',
        name: 'a.com',
        startedAt: 1000,
      })
      // Chrome refuses, so every restore attempt shows up as a call.
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      const panel = fake.connect(monitorPortName(5))
      await command(panel, STOP)
      await vi.waitFor(() =>
        expect(fake.chrome.contentSettings.notifications.clear).toHaveBeenCalled(),
      )
      expect(fake.chrome.management.setEnabled).toHaveBeenCalledTimes(1)
      expect(fake.chrome.contentSettings.notifications.clear).toHaveBeenCalledTimes(1)
    })

    test('a panel connecting retries the restore, dropping what the user turned on by hand', async () => {
      const panel = await engaged('a')
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      fake.chrome.contentSettings.notifications.clear.mockRejectedValueOnce(new Error('busy'))
      await command(panel, STOP)
      await vi.waitFor(() =>
        expect(fake.chrome.contentSettings.notifications.clear).toHaveBeenCalled(),
      )
      expect(await storedState()).toEqual(LEFT_OVER)
      fake.chrome.management.get.mockResolvedValue({
        id: 'a',
        enabled: true,
      } as chrome.management.ExtensionInfo)
      fake.connect(monitorPortName(6))
      await released()
    })

    test('a Start during a Pending Restore keeps the pending ids and adds the newly disabled ones', async () => {
      const panel = await engaged('a')
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      await command(panel, STOP)
      await vi.waitFor(async () =>
        expect(await storedState()).toMatchObject({ notificationsBlocked: false }),
      )
      // The user turned 'a' on by hand, but Chrome will not let it be turned off again.
      fake.chrome.management.getAll.mockResolvedValue([extension('a'), extension('b')])
      fake.chrome.management.setEnabled.mockImplementation(async (id) => {
        if (id === 'a') throw new Error('refused')
      })
      await command(panel, START)
      await vi.waitFor(() => expect(summaries(panel)).toHaveLength(2))
      expect(await storedState()).toEqual({
        disabledExtensionIds: ['a', 'b'],
        notificationsBlocked: true,
      })
    })

    const badge = () => fake.chrome.action.setBadgeText.mock.calls.at(-1)?.[0].text

    test('the toolbar badge shows ! while a Pending Restore exists, and clears otherwise', async () => {
      const panel = await engaged('a')
      await vi.waitFor(() => expect(badge()).toBe(''))
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      await command(panel, STOP)
      await vi.waitFor(() => expect(badge()).toBe('!'))
      await command(panel, START)
      await vi.waitFor(() => expect(badge()).toBe(''))
      await command(panel, STOP)
      await vi.waitFor(() => expect(badge()).toBe('!'))
      // The panel's "Leave them off" forgets them through the background.
      panel.postMessage({ type: 'FORGET_PENDING_RESTORE', ids: ['a'] })
      await vi.waitFor(() => expect(badge()).toBe(''))
    })

    test('the panel names the ids it turned on, and the background drops only those, in turn', async () => {
      const panel = await engaged('a', 'b')
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      await command(panel, STOP)
      await vi.waitFor(async () =>
        expect(await storedState()).toEqual({
          disabledExtensionIds: ['a', 'b'],
          notificationsBlocked: false,
        }),
      )
      panel.postMessage({ type: 'FORGET_PENDING_RESTORE', ids: ['a'] })
      await vi.waitFor(async () =>
        expect(await storedState()).toEqual({
          disabledExtensionIds: ['b'],
          notificationsBlocked: false,
        }),
      )
      expect(badge()).toBe('!')
      panel.postMessage({ type: 'FORGET_PENDING_RESTORE', ids: ['b'] })
      await vi.waitFor(async () => expect(await storedState()).toBeUndefined())
      await vi.waitFor(() => expect(badge()).toBe(''))
    })

    test('a restarted worker shows the badge when the restore still fails', async () => {
      fake = installFakeChrome()
      fake.chrome.management.setEnabled.mockRejectedValue(new Error('needs a user gesture'))
      fake.chrome.management.get.mockResolvedValue({
        id: 'a',
        enabled: false,
      } as chrome.management.ExtensionInfo)
      await chrome.storage.local.set({ focusMode: { disabledExtensionIds: ['a'] } })
      startBackground()
      await vi.waitFor(() => expect(badge()).toBe('!'))
    })
  })

  describe('Snapshots', () => {
    const snapshotsOn = (snapshots: boolean) =>
      chrome.storage.local.set({ recordingSettings: { snapshots } })
    const tab5 = { tabId: 5 }
    const saves = (panel: FakePort) =>
      panel.peer.sent.filter(
        (message) => (message as { type: string }).type === 'SNAPSHOT_SAVED',
      ) as { id: string; recordingId: string }[]
    /** Waits without moving fake time, which vi.waitFor would. */
    async function until(done: () => boolean) {
      for (let turns = 0; !done(); turns++) {
        if (turns > 1000) throw new Error('timed out')
        await new Promise((resolve) => setImmediate(resolve))
      }
    }
    /** Sends `message` at `now` and waits for the background's answer. */
    async function send(panel: FakePort, message: unknown, now = 10_000) {
      vi.spyOn(Date, 'now').mockReturnValue(now)
      const before = changes(panel).length
      panel.postMessage(message)
      await until(() => changes(panel).length > before)
      return changes(panel).at(-1) as { id: string }
    }
    /** Waits for `count` SNAPSHOT_SAVED in all, then gives the Recording's Snapshots. */
    async function snapshotsSaved(panel: FakePort, recordingId: string, count: number) {
      await until(() => saves(panel).length >= count)
      expect(saves(panel)).toHaveLength(count)
      return listSnapshots(recordingId)
    }

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => vi.useRealTimers())

    test('with Record Snapshots off, the debugger is never attached', async () => {
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START)
      await send(panel, STOP)
      vi.advanceTimersByTime(10_000)
      expect(fake.chrome.debugger.attach).not.toHaveBeenCalled()
    })

    test('Start attaches the debugger to the tab and Stop detaches it', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START)
      expect(fake.chrome.debugger.attach).toHaveBeenCalledWith(tab5, '1.3')
      await send(panel, STOP)
      expect(fake.chrome.debugger.detach).toHaveBeenCalledWith(tab5)
    })

    test('Start takes a full-page Snapshot once the tab settles, saves it and tells every panel', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const other = fake.connect(monitorPortName(6))
      const { id } = await send(panel, START, 10_000)
      await vi.advanceTimersByTimeAsync(499)
      expect(fake.chrome.debugger.sendCommand).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(fake.chrome.debugger.sendCommand).toHaveBeenCalledWith(
        tab5,
        'Page.captureScreenshot',
        {
          format: 'png',
          fromSurface: true,
          captureBeyondViewport: true,
        },
      )
      const [snapshot] = await snapshotsSaved(panel, id, 1)
      expect(saves(other)).toEqual([{ type: 'SNAPSHOT_SAVED', id: snapshot.id, recordingId: id }])
      expect(snapshot).toMatchObject({
        recordingId: id,
        url: 'https://shop.example.com/cart',
        at: 10_000,
        width: 800,
        height: 2000,
      })
      const png = new Uint8Array(await snapshot.png.arrayBuffer())
      expect(btoa(String.fromCharCode(...png))).toBe(FAKE_PNG)
      expect(snapshot.png.type).toBe('image/png')
    })

    /** The bridge reports every top-level load and Route change of tab 5 this way. */
    const routeChanged = (url: string, at: number, frameId = 0) =>
      fake.chrome.runtime.onMessage.dispatch(
        { type: 'ROUTE_CHANGED', url, at },
        { id: EXTENSION_ID, url, tab: { id: 5 }, frameId },
        vi.fn(),
      )

    test('each top-level load or Route change takes a Snapshot in its Page Visit', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      vi.advanceTimersByTime(500)
      await snapshotsSaved(panel, id, 1)
      vi.spyOn(Date, 'now').mockReturnValue(11_000)
      // The page's clock runs a little ahead of the background's.
      routeChanged('https://shop.example.com/checkout', 11_200)
      routeChanged('https://ads.example.com/frame', 11_000, 3)
      vi.advanceTimersByTime(500)
      const [, checkout] = await snapshotsSaved(panel, id, 2)
      expect(checkout).toMatchObject({
        url: 'https://shop.example.com/checkout',
        at: 11_000,
        page: { visitId: expect.any(String), url: 'https://shop.example.com/checkout' },
      })
    })

    test('a Route change reported more than 60 s off the background clock is ignored', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 100_000)
      vi.advanceTimersByTime(500)
      await snapshotsSaved(panel, id, 1)
      routeChanged('https://shop.example.com/old', 39_999)
      routeChanged('https://shop.example.com/future', 160_001)
      vi.advanceTimersByTime(10_000)
      vi.spyOn(Date, 'now').mockReturnValue(101_000)
      routeChanged('https://shop.example.com/now', 161_000)
      vi.advanceTimersByTime(500)
      expect((await snapshotsSaved(panel, id, 2)).map(({ url }) => url)).toEqual([
        'https://shop.example.com/cart',
        'https://shop.example.com/now',
      ])
    })

    test('a newer Route replaces the Snapshot still waiting for in-flight requests', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      vi.advanceTimersByTime(500)
      await snapshotsSaved(panel, id, 1)
      const slow = request(5, 'https://cdn.example.com/app.js')
      fake.chrome.webRequest.onBeforeRequest.dispatch(slow)
      vi.spyOn(Date, 'now').mockReturnValue(12_000)
      routeChanged('https://shop.example.com/a', 11_000)
      vi.advanceTimersByTime(1000)
      routeChanged('https://shop.example.com/b', 12_000)
      vi.advanceTimersByTime(1000)
      expect(fake.chrome.debugger.sendCommand).toHaveBeenCalledTimes(1)
      fake.chrome.webRequest.onCompleted.dispatch({ ...slow, statusCode: 200 })
      vi.advanceTimersByTime(500)
      const shots = await snapshotsSaved(panel, id, 2)
      expect(shots.map(({ url }) => url)).toEqual([
        'https://shop.example.com/cart',
        'https://shop.example.com/b',
      ])
    })

    test('Stop drops a waiting Snapshot', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START)
      await send(panel, STOP)
      vi.advanceTimersByTime(10_000)
      expect(fake.chrome.debugger.sendCommand).not.toHaveBeenCalled()
    })

    const refuse = (message: string) => new Error(message)

    test('a refused attach is retried after 250, 500 and 750 ms', async () => {
      await snapshotsOn(true)
      const { attach } = fake.chrome.debugger
      for (let i = 0; i < 3; i++) attach.mockRejectedValueOnce(refuse('Cannot attach'))
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      expect(attach).toHaveBeenCalledTimes(1)
      for (const [wait, calls] of [
        [250, 2],
        [500, 3],
        [750, 4],
      ]) {
        await vi.advanceTimersByTimeAsync(wait - 1)
        expect(attach).toHaveBeenCalledTimes(calls - 1)
        await vi.advanceTimersByTimeAsync(1)
        expect(attach).toHaveBeenCalledTimes(calls)
      }
      await vi.advanceTimersByTimeAsync(500)
      expect(await snapshotsSaved(panel, id, 1)).toHaveLength(1)
    })

    test.each([
      ['Another debugger is already attached to the tab with id: 5.', 'debugger_attached'],
      ['Cannot access a chrome:// URL', 'restricted_page'],
      ['Cannot attach to this target.', 'restricted_page'],
      ['Something went wrong', 'chrome_error'],
    ])(
      'when attach keeps failing with "%s" the Recording stores %s and keeps recording',
      async (message, cause) => {
        await snapshotsOn(true)
        await savePattern('g/collect')
        fake.chrome.debugger.attach.mockRejectedValue(refuse(message))
        const panel = fake.connect(monitorPortName(5))
        const { id } = await send(panel, START, 10_000)
        await vi.advanceTimersByTimeAsync(1500)
        await until(() => changes(panel).length === 2)
        expect(changes(panel)).toEqual([
          { type: 'RECORDING_CHANGED', id },
          { type: 'RECORDING_CHANGED', id },
        ])
        expect(await getRecording(id)).toMatchObject({ snapshotsUnavailable: cause })
        expect((await getRecording(id))?.stoppedAt).toBeUndefined()
        observe({ ...request(5, 'https://a.com/g/collect?v=2'), timeStamp: 10_000 })
        await until(() => captured(panel).length === 1)
        const [{ id: requestId }] = captured(panel) as { id: string }[]
        expect(await getCapturedRequest(requestId)).toMatchObject({ recordingId: id })
        expect(await send(panel, STOP, 20_000)).toEqual({ type: 'RECORDING_CHANGED', id })
        expect(await getRecording(id)).toMatchObject({
          snapshotsUnavailable: cause,
          stoppedAt: 20_000,
        })
      },
    )

    test('after the debugger detaches for another reason, it re-attaches 500 ms later and Snapshots go on', async () => {
      await snapshotsOn(true)
      const { attach, onDetach } = fake.chrome.debugger
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      await vi.advanceTimersByTimeAsync(500)
      await snapshotsSaved(panel, id, 1)
      onDetach.dispatch(tab5, 'target_closed')
      await vi.advanceTimersByTimeAsync(499)
      expect(attach).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(attach).toHaveBeenLastCalledWith(tab5, '1.3')
      expect(attach).toHaveBeenCalledTimes(2)
      routeChanged('https://shop.example.com/checkout', 10_000)
      await vi.advanceTimersByTimeAsync(500)
      await snapshotsSaved(panel, id, 2)
    })

    test('cancelling the debugging bar turns Snapshots off for every active Recording; requests go on', async () => {
      await snapshotsOn(true)
      await savePattern('g/collect')
      const panel = fake.connect(monitorPortName(5))
      const other = fake.connect(monitorPortName(6))
      const { id } = await send(panel, START, 10_000)
      const { id: otherId } = await send(other, START, 10_000)
      // The bar is browser-wide: one Cancel ends every session.
      fake.chrome.debugger.onDetach.dispatch(tab5, 'canceled_by_user')
      await until(() => changes(panel).length === 4)
      for (const recordingId of [id, otherId])
        expect(await getRecording(recordingId)).toMatchObject({
          snapshotsUnavailable: 'canceled_by_user',
        })
      expect((await getRecording(id))?.stoppedAt).toBeUndefined()
      routeChanged('https://shop.example.com/checkout', 10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(fake.chrome.debugger.attach).toHaveBeenCalledTimes(2)
      expect(fake.chrome.debugger.sendCommand).not.toHaveBeenCalled()
      observe({ ...request(5, 'https://a.com/g/collect?v=2'), timeStamp: 10_000 })
      await until(() => captured(panel).length === 1)
      const [{ id: requestId }] = captured(panel) as { id: string }[]
      expect(await getCapturedRequest(requestId)).toMatchObject({ recordingId: id })
    })

    const extensionFrame = 'Cannot access a chrome-extension:// URL of different extension'

    test("when another extension's frame blocks the debugger, an active tab gets a visible-area Snapshot", async () => {
      await snapshotsOn(true)
      fake.chrome.debugger.attach.mockRejectedValue(refuse(extensionFrame))
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      await vi.advanceTimersByTimeAsync(1500 + 500)
      const [snapshot] = await snapshotsSaved(panel, id, 1)
      expect(fake.chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(1, { format: 'png' })
      expect(fake.chrome.debugger.sendCommand).not.toHaveBeenCalled()
      expect(snapshot).toMatchObject({
        url: 'https://shop.example.com/cart',
        width: 800,
        height: 2000,
        visibleAreaOnly: true,
      })
      expect(await getRecording(id)).not.toHaveProperty('snapshotsUnavailable')
    })

    test("when another extension's frame blocks the capture itself, an active tab gets a visible-area Snapshot", async () => {
      await snapshotsOn(true)
      fake.chrome.debugger.sendCommand.mockRejectedValue(refuse(extensionFrame))
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      await vi.advanceTimersByTimeAsync(500)
      const [snapshot] = await snapshotsSaved(panel, id, 1)
      expect(fake.chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(1, { format: 'png' })
      expect(snapshot).toMatchObject({ visibleAreaOnly: true })
    })

    test('the visible-area fallback takes no Snapshot of a tab in the background', async () => {
      await snapshotsOn(true)
      fake.chrome.debugger.attach.mockRejectedValue(refuse(extensionFrame))
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START, 10_000)
      fake.chrome.tabs.get.mockResolvedValue({
        id: 5,
        active: false,
        windowId: 1,
      } as chrome.tabs.Tab)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(fake.chrome.tabs.captureVisibleTab).not.toHaveBeenCalled()
      expect(saves(panel)).toEqual([])
    })

    test('a full-page Snapshot is not marked visible area only', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START, 10_000)
      await vi.advanceTimersByTimeAsync(500)
      expect((await snapshotsSaved(panel, id, 1))[0]).not.toHaveProperty('visibleAreaOnly')
    })

    test('a Recording started with Record Snapshots on remembers it', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      const { id } = await send(panel, START)
      expect(await getRecording(id)).toMatchObject({ snapshots: true })
    })

    /** Starts a fresh worker at 50 s with `recording` left active in storage; a panel on tab 5 reconnects. */
    async function restartWith(recording: object) {
      await putRecording({
        id: 'rec',
        tabId: 5,
        url: 'https://a.com/',
        name: 'a.com',
        startedAt: 1000,
        ...recording,
      } as Recording)
      fake = installFakeChrome()
      vi.spyOn(Date, 'now').mockReturnValue(50_000)
      startBackground()
      return fake.connect(monitorPortName(5))
    }

    test('after a worker restart, a resumed Recording with Snapshots re-attaches and keeps taking them', async () => {
      const panel = await restartWith({ snapshots: true })
      await until(() => fake.chrome.debugger.attach.mock.calls.length === 1)
      expect(fake.chrome.debugger.attach).toHaveBeenCalledWith(tab5, '1.3')
      await vi.advanceTimersByTimeAsync(500)
      expect(fake.chrome.debugger.sendCommand).not.toHaveBeenCalled()
      routeChanged('https://shop.example.com/checkout', 50_000)
      await vi.advanceTimersByTimeAsync(500)
      const [snapshot] = await snapshotsSaved(panel, 'rec', 1)
      expect(snapshot.url).toBe('https://shop.example.com/checkout')
    })

    test('after a worker restart, a debugger session Chrome kept from before is let go and re-attached', async () => {
      const panel = await restartWith({ snapshots: true })
      // Chrome kept the old worker's session: attach is refused until it is detached.
      const { attach, detach } = fake.chrome.debugger
      attach.mockImplementation(async () => {
        if (!detach.mock.calls.length)
          throw new Error('Another debugger is already attached to the tab with id: 5.')
      })
      await until(() => attach.mock.calls.length > 0)
      await vi.advanceTimersByTimeAsync(1500)
      expect(detach).toHaveBeenCalledWith(tab5)
      routeChanged('https://shop.example.com/checkout', 50_000)
      await vi.advanceTimersByTimeAsync(500)
      await snapshotsSaved(panel, 'rec', 1)
      expect(await getRecording('rec')).not.toHaveProperty('snapshotsUnavailable')
    })

    test.each([[{}], [{ snapshots: true, snapshotsUnavailable: 'canceled_by_user' }]])(
      'after a worker restart, a resumed Recording %o attaches nothing',
      async (recording) => {
        const panel = await restartWith(recording)
        await until(() => vi.getTimerCount() > 0) // the reconnect grace: the Recording has resumed
        routeChanged('https://shop.example.com/checkout', 50_000)
        await vi.advanceTimersByTimeAsync(1000)
        expect(fake.chrome.debugger.attach).not.toHaveBeenCalled()
        expect(saves(panel)).toEqual([])
      },
    )

    test('a detach from another tab or after Stop re-attaches nothing', async () => {
      await snapshotsOn(true)
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START)
      fake.chrome.debugger.onDetach.dispatch({ tabId: 6 }, 'target_closed')
      await send(panel, STOP)
      fake.chrome.debugger.onDetach.dispatch(tab5, 'target_closed')
      await vi.advanceTimersByTimeAsync(10_000)
      expect(fake.chrome.debugger.attach).toHaveBeenCalledTimes(1)
    })

    test('the setting is read at Start: turning it on mid-Recording changes nothing', async () => {
      const panel = fake.connect(monitorPortName(5))
      await send(panel, START)
      await snapshotsOn(true)
      vi.advanceTimersByTime(10_000)
      expect(fake.chrome.debugger.attach).not.toHaveBeenCalled()
    })
  })

  describe('after a service-worker restart', () => {
    const open = { id: 'rec', tabId: 5, url: 'https://a.com/', name: 'a.com', startedAt: 1000 }
    /** Starts a fresh worker at `now` with `open` left active in storage; a panel on tab 6 listens. */
    async function restart(now: number, tabGone = false) {
      await putRecording(open)
      fake = installFakeChrome()
      if (tabGone) fake.chrome.tabs.get.mockRejectedValue(new Error('No tab with id: 5'))
      vi.spyOn(Date, 'now').mockReturnValue(now)
      startBackground()
      return fake.connect(monitorPortName(6))
    }
    /** Waits until the reconnect grace timer is armed; vi.waitFor would advance the fake clock. */
    async function graceStarted() {
      while (vi.getTimerCount() === 0) await new Promise((resolve) => setImmediate(resolve))
    }

    test('an open Recording whose tab is gone stops at the time the worker started', async () => {
      const listener = await restart(50_000, true)
      await vi.waitFor(() =>
        expect(changes(listener)).toEqual([{ type: 'RECORDING_CHANGED', id: 'rec' }]),
      )
      expect(await getRecording('rec')).toMatchObject({ stoppedAt: 50_000 })
    })

    test('an open Recording whose panel does not reconnect within 15 s is stopped', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        const listener = await restart(50_000)
        await graceStarted()
        vi.advanceTimersByTime(14_999)
        expect(changes(listener)).toEqual([])
        vi.spyOn(Date, 'now').mockReturnValue(65_000)
        vi.advanceTimersByTime(1)
        await vi.waitFor(() =>
          expect(changes(listener)).toEqual([{ type: 'RECORDING_CHANGED', id: 'rec' }]),
        )
        expect(await getRecording('rec')).toMatchObject({ stoppedAt: 65_000 })
      } finally {
        vi.useRealTimers()
      }
    })

    test('a Recording whose panel reconnects resumes and keeps tagging requests', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        await restart(50_000)
        await savePattern('g/collect')
        const panel = fake.connect(monitorPortName(5))
        await graceStarted()
        vi.advanceTimersByTime(15_000)
        observe(sentAt(60_000))
        expect(await saved(panel, 1)).toEqual([[5, 60_000, 'rec']])
        expect(changes(panel)).toEqual([])
        expect((await getRecording('rec'))?.stoppedAt).toBeUndefined()
      } finally {
        vi.useRealTimers()
      }
    })
  })
})

describe('Console', () => {
  const consoleObserved = (message = 'boom', pageUrl = 'https://a.com/') => ({
    type: 'CONSOLE_OBSERVED',
    level: 'error',
    source: 'console',
    message,
    args: [message],
    timestamp: 1000,
    pageUrl,
  })

  /** Sends a Console Entry from `frameId` of `tabId`, as a bridge does. */
  const fromFrame = (tabId: number, message: unknown, frameId = 0) =>
    fake.chrome.runtime.onMessage.dispatch(
      message,
      { id: EXTENSION_ID, url: 'https://a.com/', tab: { id: tabId }, frameId },
      vi.fn(),
    )

  type Sent = { type: string; entry?: ConsoleEntry; entries?: ConsoleEntry[]; truncated?: boolean }
  const sentOf = (panel: FakePort, type: string) =>
    (panel.peer.sent as Sent[]).filter((message) => message.type === type)

  /** What LIST_CONSOLE answers the panel with now. */
  function listed(panel: FakePort) {
    panel.postMessage({ type: 'LIST_CONSOLE' })
    const [reply] = sentOf(panel, 'CONSOLE_LISTED').slice(-1)
    return reply
  }

  test('an entry from any frame of a monitored tab is announced to that tab’s panels', () => {
    const panel = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    fromFrame(5, consoleObserved(), 3)
    expect(sentOf(panel, 'CONSOLE_ENTRY_ADDED')).toEqual([
      {
        type: 'CONSOLE_ENTRY_ADDED',
        entry: {
          id: expect.any(String),
          level: 'error',
          source: 'console',
          message: 'boom',
          args: ['boom'],
          timestamp: 1000,
          lastTimestamp: 1000,
          pageUrl: 'https://a.com/',
          count: 1,
        },
        truncated: false,
      },
    ])
    expect(sentOf(other, 'CONSOLE_ENTRY_ADDED')).toEqual([])
    expect(listed(panel)?.entries).toEqual([sentOf(panel, 'CONSOLE_ENTRY_ADDED')[0].entry])
  })

  test('entries from unmonitored tabs or that fail the guard are ignored', () => {
    const panel = fake.connect(monitorPortName(5))
    fromFrame(6, consoleObserved('elsewhere'))
    fromFrame(5, { ...consoleObserved('bad'), level: 'trace' })
    fromFrame(5, consoleObserved('good'))
    expect(listed(panel)?.entries?.map(({ message }) => message)).toEqual(['good'])
  })

  test('a consecutive duplicate is announced as the same entry, counted', () => {
    const panel = fake.connect(monitorPortName(5))
    fromFrame(5, consoleObserved())
    fromFrame(5, { ...consoleObserved(), timestamp: 2000 })
    const [first, second] = sentOf(panel, 'CONSOLE_ENTRY_ADDED')
    expect(second.entry).toEqual({ ...first.entry, count: 2, lastTimestamp: 2000 })
    expect(listed(panel)?.entries).toEqual([second.entry])
  })

  test('past 500 entries the oldest are dropped and the buffer reported truncated', () => {
    const panel = fake.connect(monitorPortName(5))
    for (let i = 0; i < 501; i++) fromFrame(5, consoleObserved(`m${i}`))
    expect(sentOf(panel, 'CONSOLE_ENTRY_ADDED').at(-1)?.truncated).toBe(true)
    const reply = listed(panel)
    expect(reply?.entries).toHaveLength(500)
    expect(reply?.entries?.[0].message).toBe('m1')
    expect(reply?.truncated).toBe(true)
  })

  test('entries survive a navigation of the tab', () => {
    const panel = fake.connect(monitorPortName(5))
    fromFrame(5, consoleObserved('before'))
    fake.chrome.webRequest.onBeforeRequest.dispatch({
      ...request(5, 'https://a.com/next'),
      type: 'main_frame',
      frameId: 0,
    })
    fromFrame(5, { type: 'ROUTE_CHANGED', url: 'https://a.com/next', at: 2000 })
    fromFrame(5, consoleObserved('after', 'https://a.com/next'))
    expect(listed(panel)?.entries?.map(({ message }) => message)).toEqual(['before', 'after'])
  })

  test('CLEAR_CONSOLE empties the tab’s buffer and tells its panels', () => {
    const panel = fake.connect(monitorPortName(5))
    const second = fake.connect(monitorPortName(5))
    for (let i = 0; i < 501; i++) fromFrame(5, consoleObserved(`m${i}`))
    panel.postMessage({ type: 'CLEAR_CONSOLE' })
    expect(sentOf(second, 'CONSOLE_LISTED')).toEqual([
      { type: 'CONSOLE_LISTED', entries: [], truncated: false },
    ])
    expect(listed(panel)).toEqual({ type: 'CONSOLE_LISTED', entries: [], truncated: false })
  })

  test('the buffer is cleared when the tab’s panel disconnects', () => {
    const panel = fake.connect(monitorPortName(5))
    fromFrame(5, consoleObserved())
    panel.disconnect()
    expect(listed(fake.connect(monitorPortName(5)))?.entries).toEqual([])
  })
})
