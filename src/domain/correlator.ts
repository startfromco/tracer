// Joins the webRequest and page-hook observations of one request into one Captured Request
// (ADR-0002, SOURCE.md §5.3).
import type { CapturedRequest, HttpHeader } from './captured-request'
import type { PageRequestObserved } from './page-messages'

/** What `onBeforeRequest` tells the correlator, after the background matched a pattern. */
export interface WebRequestStart {
  requestId: string
  tabId: number
  method: string
  url: string
  sentAt: number
  resourceType: string
  matchedPattern: string
  initiator?: string
  requestBody?: string
}

export type WebRequestOutcome = Pick<
  CapturedRequest,
  'statusCode' | 'statusLine' | 'responseHeaders' | 'error'
>

export interface Timers {
  setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void
}

export const PAGE_GRACE_MS = 2_000
export const CAPTURE_TIMEOUT_MS = 10_000
export const MAX_HELD_EXCHANGES = 500
export const CAPTURE_TIMEOUT_ERROR = 'No response observed before the capture timed out'

// Only these resource types come from sendBeacon, fetch or XHR, which the page-hook reports.
const PAGE_VISIBLE_TYPES = new Set(['xmlhttprequest', 'ping'])

interface Exchange {
  id: string
  key: string
  tabId: number
  matchedPattern: string
  web?: WebRequestStart & { requestHeaders?: HttpHeader[]; outcome?: WebRequestOutcome }
  page?: PageRequestObserved
  timers: ReturnType<typeof setTimeout>[]
}

/** The match key: tab, upper-case method and URL without its fragment. */
const keyOf = (tabId: number, method: string, url: string) =>
  `${tabId} ${method.toUpperCase()} ${url.split('#')[0]}`

/**
 * Holds each exchange until both channels are in, then hands `save` exactly one record for it.
 * Until then `inFlight` gets the record so far, under the same id, after each observation.
 */
export function createCorrelator(
  save: (request: CapturedRequest) => void,
  timers: Timers,
  inFlight: (request: CapturedRequest) => void = () => {},
) {
  // Insertion order is age order, so iteration finds the oldest exchange first.
  const held = new Map<string, Exchange>()
  const byRequestId = new Map<string, Exchange>()
  // Keys released without their page-hook report, so a report arriving after the grace is dropped
  // instead of opening a second, page-only record for the same request.
  const missedReports = new Map<string, number>()
  const missedReportTimers = new Set<ReturnType<typeof setTimeout>>()

  function rememberMissedReport(key: string) {
    missedReports.set(key, (missedReports.get(key) ?? 0) + 1)
    const handle = timers.setTimeout(() => {
      missedReportTimers.delete(handle)
      forgetMissedReport(key)
    }, CAPTURE_TIMEOUT_MS)
    missedReportTimers.add(handle)
  }

  function forgetMissedReport(key: string): boolean {
    const count = missedReports.get(key)
    if (!count) return false
    if (count === 1) missedReports.delete(key)
    else missedReports.set(key, count - 1)
    return true
  }

  function open(key: string, tabId: number, matchedPattern: string): Exchange {
    if (held.size >= MAX_HELD_EXCHANGES) release(held.values().next().value as Exchange)
    const exchange: Exchange = { id: crypto.randomUUID(), key, tabId, matchedPattern, timers: [] }
    exchange.timers.push(timers.setTimeout(() => release(exchange, true), CAPTURE_TIMEOUT_MS))
    held.set(exchange.id, exchange)
    return exchange
  }

  const oldestUnmatched = (key: string, missing: 'web' | 'page') =>
    [...held.values()].find((exchange) => exchange.key === key && !exchange[missing])

  function release(exchange: Exchange, timedOut = false) {
    if (!held.delete(exchange.id)) return
    for (const handle of exchange.timers) timers.clearTimeout(handle)
    if (exchange.web) byRequestId.delete(exchange.web.requestId)
    if (exchange.web && !exchange.page && PAGE_VISIBLE_TYPES.has(exchange.web.resourceType))
      rememberMissedReport(exchange.key)
    save(toCapturedRequest(exchange, timedOut))
  }

  function releaseIfComplete(exchange: Exchange) {
    const { web, page } = exchange
    if (!web?.outcome) return inFlight(toCapturedRequest(exchange, false))
    if (page || !PAGE_VISIBLE_TYPES.has(web.resourceType)) release(exchange)
    else exchange.timers.push(timers.setTimeout(() => release(exchange), PAGE_GRACE_MS))
  }

  return {
    webRequestStarted(start: WebRequestStart) {
      // A redirect hop reuses the requestId; it stays on the original exchange.
      if (byRequestId.has(start.requestId)) return
      const key = keyOf(start.tabId, start.method, start.url)
      const exchange = oldestUnmatched(key, 'web') ?? open(key, start.tabId, start.matchedPattern)
      exchange.web = start
      byRequestId.set(start.requestId, exchange)
      releaseIfComplete(exchange)
    },
    webRequestHeaders(requestId: string, requestHeaders: HttpHeader[]) {
      const web = byRequestId.get(requestId)?.web
      if (web) web.requestHeaders = requestHeaders
    },
    webRequestSettled(requestId: string, outcome: WebRequestOutcome) {
      const exchange = byRequestId.get(requestId)
      if (!exchange?.web || exchange.web.outcome) return
      exchange.web.outcome = outcome
      releaseIfComplete(exchange)
    },
    pageObserved(tabId: number, observation: PageRequestObserved, matchedPattern: string) {
      const key = keyOf(tabId, observation.method, observation.url)
      const unmatched = oldestUnmatched(key, 'page')
      if (!unmatched && forgetMissedReport(key)) return
      const exchange = unmatched ?? open(key, tabId, matchedPattern)
      exchange.page = observation
      releaseIfComplete(exchange)
    },
    /** Drops every held exchange unsaved, e.g. when no tab is monitored any more. */
    clear() {
      for (const exchange of held.values())
        for (const handle of exchange.timers) timers.clearTimeout(handle)
      held.clear()
      byRequestId.clear()
      for (const handle of missedReportTimers) timers.clearTimeout(handle)
      missedReportTimers.clear()
      missedReports.clear()
    },
  }
}

function toCapturedRequest(
  { id, tabId, matchedPattern, web, page }: Exchange,
  timedOut: boolean,
): CapturedRequest {
  const method = web?.method ?? (page as PageRequestObserved).method
  const url = web?.url ?? (page as PageRequestObserved).url
  const sentAt = Math.min(web?.sentAt ?? Infinity, page?.sentAt ?? Infinity)
  const resourceType = web?.resourceType ?? (page?.via === 'sendBeacon' ? 'ping' : 'xmlhttprequest')
  const request: CapturedRequest = {
    id,
    tabId,
    method,
    url,
    query: new URL(url).search.slice(1),
    sentAt,
    matchedPattern,
    resourceType,
  }
  const upper = method.toUpperCase()
  // The page-hook reads Blob bodies (sendBeacon) that webRequest cannot.
  const requestBody =
    upper === 'GET' || upper === 'HEAD' ? undefined : page?.requestBody || web?.requestBody
  if (requestBody !== undefined) request.requestBody = requestBody
  if (web?.initiator) request.initiator = web.initiator

  if (web?.requestHeaders) request.requestHeaders = web.requestHeaders
  else if (page) {
    request.requestHeaders = headerList(page.requestHeaders)
    request.requestHeadersSource = 'pageHook'
  }

  const outcome = web?.outcome
  if (outcome?.statusCode !== undefined) Object.assign(request, withoutUndefined(outcome))
  else if (page?.response) {
    request.statusCode = page.response.status
    request.responseHeaders = headerList(page.response.headers)
    request.responseHeadersSource = 'pageHook'
  }
  if (outcome?.error !== undefined) request.error = outcome.error
  else if (timedOut && request.statusCode === undefined) request.error = CAPTURE_TIMEOUT_ERROR
  if (page?.response?.body !== undefined) request.responseBody = page.response.body
  if (page?.response?.bodyTruncated) request.responseBodyTruncated = true
  return request
}

const headerList = (headers: Record<string, string>): HttpHeader[] =>
  Object.entries(headers).map(([name, value]) => ({ name, value }))

const withoutUndefined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>
