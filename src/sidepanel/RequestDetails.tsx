import { ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { type CapturedRequest, isJsonDocument, requestPayload } from '../domain/captured-request'
import { hitPairs, splitHits } from '../domain/hit'
import { detectVendor } from '../domain/vendors'
import { RawPayloadView } from './RawPayloadView'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** The Request Details card for one Captured Request (SOURCE.md §8.2–§8.3). A missing step handler disables its button. */
export function RequestDetails({
  request,
  onPrevious,
  onNext,
}: {
  request: CapturedRequest
  onPrevious?: () => void
  onNext?: () => void
}) {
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
      {/* The payload view: decoded Hits or the raw API Call payload. */}
      {vendor ? <code>{payload}</code> : <RawPayloadView payload={payload} />}
    </article>
  )
}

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
