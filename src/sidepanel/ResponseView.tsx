import { LoaderCircle } from 'lucide-react'
import type { CapturedRequest } from '../domain/captured-request'
import { Badge } from './ui/badge'

/** The Response tab (SOURCE.md §8.8). */
export function ResponseView({
  request,
  inFlight,
}: {
  request: CapturedRequest
  inFlight?: boolean
}) {
  if (inFlight) return <WaitingForResponse />
  const { statusCode, statusLine, error } = request
  if (error !== undefined)
    return (
      <div className="flex items-center gap-2">
        <Badge variant="destructive">Failed</Badge>
        <span className="font-mono text-xs break-all">{error}</span>
      </div>
    )
  if (statusCode === undefined) return null
  return (
    <div className="flex items-center gap-2">
      <Badge
        variant={statusCode >= 400 ? 'destructive' : statusCode >= 300 ? 'secondary' : 'default'}
      >
        {statusCode}
      </Badge>
      {/* "HTTP/1.1 404 Not Found" → "Not Found" */}
      <span>{statusLine?.replace(/^\S+\s+\d+\s*/, '')}</span>
    </div>
  )
}

export function WaitingForResponse() {
  return (
    <p role="status" className="flex items-center gap-2 text-muted-foreground">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      Waiting for response…
    </p>
  )
}
