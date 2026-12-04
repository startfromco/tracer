import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  type ConsoleObserved,
  PAGE_HOOK_INIT,
  type PageRequestObserved,
} from '../domain/page-messages'
import { installPageHook } from './install-page-hook'

const PAGE_URL = 'https://site.com/page'
const ports: MessagePort[] = []
afterEach(() => {
  for (const port of ports.splice(0)) port.close()
})

/** A stand-in XHR the test answers by hand with `respond`. */
class FakeXhr extends EventTarget {
  status = 0
  statusText = ''
  responseType: XMLHttpRequestResponseType = ''
  response: unknown = ''
  private responseHeaders: Record<string, string> = {}
  open(_method: string, _url: string) {}
  setRequestHeader(_name: string, _value: string) {}
  send(_body?: unknown) {}
  get responseText() {
    return this.response as string
  }
  getResponseHeader(name: string) {
    return this.responseHeaders[name.toLowerCase()] ?? null
  }
  getAllResponseHeaders() {
    return Object.entries(this.responseHeaders)
      .map(([name, value]) => `${name}: ${value}\r\n`)
      .join('')
  }
  respond(status: number, response: unknown, headers: Record<string, string> = {}) {
    Object.assign(this, { status, statusText: status ? 'OK' : '', response })
    this.responseHeaders = headers
    this.dispatchEvent(new Event('loadend'))
  }
}

/** Just the parts of a window the page-hook patches. */
function fakePage() {
  const page = Object.assign(new EventTarget(), {
    location: { href: PAGE_URL },
    navigator: { sendBeacon: vi.fn((_url: string, _data?: BodyInit | null) => true) },
    XMLHttpRequest: class extends FakeXhr {},
    fetch: vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response()),
    history: { pushState: vi.fn((_data: unknown, _unused: string, _url?: string) => {}) },
    console: {
      error: vi.fn((..._args: unknown[]) => {}),
      warn: vi.fn((..._args: unknown[]) => {}),
      info: vi.fn((..._args: unknown[]) => {}),
      log: vi.fn((..._args: unknown[]) => {}),
      debug: vi.fn((..._args: unknown[]) => {}),
    },
  })
  // The browser's own functions, kept before the hook replaces them.
  const network = {
    fetch: page.fetch,
    sendBeacon: page.navigator.sendBeacon,
    pushState: page.history.pushState,
    console: { ...page.console },
  }
  const hooked = Object.assign(page, { network })
  installPageHook(hooked as unknown as Window & typeof globalThis)
  return hooked
}

/** Plays the bridge: hands the page-hook its private port and collects what it posts. */
function connect(page: EventTarget, patterns: string[]) {
  const channel = new MessageChannel()
  ports.push(channel.port1, channel.port2)
  const received: PageRequestObserved[] = []
  channel.port1.onmessage = (event) => received.push(event.data)
  const init = Object.assign(new Event('message'), {
    data: { type: PAGE_HOOK_INIT, patterns },
    ports: [channel.port2],
  })
  page.dispatchEvent(init)
  return { received, port: channel.port1, hookPort: channel.port2 }
}

/** Resolves once the page-hook has handled the next message on its port: listeners run in order. */
const handled = (hookPort: MessagePort) =>
  new Promise((resolve) => hookPort.addEventListener('message', resolve, { once: true }))

test('a matching Blob sendBeacon is reported with its body; others are not', async () => {
  const page = fakePage()
  page.navigator.sendBeacon('/g/collect?before', 'x')
  const { received } = connect(page, ['g/collect'])
  expect(page.navigator.sendBeacon('/g/collect?v=2', new Blob(['en=page_view']))).toBe(true)
  page.navigator.sendBeacon('/other', 'y')
  // The port delivers in order, so a report of either other beacon would arrive first.
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0]).toEqual({
    type: 'PAGE_REQUEST_OBSERVED',
    hookId: expect.any(String),
    via: 'sendBeacon',
    method: 'POST',
    url: 'https://site.com/g/collect?v=2',
    requestHeaders: {},
    requestBody: 'en=page_view',
    sentAt: expect.any(Number),
    sourceUrl: PAGE_URL,
  })
})

test.each([
  ['a string', 'a=1', 'a=1'],
  ['URLSearchParams', new URLSearchParams({ a: '1', b: 'x y' }), 'a=1&b=x+y'],
  ['an ArrayBuffer', new TextEncoder().encode('a=1').buffer, 'a=1'],
  ['a typed array', new TextEncoder().encode('xa=1').subarray(1), 'a=1'],
  ['a Document', new DOMParser().parseFromString('<a>1</a>', 'text/xml'), '<a>1</a>'],
  ['a plain object, as JSON', { a: 1 }, '{"a":1}'],
  ['a ReadableStream, unread', new ReadableStream(), undefined],
])('a request body given as %s is turned to text', async (_, body, text) => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  page.navigator.sendBeacon('/collect', body as BodyInit)
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].requestBody).toBe(text)
})

test('FormData is turned to text with files as [file]', async () => {
  const form = new FormData()
  form.append('a', '1')
  form.append('upload', new File(['secret'], 'f.txt'))
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  page.navigator.sendBeacon('/collect', form)
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(new URLSearchParams(received[0].requestBody).getAll('upload')).toEqual(['[file]'])
  expect(new URLSearchParams(received[0].requestBody).get('a')).toBe('1')
})

const textResponse = (body: string, contentType?: string) =>
  new Response(body, {
    status: 201,
    statusText: 'Created',
    headers: contentType ? { 'content-type': contentType } : {},
  })

test('a matching fetch is reported with its request and text response; the page gets the same response', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const response = textResponse('{"ok":true}', 'application/json')
  page.network.fetch.mockResolvedValueOnce(response)
  const returned = await page.fetch('/collect?v=2', {
    method: 'post',
    headers: { 'X-Test': '1' },
    body: 'en=page_view',
  })
  expect(returned).toBe(response)
  expect(await returned.text()).toBe('{"ok":true}')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0]).toMatchObject({
    via: 'fetch',
    method: 'POST',
    url: 'https://site.com/collect?v=2',
    requestHeaders: { 'x-test': '1' },
    requestBody: 'en=page_view',
    response: {
      status: 201,
      statusText: 'Created',
      headers: { 'content-type': 'application/json' },
      body: '{"ok":true}',
      bodyTruncated: false,
    },
  })
})

test('a fetch given a Request reports its body and still sends it', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  await page.fetch(new Request('https://x.com/collect', { method: 'PUT', body: 'a=1' }))
  const [sent] = page.network.fetch.mock.calls[0]
  expect(await (sent as Request).text()).toBe('a=1')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0]).toMatchObject({ method: 'PUT', requestBody: 'a=1' })
})

test.each([
  ['no content type', undefined, 'x'],
  ['text/html', 'text/html', 'x'],
  ['javascript', 'application/javascript', 'x'],
  ['an image', 'image/png', undefined],
])('a fetch response body with %s is read only if text-like', async (_, type, body) => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  page.network.fetch.mockResolvedValueOnce(textResponse('x', type))
  await page.fetch('/collect')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response?.body).toBe(body)
})

test('an opaque fetch response is not read', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const opaque = textResponse('x', 'text/plain')
  Object.defineProperty(opaque, 'type', { value: 'opaque' })
  page.network.fetch.mockResolvedValueOnce(opaque)
  await page.fetch('/collect')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response).toBeUndefined()
})

test('a response body over 100 KB is cut to 100 KB and flagged', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  page.network.fetch.mockResolvedValueOnce(textResponse('x'.repeat(200_000), 'text/plain'))
  await page.fetch('/collect')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response?.body).toHaveLength(100 * 1024)
  expect(received[0].response?.bodyTruncated).toBe(true)
})

test('a failed fetch rejects for the page as before and is reported without a response', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const failure = new TypeError('Failed to fetch')
  page.network.fetch.mockRejectedValueOnce(failure)
  await expect(page.fetch('/collect')).rejects.toBe(failure)
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response).toBeUndefined()
})

test('a matching XHR is reported with its method, headers, body and response on loadend', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const xhr = new page.XMLHttpRequest()
  xhr.open('post', '/collect?v=2')
  xhr.setRequestHeader('X-Test', '1')
  xhr.send('en=page_view')
  // The port delivers in order, so a report at send, without a response, would be received[0].
  xhr.respond(200, '{"ok":1}', { 'content-type': 'application/json' })
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0]).toMatchObject({
    via: 'xhr',
    method: 'POST',
    url: 'https://site.com/collect?v=2',
    requestHeaders: { 'x-test': '1' },
    requestBody: 'en=page_view',
    response: {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: '{"ok":1}',
      bodyTruncated: false,
    },
  })
})

test('an XHR with a json responseType reports the parsed response as text', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const xhr = new page.XMLHttpRequest()
  xhr.open('GET', '/collect')
  xhr.responseType = 'json'
  xhr.send()
  xhr.respond(200, { ok: 1 })
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response?.body).toBe('{"ok":1}')
})

test('an XHR that ends with status 0 is reported without a response', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const xhr = new page.XMLHttpRequest()
  xhr.open('GET', '/collect')
  xhr.send()
  xhr.respond(0, '')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].response).toBeUndefined()
})

test('an XHR to an unmatched URL is never reported', async () => {
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const xhr = new page.XMLHttpRequest()
  xhr.open('GET', '/other')
  xhr.send()
  xhr.respond(200, 'x')
  // The port delivers in order, so a matching XHR after it is reported only after it would be.
  const later = new page.XMLHttpRequest()
  later.open('GET', '/collect')
  later.send()
  later.respond(200, 'x')
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received[0].url).toBe('https://site.com/collect')
})

test('installing twice patches once, guarded by the tracer.page-hook symbol', async () => {
  const page = fakePage()
  const patched = page.fetch
  installPageHook(page as unknown as Window & typeof globalThis)
  expect(page.fetch).toBe(patched)
  expect(Symbol.for('tracer.page-hook') in page).toBe(true)
  const { received } = connect(page, ['collect'])
  await page.fetch('/collect')
  // The port delivers in order, so a second report of the first fetch would arrive before this one.
  await page.fetch('/collect?later')
  await vi.waitFor(() => expect(received.at(-1)?.url).toBe('https://site.com/collect?later'))
  expect(received.map((message) => message.url)).toEqual([
    'https://site.com/collect',
    'https://site.com/collect?later',
  ])
})

test('requests Tracer cannot read still go out unchanged, with nothing thrown or logged', async () => {
  const log = vi.spyOn(console, 'log')
  const error = vi.spyOn(console, 'error')
  const warn = vi.spyOn(console, 'warn')
  const page = fakePage()
  const { received } = connect(page, ['collect'])
  const circular: Record<string, unknown> = {}
  circular.self = circular
  const response = new Response()
  page.network.fetch.mockResolvedValueOnce(response)
  await expect(page.fetch('http://[bad', { body: 'x' })).resolves.toBe(response)
  expect(page.network.fetch).toHaveBeenCalledWith('http://[bad', { body: 'x' })
  expect(page.navigator.sendBeacon('/collect', circular as unknown as BodyInit)).toBe(true)
  expect(page.network.sendBeacon).toHaveBeenCalledWith('/collect', circular)
  const xhr = new page.XMLHttpRequest()
  xhr.open('GET', 'http://[bad')
  expect(() => xhr.send()).not.toThrow()
  // A readable request reported after them means their failed reads have run their course.
  page.navigator.sendBeacon('/collect', 'later')
  await vi.waitFor(() => expect(received.at(-1)?.requestBody).toBe('later'))
  expect([...log.mock.calls, ...error.mock.calls, ...warn.mock.calls]).toEqual([])
})

test('a pattern change from the bridge applies to the next request', async () => {
  const page = fakePage()
  const { received, port, hookPort } = connect(page, ['old'])
  const applied = handled(hookPort)
  port.postMessage({ type: 'PATTERNS_CHANGED', patterns: ['new'] })
  await applied
  page.navigator.sendBeacon('/old', 'x')
  page.navigator.sendBeacon('/new', 'x')
  // The port delivers in order, so a report of /old would arrive before /new's.
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received.map((message) => message.url)).toEqual(['https://site.com/new'])
})

test('a pushState is still applied and, once connected, signalled to the bridge with its time', async () => {
  const page = fakePage()
  page.history.pushState(null, '', '/before')
  const { received } = connect(page, [])
  page.history.pushState({ a: 1 }, '', '/after')
  expect(page.network.pushState).toHaveBeenCalledTimes(2)
  expect(page.network.pushState).toHaveBeenLastCalledWith({ a: 1 }, '', '/after')
  // The port delivers in order, so a signal from before connecting would arrive first.
  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(received).toEqual([{ type: 'HISTORY_PUSHED', at: expect.any(Number) }])
})

describe('console capture', () => {
  /** A connected page whose port collects only Console Entries. Match Patterns play no part. */
  function consolePage() {
    const page = fakePage()
    const { received } = connect(page, [])
    return { page, entries: received as unknown as ConsoleObserved[] }
  }

  test.each([
    ['error', 'error'],
    ['warn', 'warn'],
    ['info', 'info'],
    ['log', 'log'],
    ['debug', 'log'],
  ] as const)(
    'console.%s is captured at level %s and still reaches the console',
    async (method, level) => {
      const { page, entries } = consolePage()
      const self = page.console
      page.console[method]('hit', 3, { a: 1 })
      expect(page.network.console[method]).toHaveBeenCalledWith('hit', 3, { a: 1 })
      expect(page.network.console[method].mock.contexts[0]).toBe(self)
      await vi.waitFor(() => expect(entries).toHaveLength(1))
      expect(entries[0]).toEqual({
        type: 'CONSOLE_OBSERVED',
        level,
        source: 'console',
        message: 'hit 3 {\n  "a": 1\n}',
        args: ['hit', '3', '{\n  "a": 1\n}'],
        // The caller's frame, not the hook's.
        sourceUrl: expect.stringContaining('install-page-hook.test.ts'),
        lineNumber: expect.any(Number),
        columnNumber: expect.any(Number),
        timestamp: expect.any(Number),
      })
    },
  )

  test('nothing is captured before the bridge connects', async () => {
    const page = fakePage()
    page.console.error('early')
    expect(page.network.console.error).toHaveBeenCalledWith('early')
    const { received } = connect(page, [])
    page.console.error('late')
    await vi.waitFor(() => expect(received).toHaveLength(1))
    expect((received[0] as unknown as ConsoleObserved).message).toBe('late')
  })

  test('an Error argument gives the entry its stack', async () => {
    const { page, entries } = consolePage()
    const error = new Error('bad')
    error.stack = 'Error: bad\n    at f (https://a.com/app.js:4:2)'
    page.console.error(error)
    await vi.waitFor(() => expect(entries).toHaveLength(1))
    expect(entries[0].stack).toBe('Error: bad\n    at f (https://a.com/app.js:4:2)')
  })

  test('at most 20 arguments are kept', async () => {
    const { page, entries } = consolePage()
    page.console.log(...Array.from({ length: 25 }, (_, i) => i))
    await vi.waitFor(() => expect(entries).toHaveLength(1))
    expect(entries[0].args).toHaveLength(20)
    expect(page.network.console.log.mock.calls[0]).toHaveLength(25)
  })

  test('a console call made while serialising is not captured', async () => {
    const { page, entries } = consolePage()
    const noisy = {
      toJSON() {
        page.console.warn('inside')
        return 'noisy'
      },
    }
    page.console.log(noisy)
    page.console.info('after')
    await vi.waitFor(() => expect(entries).toHaveLength(2))
    expect(entries.map(({ message }) => message)).toEqual(['"noisy"', 'after'])
    expect(page.network.console.warn).toHaveBeenCalledWith('inside')
  })

  test('an uncaught exception is captured with its location', async () => {
    const { page, entries } = consolePage()
    const error = new TypeError('x is undefined')
    error.stack = 'TypeError: x is undefined\n    at f (https://a.com/app.js:9:3)'
    page.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Uncaught TypeError: x is undefined',
        filename: 'https://a.com/app.js',
        lineno: 9,
        colno: 3,
        error,
      }),
    )
    await vi.waitFor(() => expect(entries).toHaveLength(1))
    expect(entries[0]).toEqual({
      type: 'CONSOLE_OBSERVED',
      level: 'error',
      source: 'exception',
      message: 'Uncaught TypeError: x is undefined',
      args: [error.stack],
      stack: error.stack,
      sourceUrl: 'https://a.com/app.js',
      lineNumber: 9,
      columnNumber: 3,
      timestamp: expect.any(Number),
    })
  })

  test("an unhandled rejection is captured, located by its reason's stack", async () => {
    const { page, entries } = consolePage()
    const reason = new Error('nope')
    reason.stack = 'Error: nope\n    at g (https://a.com/b.js:2:7)'
    page.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
    page.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'plain' }))
    await vi.waitFor(() => expect(entries).toHaveLength(2))
    expect(entries[0]).toEqual({
      type: 'CONSOLE_OBSERVED',
      level: 'error',
      source: 'rejection',
      message: 'Error: nope',
      args: [reason.stack],
      stack: reason.stack,
      sourceUrl: 'https://a.com/b.js',
      lineNumber: 2,
      columnNumber: 7,
      timestamp: expect.any(Number),
    })
    expect(entries[1]).toMatchObject({ source: 'rejection', message: 'plain', args: ['plain'] })
  })
})
