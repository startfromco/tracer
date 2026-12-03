import type { CapturedRequest } from '../domain/captured-request'
import { RESPONSE_BODY_LIMIT } from '../domain/page-messages'
import { CodeBlock } from './RawPayloadView'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'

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
  // Chrome reports a request cut off by navigation (or an unloading beacon) as ERR_ABORTED.
  if (statusCode === undefined && (error === undefined || error === 'net::ERR_ABORTED'))
    return (
      <p className="text-muted-foreground">
        No response was recorded.{' '}
        {request.resourceType === 'ping'
          ? "Beacons don't wait for a response, and the browser reported none."
          : 'The page navigated away before the request finished.'}
      </p>
    )
  if (error !== undefined || statusCode === undefined)
    return (
      <div className="flex items-center gap-2">
        <Badge variant="destructive">Failed</Badge>
        <span className="font-mono text-xs break-all">{error}</span>
      </div>
    )
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-2">
        <Badge
          variant={statusCode >= 400 ? 'destructive' : statusCode >= 300 ? 'secondary' : 'default'}
        >
          {statusCode}
        </Badge>
        {/* "HTTP/1.1 404 Not Found" → "Not Found" */}
        <span>{statusLine?.replace(/^\S+\s+\d+\s*/, '')}</span>
      </div>
      <ResponseBody request={request} />
    </div>
  )
}

function ResponseBody({ request }: { request: CapturedRequest }) {
  const { responseBody, responseBodyTruncated, resourceType } = request
  if (responseBody === undefined)
    return <p className="text-muted-foreground">{NO_BODY_REASON[resourceType] ?? NO_BODY_OTHER}</p>
  if (responseBody === '') return <p className="text-muted-foreground">Empty body.</p>
  return (
    <>
      {responseBodyTruncated && (
        <p className="text-xs text-muted-foreground">
          Truncated to the first {RESPONSE_BODY_LIMIT / 1024} KB.
        </p>
      )}
      <CodeBlock text={responseBody} label="Copy response body" className="min-h-0 flex-1" />
    </>
  )
}

/** Why no body was recorded, by Chrome resource type. */
const NO_BODY_REASON: Record<string, string> = {
  ping: "A beacon's response body isn't readable by the page, so none was recorded.",
  image: 'An image pixel has no readable response body.',
  xmlhttprequest:
    "The response was not text, or the request was no-cors, so the page couldn't read its body.",
}
const NO_BODY_OTHER = 'Response bodies are recorded only for fetch and XHR requests.'

export function WaitingForResponse() {
  return (
    <p role="status" className="flex items-center gap-2 text-muted-foreground">
      <Spinner />
      Waiting for response…
    </p>
  )
}
