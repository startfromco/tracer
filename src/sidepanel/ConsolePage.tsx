import { ChevronRight, Search, Terminal } from 'lucide-react'
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import {
  type ConsoleBuffer,
  type ConsoleEntry,
  type ConsoleLevel,
  consoleEntryMatches,
  consoleEntryText,
  isExpandable,
  MAX_CONSOLE_ENTRIES,
  shortLocation,
  sourceLocation,
} from '../domain/console'
import { timeWithSeconds } from '../domain/format'
import { pagePath } from '../domain/page-visits'
import { EmptyState } from './EmptyState'
import { SecondaryView } from './SecondaryView'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { CHIP, cn, FIELD } from './ui/cn'
import { CopyButton } from './ui/copy-button'
import { Tooltip } from './ui/tooltip'

const LEVELS: [ConsoleLevel, string][] = [
  ['error', 'Errors'],
  ['warn', 'Warnings'],
  ['info', 'Info'],
  ['log', 'Log'],
]

/** The monitored tab's Console Entries, oldest first, read-only (SOURCE §13). */
export function ConsolePage({
  buffer,
  blocked,
  onBack,
  onClear,
}: {
  buffer: ConsoleBuffer
  /** True when the tab cannot be observed: a `chrome://` page or no tab id. */
  blocked: boolean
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
  const { list, unseen, onScroll, jumpToLatest } = useFollowLatest(entries, visible)
  return (
    <SecondaryView
      title="Console"
      onBack={onBack}
      aside={
        <Button className="-mr-2" onClick={onClear} disabled={entries.length === 0}>
          Clear
        </Button>
      }
    >
      <label className={cn(FIELD, 'mb-2')}>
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
      <div className="mb-3 flex flex-wrap gap-1.5">
        {LEVELS.map(([level, label]) => (
          <button
            key={level}
            type="button"
            aria-pressed={levels.has(level)}
            onClick={() => toggleLevel(level)}
            className={CHIP}
          >
            {label}
            <span className="ml-1 tabular-nums">
              {entries.filter((entry) => entry.level === level).length}
            </span>
          </button>
        ))}
      </div>
      {blocked && (
        <p className="mb-2 bg-muted px-3 py-2 text-xs">
          Tracer can't observe this tab, so no Console Entries will show here.
        </p>
      )}
      {truncated && (
        <p role="status" className="mb-2 text-xs text-muted-foreground">
          Older Console Entries were dropped. The Console keeps the latest {MAX_CONSOLE_ENTRIES}.
        </p>
      )}
      {entries.length === 0 ? (
        <EmptyState icon={Terminal} title="No Console Entries yet">
          Console messages, uncaught exceptions and unhandled rejections from this tab show up here
          while the panel is open.
        </EmptyState>
      ) : visible.length === 0 ? (
        <p role="status" className="py-3 text-muted-foreground">
          Nothing matches the chosen levels or search. {entries.length} hidden.
        </p>
      ) : (
        // shortcut: the height leaves room for the header, search and chips; measure it if notices grow.
        <ol
          ref={list}
          onScroll={onScroll}
          className="max-h-[calc(100vh-8rem)] divide-y overflow-y-auto"
        >
          {visible.map((entry, i) => (
            <Fragment key={entry.id}>
              {i > 0 && visible[i - 1].pageUrl !== entry.pageUrl && (
                <li className="my-1 flex gap-2 bg-muted px-3 py-1 text-xs text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">
                    Navigated to {pathOf(entry.pageUrl)}
                  </span>
                  <span className="tabular-nums">{timeWithSeconds(entry.timestamp)}</span>
                </li>
              )}
              <ConsoleRow entry={entry} />
            </Fragment>
          ))}
        </ol>
      )}
      {unseen > 0 && (
        <Button variant="outline" className="mt-1 w-full" onClick={jumpToLatest}>
          Jump to latest ({unseen} new)
        </Button>
      )}
    </SecondaryView>
  )
}

const SOURCE_BADGES = { console: undefined, exception: 'Uncaught', rejection: 'Rejection' }

const pathOf = (url: string) => {
  try {
    return pagePath(url)
  } catch {
    return url
  }
}

function ConsoleRow({ entry }: { entry: ConsoleEntry }) {
  const [open, setOpen] = useState(false)
  const { level, source, count, timestamp, message, args, stack, sourceUrl } = entry
  const location = shortLocation(entry)
  const badge = SOURCE_BADGES[source]
  return (
    <li className="group relative py-1.5">
      <div className="flex items-start gap-1.5">
        {isExpandable(entry) ? (
          <Button
            variant="icon"
            className="-m-1 size-6"
            aria-label="Details"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight className={open ? 'rotate-90' : undefined} />
          </Button>
        ) : (
          <span className="size-4 shrink-0" />
        )}
        {/* Time leads in a fixed column, as it does in the history. */}
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
          {timeWithSeconds(timestamp)}
        </span>
        <Badge variant={level === 'error' ? 'destructive' : 'secondary'}>{level}</Badge>
        {badge && <Badge variant="secondary">{badge}</Badge>}
        {count > 1 && <Badge>×{count}</Badge>}
        <span className="flex-1" />
        {location && (
          <Tooltip label={sourceUrl}>
            <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
              {location}
            </span>
          </Tooltip>
        )}
        <span className="absolute top-1 right-0 bg-background opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          <CopyButton text={consoleEntryText(entry)} label="Copy" />
        </span>
      </div>
      <p
        className={cn(
          'pl-5.5 font-mono text-xs break-words whitespace-pre-wrap',
          !open && 'line-clamp-2',
        )}
      >
        {message}
      </p>
      {open && (
        <div className="mt-1 space-y-1 pl-5.5 font-mono text-xs">
          {args.length > 1 &&
            args.map((arg, i) => (
              // Arguments have no identity but their place in the call.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above.
              <pre key={i} className="bg-muted p-2 break-words whitespace-pre-wrap">
                {arg}
              </pre>
            ))}
          {sourceUrl && <p className="break-all text-muted-foreground">{sourceLocation(entry)}</p>}
          {stack && <pre className="break-words whitespace-pre-wrap">{stack}</pre>}
        </div>
      )}
    </li>
  )
}

/** How close to the bottom still counts as at the bottom (SOURCE §13.3). */
const PINNED_PX = 24

/** Keeps the list at its bottom while the user is there; otherwise counts the visible entries that arrive. */
function useFollowLatest(entries: ConsoleEntry[], visible: ConsoleEntry[]) {
  const list = useRef<HTMLOListElement>(null)
  const pinned = useRef(true)
  // Every id the list has had, so a filter change that reveals old entries counts none as new.
  const seen = useRef(new Set<string>())
  const [unseen, setUnseen] = useState(0)
  useLayoutEffect(() => {
    const arrived = visible.filter(({ id }) => !seen.current.has(id)).length
    seen.current = new Set(entries.map(({ id }) => id))
    const element = list.current
    if (!element) return
    if (pinned.current) element.scrollTop = element.scrollHeight
    else if (arrived > 0) setUnseen((count) => count + arrived)
  }, [entries, visible])
  const onScroll = () => {
    const element = list.current
    if (!element) return
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight <= PINNED_PX
    if (pinned.current) setUnseen(0)
  }
  const jumpToLatest = () => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    pinned.current = true
    setUnseen(0)
  }
  return { list, unseen, onScroll, jumpToLatest }
}
