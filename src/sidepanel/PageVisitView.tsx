import { useRef, useState } from 'react'
import { plural, timeWithSeconds } from '../domain/format'
import type { PageItem } from '../domain/history'
import { hitPairs } from '../domain/hit'
import { FindBar, FindFilter } from './FindBar'
import { RawPayloadView } from './RawPayloadView'
import { CopyButton } from './ui/copy-button'

/** A Page Visit's Route and its query parameters, decoded as a pasted URL's would be. */
export function PageVisitView({ page: { visit } }: { page: PageItem }) {
  const query = URL.parse(visit.url)?.search.slice(1) ?? ''
  const searched = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState('')
  return (
    <FindFilter value={filter}>
      <FindBar target={searched} onFilter={setFilter} />
      <article ref={searched}>
        <h1 className="text-title leading-snug font-medium break-all font-mono">{visit.path}</h1>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          {visit.hostname} · {plural(hitPairs(query).length, 'parameter')} ·{' '}
          {timeWithSeconds(visit.startedAt)}
        </p>
        <section aria-label="Route" className="mt-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 font-mono text-xs break-all">{visit.url}</span>
          <CopyButton text={visit.url} label="Copy Route" />
        </section>
        <div className="mt-3">
          {query ? (
            <RawPayloadView payload={query} />
          ) : (
            <p className="text-muted-foreground">This Route has no query parameters.</p>
          )}
        </div>
      </article>
    </FindFilter>
  )
}
