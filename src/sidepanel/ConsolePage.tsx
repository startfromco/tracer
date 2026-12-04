import { type ConsoleBuffer, MAX_CONSOLE_ENTRIES } from '../domain/console'
import { SecondaryView } from './SecondaryView'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

/** The monitored tab's Console Entries, oldest first, read-only (SOURCE §13). */
export function ConsolePage({
  buffer,
  onBack,
  onClear,
}: {
  buffer: ConsoleBuffer
  onBack: () => void
  onClear: () => void
}) {
  const { entries, truncated } = buffer
  return (
    <SecondaryView
      title="Console"
      onBack={onBack}
      aside={
        <Button onClick={onClear} disabled={entries.length === 0}>
          Clear
        </Button>
      }
    >
      {truncated && (
        <p role="status" className="mb-2 text-xs text-muted-foreground">
          Older entries were dropped. The Console keeps the latest {MAX_CONSOLE_ENTRIES}.
        </p>
      )}
      {entries.length === 0 ? (
        <p className="text-muted-foreground">No console messages yet</p>
      ) : (
        <ol className="divide-y border-y">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-start gap-2 py-1">
              <Badge variant={entry.level === 'error' ? 'destructive' : 'secondary'}>
                {entry.level}
              </Badge>
              <span className="min-w-0 flex-1 font-mono text-xs break-words whitespace-pre-wrap">
                {entry.message}
              </span>
              {entry.count > 1 && <Badge>×{entry.count}</Badge>}
            </li>
          ))}
        </ol>
      )}
    </SecondaryView>
  )
}
