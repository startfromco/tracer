import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from './button'
import { Tooltip } from './tooltip'

/** An icon button that copies `text` and confirms with a toast. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast('Copied'),
      () => toast.error("Couldn't copy to the clipboard"),
    )
  return (
    <Tooltip label={label}>
      <Button variant="icon" aria-label={label} onClick={copy}>
        <Copy />
      </Button>
    </Tooltip>
  )
}
