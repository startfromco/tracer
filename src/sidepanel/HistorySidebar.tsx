import { Camera, ChevronDown, ChevronRight, Pin, Radio, Search } from 'lucide-react'
import { useRef } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import {
  type HistoryDay,
  type HistorySection,
  isSnapshotItem,
  type SnapshotItem,
} from '../domain/history'
import { recordingOffset } from '../domain/recording-list'
import { describeRequest } from './RequestDetails'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { Spinner } from './ui/spinner'
import { Tooltip } from './ui/tooltip'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
export type Row = CapturedRequest & { inFlight?: true }

/** HH:MM:SS, as the history rows and the capture lamp show times. */
export const timeWithSeconds = (time: number) =>
  new Date(time).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })

/**
 * The history list (SOURCE.md §10.3): a Pinned section, then days, then collapsible Page Visit
 * sections. `onPick` follows a click or Enter.
 */
export function HistorySidebar({
  days,
  collapsed,
  onToggle,
  selectedId,
  onSelect,
  onPick,
  pinnedRows,
  order,
  onTogglePin,
  label = 'Captured requests',
  offsetFrom,
}: {
  /** Days with an empty label get no day header; only a timeline has Snapshots. */
  days: HistoryDay<Row | SnapshotItem>[]
  collapsed: ReadonlySet<string>
  onToggle: (sectionKey: string) => void
  selectedId?: string
  /** A Snapshot selected opens in the viewer. */
  onSelect: (item: Row | SnapshotItem) => void
  onPick: () => void
  /** Pinned requests, kept out of `days`. */
  pinnedRows: Row[]
  /** The rows in the order the arrow keys walk. */
  order: (Row | SnapshotItem)[]
  /** Rows get a Pin button only with this. */
  onTogglePin?: (id: string) => void
  label?: string
  /** Rows show their offset from this time instead of their Sent Time. */
  offsetFrom?: number
}) {
  const list = useRef<HTMLDivElement>(null)
  const step = (row: Row | SnapshotItem, by: 1 | -1) => {
    const next = order[order.indexOf(row) + by]
    if (!next) return
    onSelect(next)
    // Focus moves with the selection.
    list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }
  const row = (request: Row | SnapshotItem) =>
    isSnapshotItem(request) ? (
      <SnapshotRow
        key={request.id}
        item={request}
        selected={request.id === selectedId}
        offsetFrom={offsetFrom ?? 0}
        onPick={() => {
          onSelect(request)
          onPick()
        }}
        onStep={(by) => step(request, by)}
      />
    ) : (
      <HistoryRow
        key={request.id}
        row={request}
        selected={request.id === selectedId}
        pinned={pinnedRows.includes(request)}
        onTogglePin={onTogglePin && (() => onTogglePin(request.id))}
        offsetFrom={offsetFrom}
        onPick={() => {
          onSelect(request)
          onPick()
        }}
        onStep={(by) => step(request, by)}
      />
    )
  return (
    <div ref={list} aria-label={label} role="listbox">
      {pinnedRows.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group", not a fieldset.
        <div role="group" aria-label="Pinned" className="divide-y border-b">
          <p aria-hidden className="bg-muted px-2 py-1 font-semibold">
            Pinned
          </p>
          {pinnedRows.map(row)}
        </div>
      )}
      {days.map((day) => (
        <div key={day.label} role="presentation">
          {day.label && <p className="border-b bg-muted px-2 py-1 font-semibold">{day.label}</p>}
          {day.sections.map((section) => (
            <Section
              key={section.key}
              section={section}
              open={!collapsed.has(section.key)}
              onToggle={() => onToggle(section.key)}
            >
              {section.requests.map(row)}
            </Section>
          ))}
        </div>
      ))}
    </div>
  )
}

/** A Page Visit section, open by default; requests without a Page Visit get no header. */
function Section({
  section: { visit },
  open,
  onToggle,
  children,
}: {
  section: HistorySection<unknown>
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  if (!visit) return <div className="divide-y border-b">{children}</div>
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group", not a fieldset.
    <div role="group" aria-label={visit.path} className="border-b">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-start gap-1 px-2 py-1 text-left"
      >
        <Chevron aria-hidden className="mt-0.5 size-3 shrink-0" />
        <span className="min-w-0">
          <span className="block truncate font-mono font-semibold">{visit.path}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {timeWithSeconds(visit.startedAt)} · {visit.hostname} · {visit.analytics} analytics ·{' '}
            {visit.api} API
          </span>
        </span>
      </button>
      {open && <div className="divide-y">{children}</div>}
    </div>
  )
}

/** A Snapshot in a timeline; picking it opens the Snapshot viewer. */
function SnapshotRow({
  item,
  selected,
  offsetFrom,
  onPick,
  onStep,
}: {
  item: SnapshotItem
  selected: boolean
  offsetFrom: number
  onPick: () => void
  onStep: (by: 1 | -1) => void
}) {
  return (
    <div
      role="option"
      data-id={item.id}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onPick()
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
          onStep(event.key === 'ArrowDown' ? 1 : -1)
        else return
        event.preventDefault()
      }}
      className={cn(
        'flex cursor-default items-center gap-2 py-1 pr-2 pl-6',
        selected && 'bg-accent',
      )}
    >
      <Camera aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 truncate">Snapshot</p>
      <p className="text-xs text-muted-foreground tabular-nums">
        {recordingOffset(item.sentAt - offsetFrom)}
      </p>
    </div>
  )
}

function HistoryRow({
  row,
  selected,
  pinned,
  onTogglePin,
  onPick,
  onStep,
  offsetFrom,
}: {
  row: Row
  selected: boolean
  pinned: boolean
  onTogglePin?: () => void
  offsetFrom?: number
  onPick: () => void
  onStep: (by: 1 | -1) => void
}) {
  const { vendor, title } = describeRequest(row)
  return (
    <Tooltip
      delayDuration={400}
      disableHoverableContent
      label={
        <span className="block max-w-80">
          <span className="block">{title}</span>
          <span className="block font-mono">{row.method}</span>
          {row.url && <span className="block font-mono break-all">{row.url}</span>}
        </span>
      }
    >
      <div
        role="option"
        data-id={row.id}
        aria-selected={selected}
        tabIndex={selected ? 0 : -1}
        onClick={onPick}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') onPick()
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            onStep(event.key === 'ArrowDown' ? 1 : -1)
          else return
          event.preventDefault()
        }}
        className={cn(
          'group flex cursor-default items-center gap-2 py-1 pr-2 pl-6',
          (selected || pinned) && 'bg-accent',
        )}
      >
        <div className="min-w-0 flex-1">
          <p data-title className="truncate">
            {title}
          </p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
            {row.source === 'manual' ? (
              'Pasted'
            ) : (
              <>
                {row.inFlight ? (
                  <span role="img" aria-label="In flight" className="inline-flex">
                    <Spinner />
                  </span>
                ) : (
                  <span role="img" aria-label="Captured" className="inline-flex">
                    <Radio aria-hidden className="size-3" />
                  </span>
                )}
                {offsetFrom === undefined
                  ? timeWithSeconds(row.sentAt)
                  : recordingOffset(row.sentAt - offsetFrom)}
              </>
            )}
          </p>
        </div>
        <Badge>{vendor?.shortName ?? 'API'}</Badge>
        {onTogglePin && (
          <Button
            variant="icon"
            aria-label={pinned ? 'Unpin' : 'Pin'}
            aria-pressed={pinned}
            onClick={(event) => {
              event.stopPropagation()
              onTogglePin()
            }}
            className={cn(
              !pinned && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
            )}
          >
            <Pin />
          </Button>
        )}
      </div>
    </Tooltip>
  )
}

/** The history search field and kind chips (SOURCE.md §10.3); chips show only with more than one kind. */
export function HistoryFilters({
  search,
  onSearch,
  visible,
  total,
  kinds,
  kind,
  onKind,
}: {
  search: string
  onSearch: (search: string) => void
  visible: number
  total: number
  kinds: string[]
  kind?: string
  onKind: (kind?: string) => void
}) {
  return (
    <div className="space-y-1 border-b p-2">
      <label className="flex h-7 items-center gap-1.5 bg-muted px-2 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0" aria-hidden />
        <input
          type="search"
          aria-label="Search requests"
          placeholder={`Search ${total} requests…`}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown') return
            event.preventDefault()
            const list = event.currentTarget.closest('aside')?.querySelector('[role="listbox"]')
            const row =
              list?.querySelector<HTMLElement>('[aria-selected="true"]') ??
              list?.querySelector<HTMLElement>('[role="option"]')
            row?.focus()
          }}
          className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
        />
        {search.trim() && (
          <span className="text-xs tabular-nums">
            {visible} of {total}
          </span>
        )}
      </label>
      {kinds.length > 1 && (
        <div role="radiogroup" aria-label="Kind" className="flex text-xs">
          {[undefined, ...kinds].map((option) => (
            // biome-ignore lint/a11y/useSemanticElements: a chip, not a native radio input.
            <button
              key={option ?? 'All'}
              type="button"
              role="radio"
              aria-checked={kind === option}
              onClick={() => onKind(option)}
              className="px-2 py-0.5 aria-checked:bg-accent aria-checked:text-accent-foreground"
            >
              {option ?? 'All'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
