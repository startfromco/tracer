import { useEffect, useState } from 'react'
import type { RecordingCommand } from '../domain/messages'
import type { Recording } from '../domain/recording'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

const twoDigits = (n: number) => String(n).padStart(2, '0')

/** Elapsed time as MM:SS; minutes keep counting past 59. */
const elapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${twoDigits(Math.floor(seconds / 60))}:${twoDigits(seconds % 60)}`
}

/** The Recordings tab (SOURCE.md §11.2): the Record control, a start or stop failure, and the Recording names. */
export function RecordingsPanel({
  recordings,
  active,
  count,
  blockedReason,
  snapshots,
  failed,
  onCommand,
  onDismiss,
}: {
  /** Newest first. */
  recordings: Recording[]
  /** This tab's active Recording. */
  active?: Recording
  /** Requests captured into `active`. */
  count: number
  /** Why this tab cannot record, if it cannot. */
  blockedReason?: string
  /** Whether Record Snapshots is on. */
  snapshots: boolean
  /** The command that last failed, until retried or dismissed. */
  failed?: RecordingCommand
  onCommand: (command: RecordingCommand) => void
  onDismiss: () => void
}) {
  return (
    <div className="flex flex-col gap-2 p-2">
      {active ? (
        <ActiveControl
          recording={active}
          count={count}
          onStop={() => onCommand('STOP_RECORDING')}
        />
      ) : (
        <Tooltip
          label={
            blockedReason ??
            (snapshots
              ? 'Saves every request that matches your patterns on this tab, and a Snapshot of each page, until you stop.'
              : 'Saves every request that matches your patterns on this tab until you stop. Snapshots are off.')
          }
        >
          {/* aria-disabled keeps it focusable, so the reason stays reachable. */}
          <Button
            variant="outline"
            aria-disabled={blockedReason !== undefined}
            onClick={() => blockedReason === undefined && onCommand('START_RECORDING')}
            className="aria-disabled:opacity-50"
          >
            {/* DESIGN.md: the record dot is the one round shape, so the Opaque Rule's class ban is sidestepped. */}
            <span aria-hidden className="size-2 bg-destructive" style={{ borderRadius: '50%' }} />
            Record journey
          </Button>
        </Tooltip>
      )}
      {failed && (
        <div role="alert" className="flex items-center gap-1 border px-2 py-1">
          <p className="flex-1 text-destructive">
            Couldn't {failed === 'START_RECORDING' ? 'start' : 'stop'} the recording
          </p>
          <Button onClick={() => onCommand(failed)}>Retry</Button>
          <Button onClick={onDismiss}>Dismiss</Button>
        </div>
      )}
      <ul aria-label="Recordings" className="divide-y border-y">
        {recordings.map((recording) => (
          <li key={recording.id} className="truncate px-2 py-1 font-mono">
            {recording.name}
          </li>
        ))}
      </ul>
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
        {elapsed(now - recording.startedAt)} · {count} {count === 1 ? 'request' : 'requests'}
      </span>
    </div>
  )
}
