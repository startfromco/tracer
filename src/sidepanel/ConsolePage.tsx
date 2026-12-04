import { Search } from 'lucide-react'
import { useState } from 'react'
import {
  type ConsoleBuffer,
  type ConsoleLevel,
  consoleEntryMatches,
  MAX_CONSOLE_ENTRIES,
} from '../domain/console'
import { SecondaryView } from './SecondaryView'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

const LEVELS: [ConsoleLevel, string][] = [
  ['error', 'Errors'],
  ['warn', 'Warnings'],
  ['info', 'Info'],
  ['log', 'Log'],
]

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
  // Errors only at first: other levels are noise until asked for (SOURCE §13.3).
  const [levels, setLevels] = useState<ReadonlySet<ConsoleLevel>>(() => new Set(['error']))
  const toggleLevel = (level: ConsoleLevel) => {
    const next = new Set(levels)
    if (!next.delete(level)) next.add(level)
    setLevels(next)
  }
  const [search, setSearch] = useState('')
  const visible = entries.filter(
    (entry) => levels.has(entry.level) && consoleEntryMatches(entry, search),
  )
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
      <label className="mb-1 flex h-7 items-center gap-1.5 bg-muted px-2 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0" aria-hidden />
        <input
          type="search"
          aria-label="Search console"
          placeholder={`Search ${entries.length} messages…`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
        />
        {search.trim() && (
          <span className="text-xs tabular-nums">
            {visible.length} of {entries.length}
          </span>
        )}
      </label>
      <div className="mb-2 flex flex-wrap text-xs">
        {LEVELS.map(([level, label]) => (
          <button
            key={level}
            type="button"
            aria-pressed={levels.has(level)}
            onClick={() => toggleLevel(level)}
            className="px-2 py-0.5 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          >
            {label}
            <span className="ml-1 tabular-nums">
              {entries.filter((entry) => entry.level === level).length}
            </span>
          </button>
        ))}
      </div>
      {truncated && (
        <p role="status" className="mb-2 text-xs text-muted-foreground">
          Older entries were dropped. The Console keeps the latest {MAX_CONSOLE_ENTRIES}.
        </p>
      )}
      {entries.length === 0 ? (
        <p className="text-muted-foreground">No console messages yet</p>
      ) : (
        <ol className="divide-y border-y">
          {visible.map((entry) => (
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
