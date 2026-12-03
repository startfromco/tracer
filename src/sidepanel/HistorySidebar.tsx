import { ChevronDown, ChevronRight, Radio } from 'lucide-react'
import { useRef } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import { type HistoryDay, type HistorySection, visibleRows } from '../domain/history'
import { describeRequest } from './RequestDetails'
import { Badge } from './ui/badge'
import { cn } from './ui/cn'
import { Spinner } from './ui/spinner'
import { Tooltip } from './ui/tooltip'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
export type Row = CapturedRequest & { inFlight?: true }

const timeWithSeconds = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/**
 * The history list (SOURCE.md §10.3): days, then collapsible Page Visit sections.
 * `onPick` follows a click or Enter.
 */
export function HistorySidebar({
  days,
  collapsed,
  onToggle,
  selectedId,
  onSelect,
  onPick,
}: {
  days: HistoryDay<Row>[]
  collapsed: ReadonlySet<string>
  onToggle: (sectionKey: string) => void
  selectedId?: string
  onSelect: (row: Row) => void
  onPick: () => void
}) {
  const list = useRef<HTMLDivElement>(null)
  const step = (row: Row, by: 1 | -1) => {
    const rows = visibleRows(days, collapsed)
    const next = rows[rows.indexOf(row) + by]
    if (!next) return
    onSelect(next)
    // Focus moves with the selection.
    list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }
  return (
    <div ref={list} aria-label="Captured requests" role="listbox">
      {days.map((day) => (
        <div key={day.label} role="presentation">
          <p className="border-b bg-muted px-2 py-1 text-xs font-semibold">{day.label}</p>
          {day.sections.map((section) => (
            <Section
              key={section.key}
              section={section}
              open={!collapsed.has(section.key)}
              onToggle={() => onToggle(section.key)}
            >
              {section.requests.map((row) => (
                <HistoryRow
                  key={row.id}
                  row={row}
                  selected={row.id === selectedId}
                  onPick={() => {
                    onSelect(row)
                    onPick()
                  }}
                  onStep={(by) => step(row, by)}
                />
              ))}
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
  section: HistorySection<Row>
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

function HistoryRow({
  row,
  selected,
  onPick,
  onStep,
}: {
  row: Row
  selected: boolean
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
          <span className="block font-mono break-all">{row.url}</span>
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
        <div className="min-w-0 flex-1">
          <p data-title className="truncate">
            {title}
          </p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
            {row.inFlight ? (
              <span role="img" aria-label="In flight" className="inline-flex">
                <Spinner />
              </span>
            ) : (
              <span role="img" aria-label="Captured" className="inline-flex">
                <Radio aria-hidden className="size-3" />
              </span>
            )}
            {timeWithSeconds(row.sentAt)}
          </p>
        </div>
        <Badge>{vendor?.shortName ?? 'API'}</Badge>
      </div>
    </Tooltip>
  )
}
