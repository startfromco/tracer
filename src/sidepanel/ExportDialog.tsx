import { Download } from 'lucide-react'
import { Dialog, RadioGroup, Switch } from 'radix-ui'
import { useState } from 'react'
import {
  type AnalyticsComparisonInput,
  analyticsComparisonHtml,
} from '../domain/analytics-comparison'
import { type AnalyticsExportInput, analyticsJson } from '../domain/analytics-export'
import { exportFilename, type TimelineExportInput, timelineHtml } from '../domain/timeline-export'
import { readPinnedKeys } from './DecodedPayloadView'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** Which file to build, chosen in the dialog (SOURCE.md §12). */
export type ExportFormat = 'timeline' | 'analytics-data' | 'analytics-comparison'
export interface ExportOptions {
  format: ExportFormat
  includeCredentials: boolean
}

/** The Export button and dialog on a Recording timeline (SOURCE.md §12); `onExport` builds and saves the file. */
export function ExportDialog({
  onExport,
}: {
  onExport: (options: ExportOptions) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Tooltip label="Export">
        <Dialog.Trigger asChild>
          <Button variant="icon" aria-label="Export">
            <Download />
          </Button>
        </Dialog.Trigger>
      </Tooltip>
      <Dialog.Portal>
        {/* DESIGN.md: flat, so the overlay only blocks clicks. */}
        <Dialog.Overlay className="fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-4 top-12 z-50 mx-auto max-w-lg border bg-background p-3"
        >
          <Dialog.Title className="font-semibold">Export Recording</Dialog.Title>
          {/* Inside Content, so each opening starts with credentials off. */}
          <ExportForm
            onExport={async (options) => {
              await onExport(options)
              setOpen(false)
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ExportForm({ onExport }: { onExport: (options: ExportOptions) => Promise<void> }) {
  const [format, setFormat] = useState<ExportFormat>('timeline')
  const [includeCredentials, setIncludeCredentials] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const submit = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await onExport({ format, includeCredentials })
    } catch (err) {
      console.error('exporting failed', err)
      setFailed(true)
    }
    setBusy(false)
  }
  return (
    <div className="mt-2 flex flex-col gap-2">
      <RadioGroup.Root
        value={format}
        onValueChange={(value) => setFormat(value as ExportFormat)}
        aria-label="Export"
        className="flex flex-col border"
      >
        <RadioGroup.Item
          value="timeline"
          className="flex items-start gap-2 p-2 text-left aria-checked:bg-accent"
        >
          <span>
            <span className="block font-semibold">Timeline</span>
            <span className="block text-muted-foreground">
              One offline HTML file with every request and Snapshot.
            </span>
          </span>
        </RadioGroup.Item>
        <RadioGroup.Item
          value="analytics-data"
          className="flex items-start gap-2 border-t p-2 text-left aria-checked:bg-accent"
        >
          <span>
            <span className="block font-semibold">Analytics Data</span>
            <span className="block text-muted-foreground">
              Every GA4 and Adobe Event as JSON, grouped by Page Visit.
            </span>
          </span>
        </RadioGroup.Item>
        <RadioGroup.Item
          value="analytics-comparison"
          className="flex items-start gap-2 border-t p-2 text-left aria-checked:bg-accent"
        >
          <span>
            <span className="block font-semibold">Analytics Comparison</span>
            <span className="block text-muted-foreground">
              Every Adobe Hit side by side, each change marked.
            </span>
          </span>
        </RadioGroup.Item>
      </RadioGroup.Root>
      {format === 'timeline' && (
        <div className="flex items-center gap-2 border-t pt-2">
          <div className="flex-1">
            <p id="export-credentials" className="font-semibold">
              Include credentials
            </p>
            <p className="text-muted-foreground">
              Off hides cookie, auth, token and session header values.
            </p>
          </div>
          <Switch.Root
            checked={includeCredentials}
            onCheckedChange={setIncludeCredentials}
            aria-labelledby="export-credentials"
            className="h-4 w-7 shrink-0 bg-input p-0.5 data-[state=checked]:bg-primary"
          >
            <Switch.Thumb className="block size-3 bg-background transition-transform data-[state=checked]:translate-x-3 motion-reduce:transition-none" />
          </Switch.Root>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          Couldn't export the Recording.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Dialog.Close asChild>
          <Button>Cancel</Button>
        </Dialog.Close>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void submit()}
          className="disabled:opacity-40"
        >
          Export
        </Button>
      </div>
    </div>
  )
}

/** Builds the Timeline Export from saved records only and saves it (SOURCE.md §12.2). */
export async function exportTimeline({
  snapshots,
  ...input
}: Pick<TimelineExportInput, 'recording' | 'requests' | 'snapshots' | 'includeCredentials'>) {
  const pngBase64: Record<string, string> = {}
  // An unreadable PNG leaves its Snapshot marked unavailable in the file.
  for (const { id, png } of snapshots)
    await blobBase64(png).then(
      (base64) => {
        pngBase64[id] = base64
      },
      (err) => console.error('reading a Snapshot failed', err),
    )
  const html = timelineHtml({
    ...input,
    snapshots,
    pngBase64,
    pinnedKeys: readPinnedKeys(),
    exportedAt: Date.now(),
  })
  downloadFile(exportFilename(input.recording), html, 'text/html')
}

/** Builds the Analytics Data Export from saved records only and saves it (SOURCE.md §12.4). */
export function exportAnalyticsData(input: Omit<AnalyticsExportInput, 'exportedAt'>) {
  const json = analyticsJson({ ...input, exportedAt: Date.now() })
  downloadFile(exportFilename(input.recording, '-analytics.json'), json, 'application/json')
}

/** Builds the Analytics Comparison from saved records only and saves it (SOURCE.md §12.3). */
export function exportAnalyticsComparison(
  input: Omit<AnalyticsComparisonInput, 'exportedAt' | 'pinnedKeys'>,
) {
  const html = analyticsComparisonHtml({
    ...input,
    pinnedKeys: readPinnedKeys(),
    exportedAt: Date.now(),
  })
  downloadFile(exportFilename(input.recording, '-analytics.html'), html, 'text/html')
}

/** Saves `text` as a file through an ordinary download link: the only exit SOURCE.md §3.1 allows. */
function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

/** A Blob's bytes as base64. */
const blobBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      resolve(String(reader.result).slice(String(reader.result).indexOf(',') + 1))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
