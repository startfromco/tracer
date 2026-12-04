import { type ReactNode, useContext } from 'react'
import type { CapturedRequest, HttpHeader } from '../domain/captured-request'
import { anyMatches } from '../domain/find'
import { FindFilter } from './FindBar'
import { WaitingForResponse } from './ResponseView'
import { REVEAL } from './ui/cn'
import { CopyButton } from './ui/copy-button'

/** The Headers tab (SOURCE.md §8.7). */
export function HeadersView({
  request,
  inFlight,
}: {
  request: CapturedRequest
  inFlight?: boolean
}) {
  return (
    <div className="flex flex-col gap-6">
      <HeaderSection
        title="Request headers"
        headers={request.requestHeaders}
        pageHookOnly={request.requestHeadersSource === 'pageHook'}
        empty="No request headers were recorded."
      />
      <HeaderSection
        title="Response headers"
        headers={request.responseHeaders}
        pageHookOnly={request.responseHeadersSource === 'pageHook'}
        empty={inFlight ? <WaitingForResponse /> : 'No response headers were recorded.'}
      />
    </div>
  )
}

function HeaderSection({
  title,
  headers = [],
  pageHookOnly,
  empty,
}: {
  title: string
  headers?: HttpHeader[]
  pageHookOnly: boolean
  empty: ReactNode
}) {
  const filter = useContext(FindFilter)
  const shown = filter ? headers.filter((h) => anyMatches([h.name, h.value], filter)) : headers
  return (
    <section aria-label={title}>
      <h2 className="font-semibold">
        {title}{' '}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          {shown.length}
        </span>
      </h2>
      {pageHookOnly && (
        <p className="text-xs text-muted-foreground">
          Page-visible headers only; browser-managed and CORS-hidden headers are unavailable.
        </p>
      )}
      {headers.length === 0 ? (
        <div className="mt-1 text-muted-foreground">{empty}</div>
      ) : (
        <dl className="mt-1">
          {shown.map(({ name, value = '' }, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: names may repeat and the list never reorders
              key={index}
              className="group flex items-start gap-2 border-b px-2 py-1 last:border-b-0"
            >
              <dt className="w-2/5 shrink-0 font-mono text-xs break-all">{name}</dt>
              <dd className="min-w-0 flex-1 font-mono text-xs break-all">{value}</dd>
              <span className={REVEAL}>
                <CopyButton text={value} label={`Copy ${name}`} />
              </span>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
