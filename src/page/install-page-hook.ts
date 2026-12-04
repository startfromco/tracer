// Runs in the page's MAIN world (SOURCE §5.2 channel 2). Stays dormant until the bridge
// hands it a private port, and must never throw, log or change a page request (ADR-0002).
import {
  CONSOLE_ARG_LIMIT,
  type ConsoleLevel,
  errorHead,
  isError,
  MAX_CONSOLE_ARGS,
  serialiseArg,
  topFrame,
} from '../domain/console'
import { firstMatch } from '../domain/match'
import {
  type ConsoleObserved,
  type HistoryPushed,
  PAGE_HOOK_INIT,
  type PageHookApi,
  type PageHookInit,
  type PageRequestObserved,
  type PageResponse,
  type PatternsChanged,
  RESPONSE_BODY_LIMIT,
} from '../domain/page-messages'

type Page = Window & typeof globalThis
type Observation = Omit<PageRequestObserved, 'type' | 'hookId' | 'via' | 'sourceUrl'>

const GUARD = Symbol.for('tracer.page-hook')

const CONSOLE_METHODS = [
  ['error', 'error'],
  ['warn', 'warn'],
  ['info', 'info'],
  ['log', 'log'],
  ['debug', 'log'],
] as const satisfies [keyof Console, ConsoleLevel][]

type ConsoleCapture = Omit<ConsoleObserved, 'type' | 'timestamp' | 'pageUrl'>

// V8 only; elsewhere the stack keeps the hook's frames, which topFrame skips as extension frames.
const captureStackTrace = (
  Error as { captureStackTrace?: (holder: object, above: unknown) => void }
).captureStackTrace

export function installPageHook(page: Page): void {
  if (GUARD in page) return
  Object.defineProperty(page, GUARD, { value: true })
  let port: MessagePort | undefined
  let patterns: string[] = []
  let nextId = 0

  page.addEventListener('message', function onInit(event: MessageEvent) {
    const data = event.data as PageHookInit | undefined
    if (data?.type !== PAGE_HOOK_INIT || event.ports?.length !== 1) return
    event.stopImmediatePropagation()
    page.removeEventListener('message', onInit)
    patterns = data.patterns
    port = event.ports[0]
    port.onmessage = (message: MessageEvent<PatternsChanged>) => {
      patterns = message.data.patterns
    }
  })

  /** The absolute URL if the hook is connected and it matches a pattern; else undefined. */
  function watched(url: string | URL): string | undefined {
    if (!port) return
    const absolute = new URL(String(url), page.location.href).href
    return firstMatch(absolute, patterns) === undefined ? undefined : absolute
  }

  function post(via: PageHookApi, observation: Observation) {
    port?.postMessage({
      type: 'PAGE_REQUEST_OBSERVED',
      hookId: `${via}-${observation.sentAt}-${nextId++}`,
      via,
      ...observation,
      sourceUrl: page.location.href,
    } satisfies PageRequestObserved)
  }

  // Set while a Console Entry is written, so a console call that makes is not captured (SOURCE §13.1).
  let inConsoleHook = false
  /** Posts what `capture` writes down. Every console call is captured: Match Patterns play no part. */
  function observeConsole(capture: () => ConsoleCapture) {
    if (!port || inConsoleHook) return
    inConsoleHook = true
    try {
      port.postMessage({ type: 'CONSOLE_OBSERVED', ...capture(), timestamp: Date.now() })
    } catch {
    } finally {
      inConsoleHook = false
    }
  }

  const { console } = page
  for (const [method, level] of CONSOLE_METHODS) {
    const original = console[method]
    console[method] = function hooked(this: Console, ...args: unknown[]) {
      observeConsole(() => {
        const kept = args.slice(0, MAX_CONSOLE_ARGS).map(serialiseArg)
        const caller: { stack?: string } = {}
        captureStackTrace?.(caller, hooked)
        return {
          level,
          source: 'console',
          message: clip(kept.join(' ')),
          args: kept,
          stack: stackOf(args.find(isError)),
          ...topFrame(caller.stack ?? new Error().stack),
        }
      })
      return original.apply(this, args)
    }
  }

  page.addEventListener('error', (event) =>
    observeConsole(() => {
      const { message, filename, lineno, colno, error } = event as ErrorEvent
      const stack = stackOf(error)
      return {
        level: 'error',
        source: 'exception',
        message: clip(String(message)),
        // A cross-origin script error carries no error.
        args: error == null ? [] : [serialiseArg(error)],
        stack,
        ...(filename
          ? { sourceUrl: filename, lineNumber: lineno, columnNumber: colno }
          : topFrame(stack)),
      }
    }),
  )
  page.addEventListener('unhandledrejection', (event) =>
    observeConsole(() => {
      const { reason } = event as PromiseRejectionEvent
      const arg = serialiseArg(reason)
      const stack = stackOf(reason)
      return {
        level: 'error',
        source: 'rejection',
        message: isError(reason) ? clip(errorHead(reason)) : arg,
        args: [arg],
        stack,
        ...topFrame(stack),
      }
    }),
  )

  const { navigator } = page
  const sendBeacon = navigator.sendBeacon
  navigator.sendBeacon = function (url, data) {
    const sentAt = Date.now()
    const result = sendBeacon.call(this, url, data)
    attempt(async () => {
      const absolute = watched(url)
      if (!absolute) return
      const requestBody = await bodyToText(data)
      post('sendBeacon', { method: 'POST', url: absolute, requestHeaders: {}, requestBody, sentAt })
    })
    return result
  }

  // Only the bridge can read the new URL from the ISOLATED world, so this says when, not where.
  const { history } = page
  const pushState = history.pushState
  history.pushState = function (...args: Parameters<typeof pushState>) {
    const at = Date.now()
    const result = pushState.apply(this, args)
    try {
      port?.postMessage({ type: 'HISTORY_PUSHED', at } satisfies HistoryPushed)
    } catch {}
    return result
  }

  const fetch = page.fetch
  page.fetch = function (input, init) {
    let report: ((response?: Response) => void) | undefined
    try {
      report = observeFetch(input, init)
    } catch {}
    const result = fetch.call(this, input, init)
    if (report) result.then(report, () => report()).catch(() => {})
    return result
  }

  const xhrs = new WeakMap<XMLHttpRequest, { method: string; url: string; headers: Headers }>()
  const xhr = page.XMLHttpRequest.prototype
  const { open, setRequestHeader, send } = xhr
  xhr.open = function (this: XMLHttpRequest, ...args: Parameters<typeof open>) {
    try {
      xhrs.set(this, {
        method: args[0].toUpperCase(),
        url: String(args[1]),
        headers: new Headers(),
      })
    } catch {}
    return open.apply(this, args)
  } as typeof open
  xhr.setRequestHeader = function (name, value) {
    try {
      xhrs.get(this)?.headers.append(name, value)
    } catch {}
    return setRequestHeader.call(this, name, value)
  }
  xhr.send = function (body) {
    try {
      observeXhr(this, body)
    } catch {}
    return send.call(this, body)
  }

  function observeXhr(request: XMLHttpRequest, body: unknown) {
    const sentAt = Date.now()
    const state = xhrs.get(request)
    const url = state && watched(state.url)
    if (!state || !url) return
    const requestHeaders = Object.fromEntries(state.headers)
    const requestBody = bodyToText(body)
    requestBody.catch(() => {})
    request.addEventListener('loadend', () => {
      attempt(async () => {
        const response = request.status === 0 ? undefined : readXhrResponse(request)
        post('xhr', {
          method: state.method,
          url,
          requestHeaders,
          requestBody: await requestBody,
          sentAt,
          response,
        })
      })
    })
  }

  /** Captures the request before fetch consumes it; returns how to report once it settles. */
  function observeFetch(input: RequestInfo | URL, init: RequestInit | undefined) {
    const sentAt = Date.now()
    const request = input instanceof Request ? input : undefined
    const url = watched(request ? request.url : input.toString())
    if (!url) return
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const requestHeaders = Object.fromEntries(new Headers(init?.headers ?? request?.headers))
    const requestBody =
      init?.body != null
        ? bodyToText(init.body)
        : request?.body
          ? request.clone().text()
          : Promise.resolve(undefined)
    requestBody.catch(() => {})
    return (response?: Response) => {
      // Clone now, before the page's own handlers can read the body.
      const reading = response && readResponse(response)
      attempt(async () => {
        post('fetch', {
          method,
          url,
          requestHeaders,
          requestBody: await requestBody,
          sentAt,
          response: await reading,
        })
      })
    }
  }
}

/** Status and headers; the body only when it is text-like. Opaque responses are not read. */
function readResponse(response: Response): Promise<PageResponse> | undefined {
  if (response.type === 'opaque' || response.type === 'opaqueredirect') return
  const head = {
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers),
  }
  if (!isTextLike(response.headers.get('content-type'))) {
    return Promise.resolve({ ...head, bodyTruncated: false })
  }
  return response
    .clone()
    .text()
    .then((text) => ({ ...head, ...capped(text) }))
}

function readXhrResponse(request: XMLHttpRequest): PageResponse {
  const headers: Record<string, string> = {}
  for (const line of request
    .getAllResponseHeaders()
    .trim()
    .split(/[\r\n]+/)) {
    const colon = line.indexOf(':')
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim()
  }
  const head = { status: request.status, statusText: request.statusText, headers }
  if (!isTextLike(request.getResponseHeader('content-type')))
    return { ...head, bodyTruncated: false }
  const { responseType } = request
  if (responseType === '' || responseType === 'text')
    return { ...head, ...capped(request.responseText) }
  if (responseType === 'json') return { ...head, ...capped(JSON.stringify(request.response)) }
  return { ...head, bodyTruncated: false }
}

const isTextLike = (contentType: string | null) =>
  !contentType || /json|javascript|^text\//i.test(contentType)

const capped = (body: string) => ({
  body: body.slice(0, RESPONSE_BODY_LIMIT),
  bodyTruncated: body.length > RESPONSE_BODY_LIMIT,
})

const clip = (text: string) => text.slice(0, CONSOLE_ARG_LIMIT)

const stackOf = (value: unknown) =>
  isError(value) && typeof value.stack === 'string' ? clip(value.stack) : undefined

/** Runs `work`, swallowing every error so the page never sees one from Tracer. */
function attempt(work: () => Promise<void>) {
  try {
    work().catch(() => {})
  } catch {}
}

async function bodyToText(body: unknown): Promise<string | undefined> {
  if (body == null || body instanceof ReadableStream) return
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const fields = [...body].map(([key, value]) => [
      key,
      typeof value === 'string' ? value : '[file]',
    ])
    return new URLSearchParams(fields).toString()
  }
  if (body instanceof Blob) return body.text()
  // Tag check, not instanceof: the buffer may come from another frame's realm.
  if (Object.prototype.toString.call(body) === '[object ArrayBuffer]')
    return new TextDecoder().decode(body as ArrayBuffer)
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
  }
  if (body instanceof Document) return new XMLSerializer().serializeToString(body)
  return JSON.stringify(body)
}
