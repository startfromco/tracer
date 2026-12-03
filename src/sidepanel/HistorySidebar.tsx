import { Radio } from 'lucide-react'
import type { CapturedRequest } from '../domain/captured-request'
import { describeRequest } from './RequestDetails'
import { Badge } from './ui/badge'
import { cn } from './ui/cn'
import { Spinner } from './ui/spinner'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
export type Row = CapturedRequest & { inFlight?: true }

/** The history list (SOURCE.md §10.3): one row per request, in the order given. `onPick` follows a click or Enter. */
export function HistorySidebar({
  rows,
  selected,
  onSelect,
  onPick,
}: {
  rows: Row[]
  selected: number
  onSelect: (index: number) => void
  onPick: () => void
}) {
  return (
    <div aria-label="Captured requests" role="listbox" className="divide-y">
      {rows.map((row, index) => (
        <HistoryRow
          key={row.id}
          row={row}
          selected={index === selected}
          onPick={() => {
            onSelect(index)
            onPick()
          }}
          onStep={(by) => {
            if (rows[index + by]) onSelect(index + by)
          }}
        />
      ))}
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
    <div
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onPick()
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          // Focus moves with the selection.
          const down = event.key === 'ArrowDown'
          onStep(down ? 1 : -1)
          const next = down
            ? event.currentTarget.nextElementSibling
            : event.currentTarget.previousElementSibling
          ;(next as HTMLElement | null)?.focus()
        } else return
        event.preventDefault()
      }}
      className={cn('flex cursor-default items-center gap-2 px-2 py-1', selected && 'bg-accent')}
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
          {new Date(row.sentAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </p>
      </div>
      <Badge>{vendor?.shortName ?? 'API'}</Badge>
    </div>
  )
}
