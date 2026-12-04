import { Dialog } from 'radix-ui'
import { useDeferredValue, useState } from 'react'
import { pastePreview } from '../domain/manual-paste'
import { Button } from './ui/button'

/** The Manual Paste dialog (SOURCE.md §9). `onSave` rejects when the paste could not be stored. */
export function PasteDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (text: string) => Promise<void>
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* DESIGN.md: flat, so the overlay only blocks clicks. */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-4 top-12 z-50 mx-auto max-w-lg border-2 border-foreground bg-background p-4"
        >
          <Dialog.Title className="text-base font-bold">Paste payload</Dialog.Title>
          {/* Inside Content, so closing the dialog resets it. */}
          <PasteForm onSave={onSave} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function PasteForm({ onSave }: { onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const deferred = useDeferredValue(text)
  const preview = deferred.trim() ? pastePreview(deferred) : ''
  const canSubmit = text.trim() !== '' && !saving
  const submit = async () => {
    if (!canSubmit) return
    setSaving(true)
    setFailed(false)
    try {
      await onSave(text)
    } catch {
      setFailed(true)
    }
    setSaving(false)
  }
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <textarea
        aria-label="Payload"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
          event.preventDefault()
          void submit()
        }}
        placeholder="Query string, hit URL, URL with body lines, or JSON"
        className="h-40 resize-y bg-muted p-1.5 font-mono text-xs"
      />
      <p role="status" className="text-xs text-muted-foreground">
        {preview}
      </p>
      {failed && (
        <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
          Couldn't save the paste.
          <Button onClick={() => void submit()}>Retry</Button>
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Dialog.Close asChild>
          <Button>Cancel</Button>
        </Dialog.Close>
        <Button
          type="submit"
          variant="primary"
          disabled={!canSubmit}
          className="disabled:opacity-40"
        >
          Decode
        </Button>
      </div>
    </form>
  )
}
