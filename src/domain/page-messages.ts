// Messages between the page-hook, the bridge and the background (#7, SOURCE §4.2, §5.2).
// Everything here comes from the page, so the bridge size-checks it and the background
// type-checks it.
import {
  type ConsoleLevel,
  type ConsoleSource,
  MAX_CONSOLE_ARGS,
  type SourceLocation,
} from './console'

/** The browser API the page-hook saw the request through. */
export type PageHookApi = 'sendBeacon' | 'fetch' | 'xhr'

export interface PageResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  /** Absent when the response is opaque or not text-like. */
  body?: string
  bodyTruncated: boolean
}

/** One request seen by the page-hook, sent once it settles (no `response` if it failed or was a beacon). */
export interface PageRequestObserved {
  type: 'PAGE_REQUEST_OBSERVED'
  hookId: string
  via: PageHookApi
  method: string
  url: string
  requestHeaders: Record<string, string>
  requestBody?: string
  sentAt: number
  sourceUrl: string
  response?: PageResponse
}

/** One console call, uncaught exception or unhandled rejection; `pageUrl` is added by the bridge (SOURCE §13.1). */
export interface ConsoleObserved extends SourceLocation {
  type: 'CONSOLE_OBSERVED'
  level: ConsoleLevel
  source: ConsoleSource
  message: string
  args: string[]
  stack?: string
  timestamp: number
  pageUrl: string
}

/** window.postMessage marker the bridge uses to hand the page-hook its private port. */
export const PAGE_HOOK_INIT = 'tracer:INIT'
export type PageHookInit = { type: typeof PAGE_HOOK_INIT; patterns: string[] }

/** Bridge → page-hook, over the private port. */
export type PatternsChanged = { type: 'PATTERNS_CHANGED'; patterns: string[] }

/** Page-hook → bridge, over the private port: the page called `history.pushState` at `at`. */
export type HistoryPushed = { type: 'HISTORY_PUSHED'; at: number }

/** Bridge → background: the frame's Route changed. `url` is read in the ISOLATED world. */
export type RouteChanged = { type: 'ROUTE_CHANGED'; url: string; at: number }

/** Background guard on Route changes; unknown keys are an error (#5). */
export const isRouteChanged = (value: unknown): value is RouteChanged =>
  isRecord(value) &&
  onlyKeys(value, ROUTE_KEYS) &&
  value.type === 'ROUTE_CHANGED' &&
  maxLength(value.url, 8 * KB) &&
  Number.isFinite(value.at)

const ROUTE_KEYS = new Set(['type', 'url', 'at'])

/** Bridge → background; answered with whether the sender's tab is monitored. */
export type IsTabMonitored = { type: 'IS_TAB_MONITORED' }

/** Background → bridge, through chrome.tabs.sendMessage. */
export type TabMonitoringMessage = { type: 'TAB_MONITORING_STARTED' | 'TAB_MONITORING_STOPPED' }

const KB = 1024
export const RESPONSE_BODY_LIMIT = 100 * KB
export const REQUEST_BODY_LIMIT = 256 * KB

/** The §4.2 size limits the bridge applies before relaying. */
export function withinBridgeLimits(message: PageRequestObserved): boolean {
  const { hookId, method, url, requestHeaders, requestBody, sourceUrl, response } = message
  return (
    maxLength(hookId, 64) &&
    maxLength(url, 8 * KB) &&
    maxLength(method, 32) &&
    headersWithinLimits(requestHeaders) &&
    (requestBody === undefined || maxLength(requestBody, REQUEST_BODY_LIMIT)) &&
    maxLength(sourceUrl, 8 * KB) &&
    (response === undefined ||
      (Number.isInteger(response.status) &&
        response.status >= 100 &&
        response.status <= 599 &&
        maxLength(response.statusText, KB) &&
        headersWithinLimits(response.headers) &&
        (response.body === undefined || maxLength(response.body, RESPONSE_BODY_LIMIT))))
  )
}

/** The §4.2 console limits the bridge applies before relaying a Console Entry. */
export function withinConsoleLimits(message: ConsoleObserved): boolean {
  const { message: text, args, stack, sourceUrl } = message
  return (
    maxLength(text, CONSOLE_TEXT_LIMIT) &&
    Array.isArray(args) &&
    args.length <= MAX_CONSOLE_ARGS &&
    args.every((arg) => maxLength(arg, CONSOLE_TEXT_LIMIT)) &&
    (stack === undefined || maxLength(stack, CONSOLE_TEXT_LIMIT)) &&
    (sourceUrl === undefined || maxLength(sourceUrl, 8 * KB))
  )
}

const CONSOLE_TEXT_LIMIT = 32 * KB

const MAX_HEADERS = 200

/** At most 200 headers, each name and value together within 8 KB. */
const headersWithinLimits = (headers: Record<string, string>) => {
  if (typeof headers !== 'object' || headers === null) return false
  const entries = Object.entries(headers)
  return (
    entries.length <= MAX_HEADERS &&
    entries.every(([name, value]) => name.length + String(value).length <= 8 * KB)
  )
}

const maxLength = (value: unknown, max: number) => typeof value === 'string' && value.length <= max

const REQUEST_KEYS = new Set([
  'type',
  'hookId',
  'via',
  'method',
  'url',
  'requestHeaders',
  'requestBody',
  'sentAt',
  'sourceUrl',
  'response',
])
const RESPONSE_KEYS = new Set(['status', 'statusText', 'headers', 'body', 'bodyTruncated'])
const CHANNELS = new Set(['sendBeacon', 'fetch', 'xhr'])

/** Background guard on bridge messages; unknown keys are an error (#5). */
export function isPageRequestObserved(value: unknown): value is PageRequestObserved {
  if (!isRecord(value) || !onlyKeys(value, REQUEST_KEYS)) return false
  const { type, hookId, via, method, url, requestHeaders, requestBody, sentAt, sourceUrl } = value
  return (
    type === 'PAGE_REQUEST_OBSERVED' &&
    typeof hookId === 'string' &&
    CHANNELS.has(via as string) &&
    typeof method === 'string' &&
    typeof url === 'string' &&
    URL.canParse(url) &&
    isStringRecord(requestHeaders) &&
    (requestBody === undefined || typeof requestBody === 'string') &&
    typeof sentAt === 'number' &&
    typeof sourceUrl === 'string' &&
    (value.response === undefined || isPageResponse(value.response))
  )
}

function isPageResponse(value: unknown): value is PageResponse {
  if (!isRecord(value) || !onlyKeys(value, RESPONSE_KEYS)) return false
  const { status, statusText, headers, body, bodyTruncated } = value
  return (
    typeof status === 'number' &&
    typeof statusText === 'string' &&
    isStringRecord(headers) &&
    (body === undefined || typeof body === 'string') &&
    typeof bodyTruncated === 'boolean'
  )
}

const CONSOLE_KEYS = new Set([
  'type',
  'level',
  'source',
  'message',
  'args',
  'stack',
  'sourceUrl',
  'lineNumber',
  'columnNumber',
  'timestamp',
  'pageUrl',
])
const LEVELS = new Set(['error', 'warn', 'info', 'log'])
const SOURCES = new Set(['console', 'exception', 'rejection'])

/** Background guard on Console Entries from the bridge; unknown keys are an error (#5). */
export function isConsoleObserved(value: unknown): value is ConsoleObserved {
  if (!isRecord(value) || !onlyKeys(value, CONSOLE_KEYS)) return false
  const { type, level, source, message, args, stack, sourceUrl, lineNumber, columnNumber } = value
  const optional = (field: unknown, type: 'string' | 'number') =>
    field === undefined || typeof field === type
  return (
    type === 'CONSOLE_OBSERVED' &&
    LEVELS.has(level as string) &&
    SOURCES.has(source as string) &&
    typeof message === 'string' &&
    Array.isArray(args) &&
    args.every((arg) => typeof arg === 'string') &&
    optional(stack, 'string') &&
    optional(sourceUrl, 'string') &&
    optional(lineNumber, 'number') &&
    optional(columnNumber, 'number') &&
    Number.isFinite(value.timestamp) &&
    typeof value.pageUrl === 'string'
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const onlyKeys = (value: Record<string, unknown>, allowed: Set<string>) =>
  Object.keys(value).every((key) => allowed.has(key))

const isStringRecord = (value: unknown) =>
  isRecord(value) && Object.values(value).every((v) => typeof v === 'string')
