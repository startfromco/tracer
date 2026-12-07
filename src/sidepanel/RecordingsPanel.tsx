import { Radio, Search } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import { plural } from '../domain/format'
import type { RecordingCommand } from '../domain/messages'
import type { Recording } from '../domain/recording'
import {
  filterRecordings,
  groupRecordings,
  recordingElapsed,
  recordingHost,
  recordingLength,
} from '../domain/recording-list'
import type { SnapshotRef } from '../domain/snapshot'
import { Button } from './ui/button'
import { cn, FIELD, SECTION } from './ui/cn'
import { Tooltip } from './ui/tooltip'

/** The Recordings tab (SOURCE.md §11.2): the Record control, a start or stop failure, and the searchable Recordings list. */
export function RecordingsPanel({
  recordings,
  requests,
  snapshots,
  active,
  blockedReason,
  recordSnapshots,
  focusMode,
  focusModePermitted,
  failed,
  onCommand,
  onDismiss,
  onOpen,
  timeline,
}: {
  /** Newest first. */
  recordings: Recording[]
  /** Every request saved into a Recording. */
  requests: CapturedRequest[]
  snapshots: SnapshotRef[]
  /** This tab's active Recording. */
  active?: Recording
  /** Why this tab cannot record, if it cannot. */
  blockedReason?: string
  /** Whether Record Snapshots is on. */
  recordSnapshots: boolean
  /** Whether Focus Mode is on, and whether its permissions are still granted. */
  focusMode: boolean
  focusModePermitted: boolean
  /** The command that last failed, until retried or dismissed. */
  failed?: RecordingCommand
  onCommand: (command: RecordingCommand) => void
  onDismiss: () => void
  onOpen: (recording: Recording) => void
  /** The open Recording's timeline, shown in place of the list. */
  timeline?: ReactNode
}) {
  const [search, setSearch] = useState('')
  const shown = filterRecordings(recordings, search, { requests, snapshots })
  const countOf = (list: { recordingId?: string }[], id: string) =>
    list.filter((item) => item.recordingId === id).length
  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="px-3">
        {active ? (
          <ActiveControl
            recording={active}
            count={countOf(requests, active.id)}
            onStop={() => onCommand('STOP_RECORDING')}
          />
        ) : (
          <Tooltip
            label={
              blockedReason ??
              `${
                recordSnapshots
                  ? 'Saves every request that matches your patterns on this tab, and a Snapshot of each page, until you stop.'
                  : 'Saves every request that matches your patterns on this tab until you stop. Snapshots are off.'
              } ${
                !focusMode
                  ? 'Focus Mode is off.'
                  : focusModePermitted
                    ? 'Focus Mode turns off your other extensions and blocks site notifications until the last Recording stops.'
                    : "Focus Mode is on but needs permission again in Settings, so it won't engage."
              }`
            }
          >
            {/* aria-disabled keeps it focusable, so the reason stays reachable. */}
            <Button
              variant="outline"
              aria-disabled={blockedReason !== undefined}
              onClick={() => blockedReason === undefined && onCommand('START_RECORDING')}
              className="w-full aria-disabled:opacity-50"
            >
              <span aria-hidden className="size-2.5 bg-destructive" />
              Record journey
            </Button>
          </Tooltip>
        )}
      </div>
      {failed && (
        <div
          role="alert"
          className="mx-3 flex items-center gap-1 border border-destructive py-1 pr-1 pl-3"
        >
          <p className="flex-1 text-destructive">
            Couldn't {failed === 'START_RECORDING' ? 'start' : 'stop'} the Recording
          </p>
          <Button onClick={() => onCommand(failed)}>Retry</Button>
          <Button onClick={onDismiss}>Dismiss</Button>
        </div>
      )}
      {timeline ?? (
        <>
          <label className={cn(FIELD, 'mx-3')}>
            <Search className="size-3.5 shrink-0" aria-hidden />
            <input
              type="search"
              aria-label="Search Recordings"
              placeholder={`Search ${recordings.length} Recordings…`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                // Like the Requests search: Escape clears a search before it closes the overlay.
                if (event.key === 'Escape' && search) {
                  event.stopPropagation()
                  return setSearch('')
                }
                if (event.key !== 'ArrowDown') return
                event.preventDefault()
                document.querySelector<HTMLElement>('[aria-label="Recordings"] [data-row]')?.focus()
              }}
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
            />
          </label>
          {shown.length === 0 ? (
            <p className="px-3 py-2 text-muted-foreground">
              {recordings.length === 0
                ? "No Recordings yet. Record journey saves this tab's matching requests until you stop."
                : 'No Recordings match.'}
            </p>
          ) : (
            <ul aria-label="Recordings">
              {groupRecordings(shown, Date.now()).map((day) => (
                <li key={day.label} role="none">
                  <h3
                    className={cn(
                      SECTION,
                      'sticky top-0 z-10 border-y bg-muted px-3 py-0.5 text-muted-foreground',
                    )}
                  >
                    {day.label}
                  </h3>
                  <ul>
                    {day.recordings.map((recording) => (
                      <RecordingRow
                        key={recording.id}
                        recording={recording}
                        requests={countOf(requests, recording.id)}
                        snapshots={countOf(snapshots, recording.id)}
                        onOpen={() => onOpen(recording)}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function ActiveControl({
  recording,
  count,
  onStop,
}: {
  recording: Recording
  count: number
  onStop: () => void
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="flex items-center gap-2">
      <Button variant="destructive" onClick={onStop}>
        Stop recording
      </Button>
      <span
        role="status"
        aria-label="Recording"
        className="text-xs text-muted-foreground tabular-nums"
      >
        {recordingElapsed(now - recording.startedAt)} · {count}{' '}
        {count === 1 ? 'request' : 'requests'}
      </span>
    </div>
  )
}

/** DESIGN.md Recording row: start time, then the host over duration and counts; it opens the timeline. */
function RecordingRow({
  recording,
  requests,
  snapshots,
  onOpen,
}: {
  recording: Recording
  requests: number
  snapshots: number
  onOpen: () => void
}) {
  const time = new Date(recording.startedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return (
    <li>
      <button
        type="button"
        data-row
        onClick={onOpen}
        className="flex w-full items-baseline gap-3 px-3 py-1.5 text-left hover:bg-muted active:bg-field"
      >
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{time}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            {recording.stoppedAt === undefined && (
              <Radio
                role="img"
                aria-label="Recording"
                className="size-3 shrink-0 text-destructive"
              />
            )}
            <span className="truncate font-mono font-medium" title={recordingHost(recording)}>
              {recordingHost(recording)}
            </span>
          </span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {recordingLength(recording)} · {plural(requests, 'request')} ·{' '}
            {plural(snapshots, 'Snapshot')}
          </span>
        </span>
      </button>
    </li>
  )
}
