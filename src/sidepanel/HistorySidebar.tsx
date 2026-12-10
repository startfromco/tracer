import { Camera, ChevronDown, ChevronRight, Pin, Search } from 'lucide-react'
import { useRef } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import { timeWithSeconds } from '../domain/format'
import {
  type HistoryDay,
  type HistorySection,
  isSnapshotItem,
  type PageItem,
  pageItem,
  type SnapshotItem,
} from '../domain/history'
import { recordingOffset } from '../domain/recording-list'
import { describeRequest } from './RequestDetails'
import { Button } from './ui/button'
import { CHIP, cn, FIELD, REVEAL } from './ui/cn'
import { Spinner } from './ui/spinner'
import { Tooltip } from './ui/tooltip'

/** A day or Pinned label above its rows: a grey band between hairlines, as DevTools groups a list. */
const DAY = 'border-y bg-muted px-3 py-0.5 text-xs font-medium text-muted-foreground'
/** One 24px DevTools row: time, name, then Vendor; the selected one takes the secondary container. */
const ROW = 'group relative flex h-6 cursor-default items-center gap-2 pr-1 pl-3 hover:bg-muted'
const SELECTED = 'bg-secondary text-secondary-foreground hover:bg-secondary'
const TIME = '-order-1 w-[58px] shrink-0 font-mono text-xs tabular-nums text-muted-foreground'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
export type Row = CapturedRequest & { inFlight?: true }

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
  label = 'Captured Requests',
  offsetFrom,
  empty,
}: {
  /** Days with an empty label get no day header; only a timeline has Snapshots. */
  days: HistoryDay<Row | SnapshotItem>[]
  collapsed: ReadonlySet<string>
  onToggle: (sectionKey: string) => void
  selectedId?: string
  /** A Snapshot selected opens in the viewer, a Page Visit in its own view. */
  onSelect: (item: Row | SnapshotItem | PageItem) => void
  onPick: () => void
  /** Pinned requests, kept out of `days`. */
  pinnedRows: Row[]
  /** The rows in the order the arrow keys walk. */
  order: (Row | SnapshotItem | PageItem)[]
  /** Rows get a Pin button only with this. */
  onTogglePin?: (id: string) => void
  label?: string
  /** Rows show their offset from this time instead of their Sent Time. */
  offsetFrom?: number
  /** Said when there are no rows; left out until the rows have loaded. */
  empty?: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const step = (row: Row | SnapshotItem | PageItem, by: 1 | -1) => {
    const next = order[order.findIndex(({ id }) => id === row.id) + by]
    if (!next) return
    onSelect(next)
    // Focus moves with the selection.
    list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }
  // The selected row takes Tab; with none in the list, the first row does, so the list is never unreachable.
  const tabbableId = order.some(({ id }) => id === selectedId) ? selectedId : order[0]?.id
  const row = (request: Row | SnapshotItem) =>
    isSnapshotItem(request) ? (
      <SnapshotRow
        key={request.id}
        item={request}
        selected={request.id === selectedId}
        tabbable={request.id === tabbableId}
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
        tabbable={request.id === tabbableId}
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
  const none = pinnedRows.length === 0 && days.every(({ sections }) => sections.length === 0)
  return (
    <>
      {empty && none && <p className="px-3 py-2 text-muted-foreground">{empty}</p>}
      <div ref={list} aria-label={label} role="listbox">
        {pinnedRows.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group", not a fieldset.
          <div role="group" aria-label="Pinned">
            <p aria-hidden className={DAY}>
              Pinned
            </p>
            {pinnedRows.map(row)}
          </div>
        )}
        {days.map((day) => (
          <div key={day.label} role="presentation">
            {day.label && <p className={DAY}>{day.label}</p>}
            <div>
              {day.sections.map((section) => (
                <Section
                  key={section.key}
                  section={section}
                  open={!collapsed.has(section.key)}
                  onToggle={() => onToggle(section.key)}
                  selected={section.key === selectedId}
                  tabbable={section.key === tabbableId}
                  onPick={(page) => {
                    onSelect(page)
                    onPick()
                  }}
                  onStep={(page, by) => step(page, by)}
                >
                  {section.requests.map(row)}
                </Section>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

/** A Page Visit section, open by default; requests without a Page Visit get no header. */
function Section({
  section,
  open,
  onToggle,
  selected,
  tabbable,
  onPick,
  onStep,
  children,
}: {
  section: HistorySection<unknown>
  open: boolean
  onToggle: () => void
  selected: boolean
  tabbable: boolean
  onPick: (page: PageItem) => void
  onStep: (page: PageItem, by: 1 | -1) => void
  children: React.ReactNode
}) {
  const page = pageItem(section)
  if (!page) return <div>{children}</div>
  const { visit } = page
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    // A hairline between Page Visits separates one page's requests from the next.
    // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group", not a fieldset.
    <div role="group" aria-label={visit.path} className="not-first:border-t">
      <div
        role="option"
        data-id={page.id}
        aria-label={`Page Visit ${visit.path}`}
        aria-keyshortcuts="ArrowLeft ArrowRight"
        aria-selected={selected}
        tabIndex={tabbable ? 0 : -1}
        onClick={() => onPick(page)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') onPick(page)
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            onStep(page, event.key === 'ArrowDown' ? 1 : -1)
          // As in a tree: Left collapses the Page Visit, Right expands it.
          else if ((event.key === 'ArrowLeft' && open) || (event.key === 'ArrowRight' && !open))
            onToggle()
          else return
          event.preventDefault()
        }}
        className={cn(
          'flex cursor-default items-center gap-2 py-1 pr-1 pl-3 hover:bg-muted',
          selected && SELECTED,
        )}
      >
        {/* The square marks a page, so it reads apart from the requests made within it. */}
        <span aria-hidden className="size-1.5 shrink-0 bg-primary" />
        <span className="min-w-0 flex-1">
          {/* shortcut: a native title shows the full path on hover only; use Tooltip with a focusable element if keyboard users need it. */}
          <span className="block truncate font-mono font-medium" title={visit.path}>
            {visit.path}
          </span>
          <span
            className={cn(
              'block truncate text-xs text-muted-foreground',
              selected && 'text-secondary-foreground',
            )}
          >
            {timeWithSeconds(visit.startedAt)} · {visit.hostname} · {visit.analytics} analytics ·{' '}
            {visit.api} API
          </span>
        </span>
        <Button
          variant="icon"
          aria-label={`${visit.path} requests`}
          aria-expanded={open}
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation()
            onToggle()
          }}
        >
          <Chevron aria-hidden className="text-muted-foreground" />
        </Button>
      </div>
      {open && <div>{children}</div>}
    </div>
  )
}

/** A Snapshot in a timeline; picking it opens the Snapshot viewer. */
function SnapshotRow({
  item,
  selected,
  tabbable,
  offsetFrom,
  onPick,
  onStep,
}: {
  item: SnapshotItem
  selected: boolean
  tabbable: boolean
  offsetFrom: number
  onPick: () => void
  onStep: (by: 1 | -1) => void
}) {
  return (
    <div
      role="option"
      data-id={item.id}
      aria-selected={selected}
      tabIndex={tabbable ? 0 : -1}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onPick()
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
          onStep(event.key === 'ArrowDown' ? 1 : -1)
        else return
        event.preventDefault()
      }}
      className={cn(ROW, selected && SELECTED)}
    >
      <p className="min-w-0 flex-1 truncate">Snapshot</p>
      <p className={cn(TIME, selected && 'text-secondary-foreground')}>
        {recordingOffset(item.sentAt - offsetFrom)}
      </p>
      <Camera aria-hidden className="mr-2 size-4 shrink-0 opacity-80" />
    </div>
  )
}

function HistoryRow({
  row,
  selected,
  tabbable,
  pinned,
  onTogglePin,
  onPick,
  onStep,
  offsetFrom,
}: {
  row: Row
  selected: boolean
  tabbable: boolean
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
        tabIndex={tabbable ? 0 : -1}
        aria-keyshortcuts={onTogglePin ? 'P' : undefined}
        onClick={onPick}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') onPick()
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            onStep(event.key === 'ArrowDown' ? 1 : -1)
          else if (event.key === 'p' && onTogglePin) onTogglePin()
          else return
          event.preventDefault()
        }}
        className={cn(ROW, selected && SELECTED)}
      >
        <p data-title className="min-w-0 flex-1 truncate">
          {title}
        </p>
        {/* Time shows first, in one fixed column, so the list reads in firing order; the name stays first for screen readers. */}
        <p className={cn(TIME, selected && 'text-secondary-foreground')}>
          {row.source === 'manual' ? (
            <span className="font-sans font-normal text-muted-foreground">Pasted</span>
          ) : (
            <>
              <span role="img" aria-label={row.inFlight ? 'In flight' : 'Captured'} />
              {offsetFrom === undefined
                ? timeWithSeconds(row.sentAt)
                : recordingOffset(row.sentAt - offsetFrom)}
            </>
          )}
        </p>
        {row.inFlight && <Spinner />}
        <span className={cn('text-xs font-medium opacity-80', !pinned && 'mr-2')}>
          {vendor?.shortName ?? 'API'}
        </span>
        {onTogglePin && (
          <Button
            variant="icon"
            aria-label={pinned ? 'Unpin' : 'Pin'}
            aria-pressed={pinned}
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation()
              onTogglePin()
            }}
            className={cn(
              !pinned && 'absolute right-0 bg-muted group-aria-selected:bg-secondary',
              !pinned && REVEAL,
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
    <div className="space-y-1 border-b bg-muted px-2 py-1">
      <label className={FIELD}>
        <Search className="size-3.5 shrink-0" aria-hidden />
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
        <div role="radiogroup" aria-label="Kind" className="flex flex-wrap gap-0.5">
          {[undefined, ...kinds].map((option) => (
            // biome-ignore lint/a11y/useSemanticElements: a chip, not a native radio input.
            <button
              key={option ?? 'All'}
              type="button"
              role="radio"
              aria-checked={kind === option}
              onClick={() => onKind(option)}
              className={CHIP}
            >
              {option ?? 'All'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
