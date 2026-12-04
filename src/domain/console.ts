// Console Entries (SOURCE §13.1, §13.2): how the page-hook writes console arguments down.

const KB = 1024

/** Each serialised argument is clipped to this in the page-hook (SOURCE §4.2). */
export const CONSOLE_ARG_LIMIT = 16 * KB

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
  // Tag and shape checks, not instanceof: the value may come from another frame's realm.
  if (Object.prototype.toString.call(value) === '[object Error]')
    return describeError(value as Error)
  const element = value as Partial<Element>
  if (element.nodeType === 1 && typeof element.tagName === 'string')
    return `<${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}>`
  return toJson(value) ?? String(value)
}

function describeError({ name, message, stack }: Error) {
  const head = `${name}: ${message}`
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
