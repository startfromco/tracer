import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  List,
  Pin,
  Search,
  Table2,
} from 'lucide-react'
import { useContext, useState } from 'react'
import { anyMatches } from '../domain/find'
import type { DecodedParam, ParamSection, Vendor } from '../domain/vendor'
import { FindFilter } from './FindBar'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { CopyButton } from './ui/copy-button'
import { Tooltip } from './ui/tooltip'

/** A recognised analytics Hit, decoded into labelled parameters (SOURCE.md §8.5). */
export function DecodedPayloadView({ vendor, payload }: { vendor: Vendor; payload: string }) {
  const events = vendor.decode(payload)
  // The selection belongs to one Payload; a new request starts back at its first Hit.
  const [selected, setSelected] = useState({ payload, index: 0 })
  const index = selected.payload === payload ? selected.index : 0
  const [filter, setFilter] = useState('')
  const [mode, setMode] = useState(() =>
    localStorage.getItem(VIEW_MODE_KEY) === 'card' ? 'card' : 'table',
  )
  const chooseMode = (next: 'table' | 'card') => {
    localStorage.setItem(VIEW_MODE_KEY, next)
    setMode(next)
  }
  const [pinnedKeys, togglePin] = useStoredList(PINNED_KEYS_KEY)
  const pins = { keys: pinnedKeys, toggle: togglePin }
  const hitParams = events[index]?.params ?? []
  const findFilter = useContext(FindFilter)
  // Find filters on the text each view shows, so a row never stays for a hidden wire key.
  const params = hitParams.filter(
    (param) =>
      matches(param, filter) &&
      (!findFilter ||
        anyMatches(
          [
            param.displayKey,
            param.label,
            mode === 'table' ? param.decodedValue : (param.prettyValue ?? param.decodedValue),
          ],
          findFilter,
        )),
  )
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
        {(['table', 'card'] as const).map((option) => {
          const [label, Icon] = option === 'table' ? ['Table view', Table2] : ['List view', List]
          return (
            <Tooltip key={option} label={label}>
              <Button
                variant="icon"
                aria-label={label}
                aria-pressed={mode === option}
                onClick={() => chooseMode(option)}
                className="aria-pressed:bg-accent"
              >
                <Icon />
              </Button>
            </Tooltip>
          )
        })}
        <CopyButton text={paramsToJson(params)} label="Copy all as JSON" />
      </div>
      {mode === 'table' ? (
        <ParamsTable params={params} sections={vendor.paramSections} pins={pins} />
      ) : (
        <ParamsList
          params={params}
          vendor={vendor}
          filtering={filter !== '' || findFilter !== ''}
          pins={pins}
        />
      )}
    </section>
  )
}

const VIEW_MODE_KEY = 'tracer:view-mode'
const EXPANDED_SECTIONS_KEY = 'tracer:expanded-sections'
const PINNED_KEYS_KEY = 'tracer:pinned-keys'

/** The Pinned Keys, as lower-cased display keys. */
export const readPinnedKeys = () => readList(PINNED_KEYS_KEY)

/** Pinned Keys are lower-cased display keys, shared by every later Payload. */
interface Pins {
  keys: readonly string[]
  toggle: (key: string) => void
}
const pinKey = (param: DecodedParam) => param.displayKey.toLowerCase()

/** A set of strings kept in `localStorage` as a JSON array; `toggle` adds or removes one. */
function useStoredList(key: string) {
  const [list, setList] = useState(() => readList(key))
  const toggle = (item: string) => {
    const next = list.includes(item) ? list.filter((i) => i !== item) : [...list, item]
    localStorage.setItem(key, JSON.stringify(next))
    setList(next)
  }
  return [list, toggle] as const
}

function readList(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter((i) => typeof i === 'string') : []
  } catch {
    return []
  }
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

// Below 35rem of container width every part is a block, so the Value stacks under the Key.
const WIDE = {
  table: '@[35rem]/params:table',
  head: '@[35rem]/params:table-header-group',
  body: '@[35rem]/params:table-row-group',
  row: '@[35rem]/params:table-row',
  cell: '@[35rem]/params:table-cell',
}

function ParamsTable({
  params,
  sections,
  pins,
}: {
  params: DecodedParam[]
  sections: ParamSection[]
  pins: Pins
}) {
  const plumbing = new Set(sections.filter((s) => s.plumbing).map((s) => s.id))
  const [sort, setSort] = useState<keyof typeof NEXT_SORT>('none')
  const direction = sort === 'descending' ? -1 : 1
  const sorted =
    sort === 'none'
      ? params
      : [...params].sort((a, b) => direction * a.displayKey.localeCompare(b.displayKey))
  const pinned = (param: DecodedParam) => pins.keys.includes(pinKey(param))
  const rows = [...sorted.filter(pinned), ...sorted.filter((p) => !pinned(p))]
  const SortIcon = SORT_ICON[sort]
  return (
    <div className="@container/params">
      <table className={cn('block w-full table-fixed border', WIDE.table)}>
        <thead className={cn('block', WIDE.head)}>
          <tr className={cn('block bg-muted text-left text-xs', WIDE.row)}>
            <th
              aria-sort={sort}
              className={cn('block px-2 py-1 font-semibold @[35rem]/params:w-2/5', WIDE.cell)}
            >
              <button
                type="button"
                onClick={() => setSort(NEXT_SORT[sort])}
                className="inline-flex items-center gap-1 [&_svg]:size-3"
              >
                Key <SortIcon aria-hidden />
              </button>
            </th>
            <th className={cn('hidden px-2 py-1 font-semibold @[35rem]/params:w-3/5', WIDE.cell)}>
              Value
            </th>
          </tr>
        </thead>
        <tbody className={cn('block', WIDE.body)}>
          {rows.map((param) => (
            <tr
              // Keys may repeat within a Hit; the reading-order index keeps focus through re-sorts.
              key={params.indexOf(param)}
              className={cn(
                'group block border-t',
                WIDE.row,
                plumbing.has(param.section) && 'text-muted-foreground',
                pinned(param) && 'bg-accent',
              )}
            >
              <td className={cn('block px-2 pt-1 align-top @[35rem]/params:pb-1', WIDE.cell)}>
                <code className="block font-mono text-xs break-all">{param.displayKey}</code>
                {param.label && (
                  <span className="block text-xs text-muted-foreground">{param.label}</span>
                )}
              </td>
              <td
                className={cn(
                  'relative block px-2 pb-1 align-top font-mono text-xs break-all @[35rem]/params:pt-1',
                  WIDE.cell,
                )}
              >
                <Tooltip
                  label={
                    <span className="block max-h-80 max-w-80 overflow-auto font-mono whitespace-pre-wrap break-all">
                      {param.prettyValue ?? param.decodedValue}
                    </span>
                  }
                >
                  {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focus opens the full-value tooltip */}
                  <span tabIndex={0} className="line-clamp-3">
                    {param.decodedValue}
                  </span>
                </Tooltip>
                <RowActions param={param} pins={pins} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Grouped by the Vendor's reading-order sections, Pinned first; JSON values sit in a scrollable block. */
function ParamsList({
  params,
  vendor,
  filtering,
  pins,
}: {
  params: DecodedParam[]
  vendor: Vendor
  filtering: boolean
  pins: Pins
}) {
  const [expanded, toggleExpanded] = useStoredList(EXPANDED_SECTIONS_KEY)
  const pinned = params.filter((p) => pins.keys.includes(pinKey(p)))
  const unpinned = params.filter((p) => !pinned.includes(p))
  const sections = [
    { id: 'pinned', title: 'Pinned', plumbing: false, rows: pinned },
    ...vendor.paramSections.map((s) => ({
      ...s,
      rows: unpinned.filter((p) => p.section === s.id),
    })),
  ]
  return (
    <div className="flex flex-col gap-2">
      {sections.map((section) => {
        const { rows } = section
        if (rows.length === 0) return null
        const id = `${vendor.id}:${section.id}`
        const open = !section.plumbing || filtering || expanded.includes(id)
        const tinted = section === sections[0]
        const heading = (
          <>
            {section.title} <span className="font-normal text-muted-foreground">{rows.length}</span>
          </>
        )
        return (
          <section
            key={section.id}
            aria-label={section.title}
            className={cn('border', tinted && 'bg-accent')}
          >
            <h3 className={cn('px-2 py-1 text-xs font-semibold', !tinted && 'bg-muted')}>
              {section.plumbing ? (
                <button
                  type="button"
                  aria-expanded={open}
                  disabled={filtering}
                  onClick={() => toggleExpanded(id)}
                  className="inline-flex items-center gap-1 [&_svg]:size-3"
                >
                  <ChevronRight aria-hidden className={cn(open && 'rotate-90')} />
                  {heading}
                </button>
              ) : (
                heading
              )}
            </h3>
            {open && (
              <dl className={cn(section.plumbing && 'text-muted-foreground')}>
                {rows.map((param, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: keys may repeat within a Hit
                  <div key={i} className="group relative border-t px-2 py-1">
                    <dt>
                      <code className="font-mono text-xs break-all">{param.displayKey}</code>
                      {param.label && (
                        <span className="ml-2 text-xs text-muted-foreground">{param.label}</span>
                      )}
                    </dt>
                    <dd className="font-mono text-xs break-all">
                      {param.prettyValue === undefined ? (
                        param.decodedValue
                      ) : (
                        <pre className="mt-0.5 max-h-40 overflow-auto bg-muted p-1.5">
                          {param.prettyValue}
                        </pre>
                      )}
                    </dd>
                    <RowActions param={param} pins={pins} />
                  </div>
                ))}
              </dl>
            )}
          </section>
        )
      })}
    </div>
  )
}

// Hover or focus reveals a row action; touch devices have no hover, so it always shows there.
const REVEAL =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'

/** Pin and Copy value float over the row's top-right corner; Pin stays visible while pinned. */
function RowActions({ param, pins }: { param: DecodedParam; pins: Pins }) {
  const pinned = pins.keys.includes(pinKey(param))
  const surface = pinned ? 'bg-accent' : 'bg-background'
  return (
    <div className="absolute top-0.5 right-0.5 flex">
      <span className={cn(surface, !pinned && REVEAL)}>
        <Tooltip label={pinned ? 'Unpin' : 'Pin to top'}>
          <Button
            variant="icon"
            aria-label="Pin parameter"
            aria-pressed={pinned}
            onClick={() => pins.toggle(pinKey(param))}
          >
            <Pin />
          </Button>
        </Tooltip>
      </span>
      <span className={cn(surface, REVEAL)}>
        <CopyButton text={param.decodedValue} label="Copy value" />
      </span>
    </div>
  )
}
