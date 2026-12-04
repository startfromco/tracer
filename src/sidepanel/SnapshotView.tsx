import { useEffect, useState } from 'react'
import type { Recording } from '../domain/recording'
import { recordingOffset } from '../domain/recording-list'
import type { Snapshot } from '../domain/snapshot'
import { SecondaryView } from './SecondaryView'
import { CopyButton } from './ui/copy-button'
import { Tooltip } from './ui/tooltip'

/** The Snapshot viewer (SOURCE.md §11.3): the PNG at full width in the main pane. */
export function SnapshotView({
  snapshot,
  recording,
  onBack,
}: {
  snapshot: Snapshot
  /** Absent once the Recording, and with it the Snapshot, is deleted. */
  recording?: Recording
  onBack: () => void
}) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const url = URL.createObjectURL(snapshot.png)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [snapshot.png])
  if (!recording)
    return (
      <SecondaryView title="Snapshot" onBack={onBack}>
        <p>This snapshot is gone: its recording was deleted.</p>
      </SecondaryView>
    )
  return (
    <SecondaryView
      title="Snapshot"
      onBack={onBack}
      aside={
        <span className="tabular-nums">{recordingOffset(snapshot.at - recording.startedAt)}</span>
      }
    >
      <div className="mb-2 flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <p className="truncate">{recording.name}</p>
          <Tooltip label={snapshot.url}>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users reach the full URL. */}
            <p tabIndex={0} className="truncate font-mono text-xs text-muted-foreground">
              {snapshot.url}
            </p>
          </Tooltip>
        </div>
        <CopyButton text={snapshot.url} label="Copy URL" />
      </div>
      {src && <img src={src} alt="Snapshot" className="w-full" />}
    </SecondaryView>
  )
}
