import { ChevronDown, ChevronUp, LoaderCircle } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type CapturedRequest, isJsonDocument, requestPayload } from '../domain/captured-request'
import { hitPairs, splitHits } from '../domain/hit'
import { detectVendor } from '../domain/vendors'
import { DecodedPayloadView } from './DecodedPayloadView'
import { RawPayloadView } from './RawPayloadView'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { CopyButton } from './ui/copy-button'
import { Tooltip } from './ui/tooltip'

/** The Request Details card for one Captured Request (SOURCE.md §8.2–§8.3). A missing step handler disables its button. */
export function RequestDetails({
  request,
  inFlight,
  onPrevious,
  onNext,
}: {
  request: CapturedRequest
  /** Sent but not yet completed; shows the In-flight indicator. */
  inFlight?: boolean
  onPrevious?: () => void
  onNext?: () => void
}) {
  const [moreInfo, setMoreInfo] = useState(false)
  const payload = requestPayload(request)
  const vendor = detectVendor(request.url, payload)
  const events = vendor?.decode(payload) ?? []
  const parameters = vendor
    ? events.reduce((sum, event) => sum + event.params.length, 0)
    : apiCallParameterCount(payload)
  const summary = [
    vendor?.shortName ?? 'API call',
    events.length > 1 && `${events.length} hits`,
    `${parameters} parameters`,
    new Date(request.sentAt).toLocaleTimeString(),
    request.initiator && URL.parse(request.initiator)?.hostname,
  ]
  return (
    <article className="border p-3">
      <header className="flex items-start gap-2">
        {inFlight && <InFlightIndicator />}
        <div className="min-w-0 flex-1">
          <h1 className="font-mono text-lg font-bold">
            {events.length > 1 ? (
              <Tooltip label={events.map((event) => event.name).join(', ')}>
                {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can open the tooltip */}
                <span tabIndex={0}>{`${events[0].name} +${events.length - 1}`}</span>
              </Tooltip>
            ) : (
              (events[0]?.name ?? new URL(request.url).pathname)
            )}
          </h1>
          <p className="text-xs text-muted-foreground tabular-nums">
            {summary.filter(Boolean).join(' · ')}
          </p>
        </div>
        <StepButton label="Previous request" onClick={onPrevious}>
          <ChevronUp />
        </StepButton>
        <StepButton label="Next request" onClick={onNext}>
          <ChevronDown />
        </StepButton>
      </header>
      <section aria-label="Request metadata" className="mt-2 flex items-center gap-2">
        <span className={CHIP}>{request.method}</span>
        <Tooltip label={request.url}>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can open the tooltip */}
          <span tabIndex={0} className="min-w-0 flex-1 truncate font-mono text-xs">
            {request.url}
          </span>
        </Tooltip>
        <CopyButton text={request.url} label="Copy URL" />
        <Tooltip label="More request info">
          <Button
            variant="icon"
            aria-label="More request info"
            aria-expanded={moreInfo}
            onClick={() => setMoreInfo(!moreInfo)}
            className="min-[35rem]:hidden"
          >
            <ChevronDown className={cn(moreInfo && 'rotate-180')} />
          </Button>
        </Tooltip>
      </section>
      {moreInfo && (
        <p
          data-testid="full-url"
          className="mt-2 overflow-x-auto bg-muted p-1.5 font-mono text-xs whitespace-nowrap min-[35rem]:hidden"
        >
          {request.url}
        </p>
      )}
      <div className={cn('mt-2 flex-wrap gap-2 min-[35rem]:flex', moreInfo ? 'flex' : 'hidden')}>
        <span className="border px-1.5 py-0.5 font-mono text-xs">{request.resourceType}</span>
        <span className={CHIP}>matched "{request.matchedPattern}"</span>
      </div>
      {/* The payload view: decoded Hits or the raw API Call payload. */}
      <div className="mt-3">
        {vendor ? (
          <DecodedPayloadView vendor={vendor} payload={payload} />
        ) : (
          <RawPayloadView payload={payload} />
        )}
      </div>
    </article>
  )
}

/** DESIGN.md mono chip: Toolbar Grey fill, mono text. */
const CHIP = 'bg-muted px-1.5 py-0.5 font-mono text-xs'

function StepButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={label}>
      <Button
        variant="icon"
        aria-label={label}
        disabled={!onClick}
        onClick={onClick}
        className="disabled:opacity-40"
      >
        {children}
      </Button>
    </Tooltip>
  )
}

/** Top-level entries of a JSON Payload, otherwise its `key=value` pairs. */
function apiCallParameterCount(payload: string): number {
  if (isJsonDocument(payload)) return Object.keys(JSON.parse(payload)).length
  return splitHits(payload).flatMap(hitPairs).length
}

function InFlightIndicator() {
  return (
    <span role="status" aria-label="In flight" className="mt-1.5 inline-flex">
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
    </span>
  )
}
