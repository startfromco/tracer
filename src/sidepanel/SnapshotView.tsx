import { useEffect, useState } from 'react'
import type { Recording } from '../domain/recording'
import { recordingOffset } from '../domain/recording-list'
import type { Snapshot } from '../domain/snapshot'
import { SecondaryView } from './SecondaryView'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { CopyButton } from './ui/copy-button'
import { Spinner } from './ui/spinner'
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
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  // Each Retry makes a fresh object URL; the old one is revoked, as is the last when the viewer closes.
  const [attempt, setAttempt] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what a Retry changes.
  useEffect(() => {
    const url = URL.createObjectURL(snapshot.png)
    setSrc(url)
    setState('loading')
    return () => URL.revokeObjectURL(url)
  }, [snapshot.png, attempt])
  if (!recording)
    return (
      <SecondaryView title="Snapshot" onBack={onBack}>
        <p>This Snapshot is gone: its recording was deleted.</p>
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
        {snapshot.visibleAreaOnly && (
          <Tooltip label="Another extension's frame blocked a full-page Snapshot, so only the visible area was taken.">
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users reach the explanation. */}
            <Badge tabIndex={0} className="shrink-0">
              Visible area only
            </Badge>
          </Tooltip>
        )}
        <CopyButton text={snapshot.url} label="Copy URL" />
      </div>
      {state === 'loading' && (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          Loading Snapshot…
        </p>
      )}
      {state === 'failed' && (
        <div role="alert" className="flex items-center gap-2 rounded-xl bg-muted py-1 pr-1 pl-3">
          <p className="flex-1">Couldn't load the Snapshot.</p>
          <Button onClick={() => setAttempt(attempt + 1)}>Retry</Button>
        </div>
      )}
      {src && state !== 'failed' && (
        <img
          key={src}
          src={src}
          alt="Snapshot"
          hidden={state === 'loading'}
          onLoad={() => setState('loaded')}
          onError={() => setState('failed')}
          className="w-full"
        />
      )}
    </SecondaryView>
  )
}
