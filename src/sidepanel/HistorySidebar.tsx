import { Pin, Radio, Trash2 } from 'lucide-react'
import { type KeyboardEvent, useState } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import { describeRequest } from './RequestDetails'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { Spinner } from './ui/spinner'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
export type Row = CapturedRequest & { inFlight?: true }

/** The history list (SOURCE.md §10.3): one row per request, in the order given; the first `pinnedCount` form the Pinned section. `onPick` follows a click or Enter. */
export function HistorySidebar({
  rows,
  selected,
  onSelect,
  onPick,
  pinnedCount,
  onTogglePin,
}: {
  rows: Row[]
  selected: number
  onSelect: (index: number) => void
  onPick: () => void
  pinnedCount: number
  onTogglePin: (id: string) => void
}) {
  const row = (request: Row, index: number) => (
    <HistoryRow
      key={request.id}
      row={request}
      selected={index === selected}
      pinned={index < pinnedCount}
      onTogglePin={() => onTogglePin(request.id)}
      onPick={() => {
        onSelect(index)
        onPick()
      }}
      onStep={(by, event) => {
        if (!rows[index + by]) return
        onSelect(index + by)
        // Focus moves with the selection, across sections.
        const options = event.currentTarget
          .closest('[role="listbox"]')
          ?.querySelectorAll<HTMLElement>('[role="option"]')
        options?.[index + by]?.focus()
      }}
    />
  )
  const rest = rows.slice(pinnedCount).map((request, i) => row(request, i + pinnedCount))
  return (
    <div aria-label="Captured requests" role="listbox" className="divide-y">
      {pinnedCount > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a listbox groups its options with role="group"
        <div role="group" aria-label="Pinned" className="divide-y">
          <p aria-hidden className="px-2 py-1 font-semibold">
            Pinned
          </p>
          {rows.slice(0, pinnedCount).map(row)}
        </div>
      )}
      {rest}
    </div>
  )
}

/** Clear history (SOURCE.md §10.3): disabled while empty, then an inline confirm before `onClear`. */
export function ClearHistory({ count, onClear }: { count: number; onClear: () => void }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming)
    return (
      <div className="flex justify-end border-b px-1 py-0.5">
        <Button
          variant="icon"
          aria-label="Clear history"
          disabled={count === 0}
          onClick={() => setConfirming(true)}
          className="disabled:opacity-50"
        >
          <Trash2 />
        </Button>
      </div>
    )
  return (
    <div role="alert" className="flex flex-col gap-2 border-b p-2">
      <p>
        Remove {count} {count === 1 ? 'request' : 'requests'} from history? This can't be undone.
      </p>
      <div className="flex justify-end gap-1">
        <Button onClick={() => setConfirming(false)}>Cancel</Button>
        <Button
          variant="destructive"
          onClick={() => {
            setConfirming(false)
            onClear()
          }}
        >
          Clear
        </Button>
      </div>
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
}: {
  row: Row
  selected: boolean
  pinned: boolean
  onTogglePin: () => void
  onPick: () => void
  onStep: (by: 1 | -1, event: KeyboardEvent<HTMLElement>) => void
}) {
  const { vendor, title } = describeRequest(row)
  return (
    <div
      role="option"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onPick}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') onPick()
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
          onStep(event.key === 'ArrowDown' ? 1 : -1, event)
        else return
        event.preventDefault()
      }}
      className={cn(
        'group flex cursor-default items-center gap-2 px-2 py-1',
        (selected || pinned) && 'bg-accent',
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
          {new Date(row.sentAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </p>
      </div>
      <Badge>{vendor?.shortName ?? 'API'}</Badge>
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
    </div>
  )
}
