import { ClipboardPaste, Pin, PinOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import { timeWithSeconds } from '../domain/format'
import { describeRequest } from './RequestDetails'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { Tooltip } from './ui/tooltip'

/**
 * The sidebar header (SOURCE.md §10.2, without tabs): capture lamp, brand title, the Not capturing
 * notice, Paste payload and Clear history (§10.3), which is disabled while empty and confirms inline before `onClear`.
 */
export function SidebarHeader({
  capturing,
  last,
  onOpenMatchPatterns,
  sidebarPinned = false,
  onPinSidebar,
  clearCount = 0,
  onClear,
  onPaste,
}: {
  capturing: boolean
  /** The newest request from this tab, if any. */
  last?: CapturedRequest
  onOpenMatchPatterns: () => void
  sidebarPinned?: boolean
  /** Toggles the pin; the Pin button shows only when given (a wide panel). */
  onPinSidebar?: () => void
  /** Requests Clear history would remove; the button shows only when `onClear` is given. */
  clearCount?: number
  onClear?: () => void
  /** Opens the Manual Paste dialog; the button shows only when given. */
  onPaste?: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const status = !capturing
    ? 'Not capturing'
    : last
      ? `Capturing · last ${describeRequest(last).title} at ${timeWithSeconds(last.sentAt)}`
      : 'Capturing · waiting for a matching request'
  return (
    <header className="px-3 pt-2 pb-1">
      <div className="flex h-10 items-center gap-1">
        <Tooltip label={status}>
          <span
            role="status"
            aria-label={status}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can read its tooltip (SOURCE.md §10.2).
            tabIndex={0}
            className={cn(
              'mr-1 ml-2 size-2 shrink-0 rounded-full',
              capturing ? 'bg-primary' : 'bg-outline',
            )}
          />
        </Tooltip>
        <p className="flex-1 truncate text-brand font-medium">
          Tracer{' '}
          <span className="text-xs font-normal text-muted-foreground">
            by{' '}
            <a
              href="https://devvrat.cc"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              devvrat
            </a>
          </span>
        </p>
        {onPaste && (
          <Tooltip label="Paste payload">
            <Button variant="icon" aria-label="Paste payload" onClick={onPaste}>
              <ClipboardPaste />
            </Button>
          </Tooltip>
        )}
        {onClear && (
          <Tooltip label="Clear history">
            <Button
              variant="icon"
              aria-label="Clear history"
              disabled={clearCount === 0}
              onClick={() => setConfirming(true)}
              className="disabled:opacity-50"
            >
              <Trash2 />
            </Button>
          </Tooltip>
        )}
        {onPinSidebar && (
          <Tooltip label={sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar'}>
            <Button
              variant="icon"
              aria-label="Pin sidebar"
              aria-pressed={sidebarPinned}
              onClick={onPinSidebar}
            >
              {sidebarPinned ? <PinOff /> : <Pin />}
            </Button>
          </Tooltip>
        )}
      </div>
      {!capturing && (
        <p className="mt-1 px-2 text-xs text-muted-foreground">
          Not capturing ·{' '}
          <Button
            variant="ghost"
            className="h-auto p-0 text-primary underline underline-offset-2"
            onClick={onOpenMatchPatterns}
          >
            Add a Match pattern
          </Button>
        </p>
      )}
      {onClear && confirming && (
        <div role="alert" className="mt-2 flex flex-col gap-2 rounded-xl bg-muted p-3">
          <p>
            Remove {clearCount} {clearCount === 1 ? 'request' : 'requests'} from history? This can't
            be undone.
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
      )}
    </header>
  )
}
