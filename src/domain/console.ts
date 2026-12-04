// Console Entries (SOURCE §13.1, §13.2): how the page-hook writes console arguments down.

import { anyMatches } from './find'

const KB = 1024

/** Each serialised argument is clipped to this in the page-hook (SOURCE §4.2). */
export const CONSOLE_ARG_LIMIT = 16 * KB

/** At most this many arguments of one console call are kept (SOURCE §4.2). */
export const MAX_CONSOLE_ARGS = 20

/** A console argument as text: what a bug report would quote. Never throws. */
export function serialiseArg(value: unknown): string {
  try {
    return describe(value).slice(0, CONSOLE_ARG_LIMIT)
  } catch {
    return '[Unserialisable]'
  }
}

function describe(value: unknown): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'object':
      break
    case 'undefined':
      return 'undefined'
    case 'string':
      return value
    case 'bigint':
      return `${value}n`
    case 'symbol':
      return value.toString()
    case 'function':
      return `[Function: ${value.name || 'anonymous'}]`
    default:
      return String(value)
  }
  // A shape check, not instanceof, for the same reason as isError.
  if (isError(value)) return describeError(value)
  const element = value as Partial<Element>
  if (element.nodeType === 1 && typeof element.tagName === 'string')
    return `<${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}>`
  return toJson(value) ?? String(value)
}

/** A tag check, not instanceof: the value may come from another frame's realm. */
export const isError = (value: unknown): value is Error =>
  Object.prototype.toString.call(value) === '[object Error]'

export const errorHead = ({ name, message }: Error) => `${name}: ${message}`

function describeError(error: Error) {
  const { stack } = error
  const head = errorHead(error)
  if (!stack) return head
  // V8 starts the stack with the head already; other engines do not.
  return stack.startsWith(head) ? stack : `${head}\n${stack}`
}

/** 2-space JSON; a value that contains itself is written as `[Circular]`. */
function toJson(value: object): string | undefined {
  const ancestors: unknown[] = []
  return JSON.stringify(
    value,
    function (this: unknown, _key, child: unknown) {
      if (typeof child === 'bigint') return `${child}n`
      if (typeof child !== 'object' || child === null) return child
      // `this` holds `child`, so everything deeper than `this` is a finished sibling branch.
      while (ancestors.length > 0 && ancestors.at(-1) !== this) ancestors.pop()
      if (ancestors.includes(child)) return '[Circular]'
      ancestors.push(child)
      return child
    },
    2,
  )
}

export interface SourceLocation {
  sourceUrl?: string
  lineNumber?: number
  columnNumber?: number
}

// `at fn (url:line:col)`, `at url:line:col` (V8) or `fn@url:line:col` (Firefox, Safari).
const FRAME = /(?:\(|@|at )([^\s()@]+):(\d+):(\d+)\)?$/

/** Where the top frame of `stack` outside any extension is, or nothing if none is. */
export function topFrame(stack: string | undefined): SourceLocation {
  for (const line of stack?.split('\n') ?? []) {
    const match = FRAME.exec(line.trim())
    if (!match || match[1].startsWith('chrome-extension://')) continue
    return { sourceUrl: match[1], lineNumber: Number(match[2]), columnNumber: Number(match[3]) }
  }
  return {}
}

export type ConsoleLevel = 'error' | 'warn' | 'info' | 'log'

/** A console call, an uncaught exception (window `error`) or an unhandled rejection. */
export type ConsoleSource = 'console' | 'exception' | 'rejection'

/** One Console Entry as the background keeps it; `count` consecutive duplicates collapse into it. */
export interface ConsoleEntry extends SourceLocation {
  id: string
  level: ConsoleLevel
  source: ConsoleSource
  message: string
  args: string[]
  stack?: string
  pageUrl: string
  timestamp: number
  lastTimestamp: number
  count: number
}

export type NewConsoleEntry = Omit<ConsoleEntry, 'count' | 'lastTimestamp'>

/** A tab's Console Entries, oldest first; `truncated` once any were dropped. */
export interface ConsoleBuffer {
  entries: ConsoleEntry[]
  truncated: boolean
}

export const MAX_CONSOLE_ENTRIES = 500

export const EMPTY_CONSOLE: ConsoleBuffer = { entries: [], truncated: false }

/** The panel's copy with an entry the background sent: a counted duplicate keeps its id, so it replaces its entry in place. */
export function mergeConsoleEntry(
  { entries }: ConsoleBuffer,
  entry: ConsoleEntry,
  truncated: boolean,
): ConsoleBuffer {
  return {
    entries: entries.some(({ id }) => id === entry.id)
      ? entries.map((old) => (old.id === entry.id ? entry : old))
      : [...entries, entry].slice(-MAX_CONSOLE_ENTRIES),
    truncated,
  }
}

const SAME_KEYS = [
  'level',
  'source',
  'message',
  'stack',
  'sourceUrl',
  'lineNumber',
  'columnNumber',
  'pageUrl',
] as const

/** `buffer` with `entry` added: counted into the last entry if they are the same (SOURCE §13.2). */
export function addConsoleEntry(buffer: ConsoleBuffer, entry: NewConsoleEntry): ConsoleBuffer {
  const last = buffer.entries.at(-1)
  if (last && SAME_KEYS.every((key) => last[key] === entry[key])) {
    const counted = { ...last, count: last.count + 1, lastTimestamp: entry.timestamp }
    return { ...buffer, entries: [...buffer.entries.slice(0, -1), counted] }
  }
  const entries = [...buffer.entries, { ...entry, count: 1, lastTimestamp: entry.timestamp }]
  const over = entries.length - MAX_CONSOLE_ENTRIES
  return over > 0
    ? { entries: entries.slice(over), truncated: true }
    : { entries, truncated: buffer.truncated }
}

/** True when `query` appears, ignoring case, in the entry's message, stack, URLs or arguments (SOURCE §13.3). */
export function consoleEntryMatches(entry: ConsoleEntry, query: string): boolean {
  const needle = query.trim()
  const { message, stack, sourceUrl, pageUrl, args } = entry
  return !needle || anyMatches([message, stack, sourceUrl, pageUrl, ...args], needle)
}

/** `url:line:col`, with what is known of it. */
export const sourceLocation = ({ sourceUrl, lineNumber, columnNumber }: SourceLocation) =>
  [sourceUrl, lineNumber, columnNumber].filter((part) => part !== undefined).join(':')

/** `filename:line` for a row; the full URL goes in its tooltip. */
export function shortLocation({ sourceUrl, lineNumber }: SourceLocation): string | undefined {
  if (!sourceUrl) return undefined
  let name = sourceUrl
  try {
    const url = new URL(sourceUrl)
    name = url.pathname.split('/').at(-1) || url.host
  } catch {}
  return lineNumber === undefined ? name : `${name}:${lineNumber}`
}

const CLAMP_CHARS = 120

/** True when a row has more to show than its clamped message (SOURCE §13.3). */
export const isExpandable = ({ stack, args, sourceUrl, message }: ConsoleEntry) =>
  Boolean(stack || sourceUrl) ||
  args.length > 1 ||
  message.includes('\n') ||
  message.length > CLAMP_CHARS

/** The entry written out for a bug report (SOURCE §13.3). */
export function consoleEntryText(entry: ConsoleEntry): string {
  const { level, timestamp, count, message, args, sourceUrl, pageUrl, stack } = entry
  const header = `[${level.toUpperCase()}] ${new Date(timestamp).toISOString()}`
  return [
    count > 1 ? `${header} (×${count})` : header,
    message,
    ...(args.length > 1 ? ['Arguments:', ...args] : []),
    ...(sourceUrl ? [`Source: ${sourceLocation(entry)}`] : []),
    `Page: ${pageUrl}`,
    ...(stack ? [stack] : []),
  ].join('\n')
}
