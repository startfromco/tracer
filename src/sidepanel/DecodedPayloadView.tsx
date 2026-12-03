import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react'
import { useState } from 'react'
import type { DecodedParam, Vendor } from '../domain/vendor'
import { cn } from './ui/cn'
import { CopyButton } from './ui/copy-button'

/** A recognised analytics Hit, decoded into labelled parameters (SOURCE.md §8.5). */
export function DecodedPayloadView({ vendor, payload }: { vendor: Vendor; payload: string }) {
  const events = vendor.decode(payload)
  // The selection belongs to one Payload; a new request starts back at its first Hit.
  const [selected, setSelected] = useState({ payload, index: 0 })
  const index = selected.payload === payload ? selected.index : 0
  const [filter, setFilter] = useState('')
  const hitParams = events[index]?.params ?? []
  const params = hitParams.filter((param) => matches(param, filter))
  return (
    <section className="flex flex-col gap-2">
      {events.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {events.map((event, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: Hits never reorder
              key={i}
              type="button"
              aria-pressed={i === index}
              onClick={() => setSelected({ payload, index: i })}
              className={cn(
                'px-1.5 py-0.5 font-mono text-xs',
                i === index ? 'bg-accent text-accent-foreground' : 'text-foreground',
              )}
            >
              {i + 1}. {event.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1">
        <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 bg-muted px-2 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 shrink-0" aria-hidden />
          <input
            type="search"
            aria-label="Filter parameters"
            placeholder="Filter by key or value…"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
          />
        </label>
        <CopyButton text={paramsToJson(hitParams)} label="Copy all as JSON" />
      </div>
      <ParamsTable params={params} />
    </section>
  )
}

function paramsToJson(params: DecodedParam[]) {
  const entries = params.map((p) => [
    p.displayKey,
    p.valueType === 'json' ? JSON.parse(p.decodedValue) : p.decodedValue,
  ])
  return JSON.stringify(Object.fromEntries(entries), null, 2)
}

function matches(param: DecodedParam, filter: string) {
  const needle = filter.toLowerCase()
  return [param.key, param.displayKey, param.decodedValue, param.prettyValue, param.label].some(
    (text) => text?.toLowerCase().includes(needle),
  )
}

const NEXT_SORT = { none: 'ascending', ascending: 'descending', descending: 'none' } as const
const SORT_ICON = { none: ArrowUpDown, ascending: ArrowUp, descending: ArrowDown }

function ParamsTable({ params }: { params: DecodedParam[] }) {
  const [sort, setSort] = useState<keyof typeof NEXT_SORT>('none')
  const direction = sort === 'descending' ? -1 : 1
  const rows =
    sort === 'none'
      ? params
      : [...params].sort((a, b) => direction * a.displayKey.localeCompare(b.displayKey))
  const SortIcon = SORT_ICON[sort]
  return (
    <table className="w-full table-fixed border">
      <thead>
        <tr className="bg-muted text-left text-xs">
          <th aria-sort={sort} className="w-2/5 px-2 py-1 font-semibold">
            <button
              type="button"
              onClick={() => setSort(NEXT_SORT[sort])}
              className="inline-flex items-center gap-1 [&_svg]:size-3"
            >
              Key <SortIcon aria-hidden />
            </button>
          </th>
          <th className="w-3/5 px-2 py-1 font-semibold">Value</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((param, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: keys may repeat within a Hit
          <tr key={i} className="border-t">
            <td className="px-2 py-1 align-top">
              <code className="block font-mono text-xs break-all">{param.displayKey}</code>
              {param.label && (
                <span className="block text-xs text-muted-foreground">{param.label}</span>
              )}
            </td>
            <td className="px-2 py-1 align-top font-mono text-xs break-all">
              {param.decodedValue}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
