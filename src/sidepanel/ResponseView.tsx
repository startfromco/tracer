import { LoaderCircle } from 'lucide-react'
import type { CapturedRequest } from '../domain/captured-request'

/** The Response tab (SOURCE.md §8.8). */
export function ResponseView({ inFlight }: { request: CapturedRequest; inFlight?: boolean }) {
  if (inFlight) return <WaitingForResponse />
  return null
}

export function WaitingForResponse() {
  return (
    <p role="status" className="flex items-center gap-2 text-muted-foreground">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      Waiting for response…
    </p>
  )
}
