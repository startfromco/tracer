import { ArrowLeft, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { HistorySection, SnapshotItem } from '../domain/history'
import type { Recording } from '../domain/recording'
import { recordingDuration } from '../domain/recording-list'
import { HistorySidebar, type Row } from './HistorySidebar'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** A Recording's timeline (SOURCE.md §11.2, without Export); Delete confirms inline before `onDelete`. */
export function RecordingTimeline({
  recording,
  onBack,
  onDelete,
  sections,
  ...list
}: {
  recording: Recording
  onBack: () => void
  onDelete: () => void
  /** Oldest first. */
  sections: HistorySection<Row | SnapshotItem>[]
} & Pick<
  Parameters<typeof HistorySidebar>[0],
  'collapsed' | 'onToggle' | 'selectedId' | 'onSelect' | 'onPick' | 'order' | 'onOpenSnapshot'
>) {
  const { startedAt, stoppedAt } = recording
  const active = stoppedAt === undefined
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <section aria-label="Recording" className="border-b">
        <Button onClick={onBack}>
          <ArrowLeft aria-hidden />
          All recordings
        </Button>
        <h2 className="truncate font-mono font-semibold">{new URL(recording.url).hostname}</h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          {new Date(startedAt).toLocaleString()} ·{' '}
          {stoppedAt === undefined ? 'Recording…' : recordingDuration(stoppedAt - startedAt)}
        </p>
        <Tooltip label={active ? 'Stop recording before deleting it' : 'Delete recording'}>
          {/* aria-disabled keeps it focusable, so the reason stays reachable. */}
          <Button
            variant="icon"
            aria-label="Delete recording"
            aria-disabled={active}
            onClick={() => active || setConfirming(true)}
            className="aria-disabled:opacity-50"
          >
            <Trash2 />
          </Button>
        </Tooltip>
        {confirming && !active && (
          <div role="alert" className="mt-2 flex flex-col gap-2">
            <p>Delete this recording and everything in it? This can't be undone.</p>
            <div className="flex justify-end gap-1">
              <Button onClick={() => setConfirming(false)}>Cancel</Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setConfirming(false)
                  onDelete()
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        )}
      </section>
      <HistorySidebar
        {...list}
        days={[{ label: '', sections }]}
        pinnedRows={[]}
        label="Recording timeline"
        offsetFrom={startedAt}
      />
    </>
  )
}
