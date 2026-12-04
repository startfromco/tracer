import { ArrowLeft } from 'lucide-react'
import type { HistorySection } from '../domain/history'
import type { Recording } from '../domain/recording'
import { recordingDuration } from '../domain/recording-list'
import { HistorySidebar, type Row } from './HistorySidebar'
import { Button } from './ui/button'

/** A Recording's timeline (SOURCE.md §11.2, without Snapshots and Export). */
export function RecordingTimeline({
  recording,
  onBack,
  sections,
  ...list
}: {
  recording: Recording
  onBack: () => void
  /** Oldest first. */
  sections: HistorySection<Row>[]
} & Pick<
  Parameters<typeof HistorySidebar>[0],
  'collapsed' | 'onToggle' | 'selectedId' | 'onSelect' | 'onPick' | 'order'
>) {
  const { startedAt, stoppedAt } = recording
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
