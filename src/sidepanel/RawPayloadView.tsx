import { type ReactNode, useContext } from 'react'
import { anyMatches, filterJson, filterLines } from '../domain/find'
import { detectValueType, hitPairs, safeDecode, splitHits } from '../domain/hit'
import { FindFilter } from './FindBar'
import { cn, REVEAL } from './ui/cn'
import { CopyButton } from './ui/copy-button'

/** A Payload that is not a recognised analytics Hit, shown raw (SOURCE.md §8.6). */
export function RawPayloadView({ payload }: { payload: string }) {
  if (payload === '')
    return <p className="text-muted-foreground">No payload was sent with this request.</p>
  if (prettyJson(payload) === undefined && payload.includes('='))
    return <Parameters payload={payload} />
  return <CodeBlock text={payload} label="Copy payload" />
}

/** Pretty-printed when `text` is a JSON object or array. */
const prettyJson = (text: string) => detectValueType(text).prettyValue

/** `text` in mono, pretty-printed and highlighted when it is JSON, with a Copy button. */
export function CodeBlock({
  text,
  label,
  className,
}: {
  text: string
  label: string
  className?: string
}) {
  const pretty = prettyJson(text)
  const filter = useContext(FindFilter)
  const shown = !filter
    ? (pretty ?? text)
    : pretty === undefined
      ? filterLines(text, filter)
      : (JSON.stringify(filterJson(JSON.parse(text), filter), null, 2) ?? '')
  return (
    <div className={cn('relative', className)}>
      <pre className="h-full overflow-auto bg-muted p-2 pr-8 font-mono text-xs whitespace-pre-wrap break-all">
        {pretty === undefined ? shown : <JsonTokens json={shown} />}
      </pre>
      <div className="absolute top-1 right-1">
        <CopyButton text={shown} label={label} />
      </div>
    </div>
  )
}

// Strings (a trailing `:` makes one a key), then literals, then numbers.
const JSON_TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

function JsonTokens({ json }: { json: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of json.matchAll(JSON_TOKEN)) {
    parts.push(json.slice(last, match.index))
    const [token, string, colon] = match
    if (string === undefined)
      parts.push(
        <span key={match.index} className="text-code-number">
          {token}
        </span>,
      )
    else if (colon !== undefined)
      parts.push(
        <span key={match.index} className="text-primary">
          {string}
        </span>,
        colon,
      )
    else
      parts.push(
        <span key={match.index} className="text-code-string">
          {string}
        </span>,
      )
    last = match.index + token.length
  }
  parts.push(json.slice(last))
  return parts
}

function Parameters({ payload }: { payload: string }) {
  const filter = useContext(FindFilter)
  const pairs = splitHits(payload)
    .flatMap(hitPairs)
    .map(([key, value]) => [safeDecode(key), safeDecode(value)])
    .filter((pair) => !filter || anyMatches(pair, filter))
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Parameters</h2>
        <CopyButton
          text={filter ? pairs.map((pair) => pair.join('=')).join('&') : payload}
          label="Copy raw payload"
        />
      </div>
      <dl>
        {pairs.map(([key, value], index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: keys may repeat and the list never reorders
            key={index}
            className="group flex items-start gap-2 border-b px-2 py-1 last:border-b-0"
          >
            <dt className="w-2/5 shrink-0 font-mono text-xs break-all">{key}</dt>
            <dd className="min-w-0 flex-1 font-mono text-xs break-all">{value}</dd>
            <span className={REVEAL}>
              <CopyButton text={value} label={`Copy ${key}`} />
            </span>
          </div>
        ))}
      </dl>
    </section>
  )
}
