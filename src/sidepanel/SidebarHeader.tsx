import { Pin, PinOff } from 'lucide-react'
import type { CapturedRequest } from '../domain/captured-request'
import { describeRequest } from './RequestDetails'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { Tooltip } from './ui/tooltip'

/** The sidebar header (SOURCE.md §10.2, without tabs): capture lamp, brand title and the Not capturing notice. */
export function SidebarHeader({
  capturing,
  last,
  onOpenMatchPatterns,
  pinned = false,
  onPin,
}: {
  capturing: boolean
  /** The newest request from this tab, if any. */
  last?: CapturedRequest
  onOpenMatchPatterns: () => void
  pinned?: boolean
  /** Toggles the pin; the Pin button shows only when given (a wide panel). */
  onPin?: () => void
}) {
  const status = !capturing
    ? 'Not capturing'
    : last
      ? `Capturing · last ${describeRequest(last).title} at ${new Date(last.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}`
      : 'Capturing · waiting for a matching request'
  return (
    <header className="border-b px-2 py-1.5">
      <div className="flex items-center gap-2">
        <Tooltip label={status}>
          <span
            role="status"
            aria-label={status}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can read its tooltip (SOURCE.md §10.2).
            tabIndex={0}
            className={cn('size-2 shrink-0', capturing ? 'bg-primary' : 'bg-muted-foreground')}
          />
        </Tooltip>
        <p className="flex-1 truncate font-semibold">
          Tracer by{' '}
          <a
            href="https://devvrat.cc"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary"
          >
            devvrat
          </a>
        </p>
        {onPin && (
          <Tooltip label={pinned ? 'Unpin sidebar' : 'Pin sidebar'}>
            <Button variant="icon" aria-label="Pin sidebar" aria-pressed={pinned} onClick={onPin}>
              {pinned ? <PinOff /> : <Pin />}
            </Button>
          </Tooltip>
        )}
      </div>
      {!capturing && (
        <p className="mt-1 text-xs text-muted-foreground">
          Not capturing ·{' '}
          <Button variant="ghost" className="p-0 text-primary" onClick={onOpenMatchPatterns}>
            Add a Match pattern
          </Button>
        </p>
      )}
    </header>
  )
}
