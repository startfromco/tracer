import { ArrowLeft, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { HistorySection, SnapshotItem } from '../domain/history'
import type { Recording, SnapshotsUnavailable } from '../domain/recording'
import { recordingHost, recordingLength } from '../domain/recording-list'
import { ExportDialog } from './ExportDialog'
import { HistorySidebar, type Row } from './HistorySidebar'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

const UNAVAILABLE: Record<SnapshotsUnavailable, string> = {
  canceled_by_user:
    'Snapshots stopped because the debugging bar was cancelled. The bar applies to the whole browser, so Snapshots stopped for every active Recording.',
  debugger_attached:
    'Snapshots stopped because DevTools or another debugger is attached to the tab.',
  restricted_page: "Snapshots stopped because Chrome doesn't allow them on this page.",
  chrome_error: 'Snapshots stopped because of a Chrome error.',
}

/** A Recording's timeline (SOURCE.md §11.2); Delete confirms inline before `onDelete`. */
export function RecordingTimeline({
  recording,
  onBack,
  onDelete,
  onExport,
  sections,
  ...list
}: {
  recording: Recording
  onBack: () => void
  onDelete: () => void
  onExport: Parameters<typeof ExportDialog>[0]['onExport']
  /** Oldest first. */
  sections: HistorySection<Row | SnapshotItem>[]
} & Pick<
  Parameters<typeof HistorySidebar>[0],
  'collapsed' | 'onToggle' | 'selectedId' | 'onSelect' | 'onPick' | 'order' | 'empty'
>) {
  const { startedAt, stoppedAt } = recording
  const active = stoppedAt === undefined
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <section aria-label="Recording" className="px-3">
        <Button className="-ml-2" onClick={onBack}>
          <ArrowLeft aria-hidden />
          All Recordings
        </Button>
        <h2
          className="mt-1 truncate font-mono text-title font-medium"
          title={recordingHost(recording)}
        >
          {recordingHost(recording)}
        </h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          {new Date(startedAt).toLocaleString()} · {recordingLength(recording)}
        </p>
        {/* -ml-1 cancels the icon buttons' inset, so the first glyph lines up with the text above. */}
        <div className="-ml-1 flex items-center gap-1">
          <ExportDialog onExport={onExport} />
          <Tooltip label={active ? 'Stop the Recording before deleting it' : 'Delete Recording'}>
            {/* aria-disabled keeps it focusable, so the reason stays reachable. */}
            <Button
              variant="icon"
              aria-label="Delete Recording"
              aria-disabled={active}
              onClick={() => active || setConfirming(true)}
              className="aria-disabled:opacity-50"
            >
              <Trash2 />
            </Button>
          </Tooltip>
        </div>
        {recording.snapshotsUnavailable && (
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {UNAVAILABLE[recording.snapshotsUnavailable]} Requests are still recorded.
          </p>
        )}
        {confirming && !active && (
          <div role="alert" className="mt-2 flex flex-col gap-2 border bg-muted p-2">
            <p>Delete this Recording and everything in it? This can't be undone.</p>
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
