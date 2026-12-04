import { ChevronDown, ChevronUp } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { type ReactNode, useRef, useState } from 'react'
import {
  type CapturedRequest,
  isJsonDocument,
  requestPayload,
  requestTitle,
} from '../domain/captured-request'
import { hitPairs, splitHits } from '../domain/hit'
import { requestVendor } from '../domain/vendors'
import { DecodedPayloadView } from './DecodedPayloadView'
import { FindBar, FindFilter } from './FindBar'
import { HeadersView } from './HeadersView'
import { RawPayloadView } from './RawPayloadView'
import { ResponseView } from './ResponseView'
import { Button } from './ui/button'
import { cn } from './ui/cn'
import { CopyButton } from './ui/copy-button'
import { Spinner } from './ui/spinner'
import { Tooltip } from './ui/tooltip'

/** The Request Details card for one Captured Request (SOURCE.md §8.2–§8.3). A missing step handler disables its button. */
export function RequestDetails({
  request,
  inFlight,
  onPrevious,
  onNext,
  stepping = true,
}: {
  request: CapturedRequest
  /** An In-flight Request: sent, not yet completed. */
  inFlight?: boolean
  onPrevious?: () => void
  onNext?: () => void
  /** False hides Previous and Next, as when the sidebar is docked beside the details. */
  stepping?: boolean
}) {
  const { payload, vendor, events, title, untitled } = describeRequest(request)
  const pasted = request.source === 'manual'
  const parameters = vendor
    ? events.reduce((sum, event) => sum + event.params.length, 0)
    : apiCallParameterCount(payload)
  const summary = [
    vendor?.shortName ?? 'API call',
    events.length > 1 && `${events.length} hits`,
    `${parameters} parameters`,
    pasted ? 'Pasted' : new Date(request.sentAt).toLocaleTimeString(),
    request.initiator && URL.parse(request.initiator)?.hostname,
  ]
  const payloadView = vendor ? (
    <DecodedPayloadView vendor={vendor} payload={payload} />
  ) : (
    <RawPayloadView payload={payload} />
  )
  const searched = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState('')
  return (
    <FindFilter value={filter}>
      <FindBar target={searched} onFilter={setFilter} />
      <article ref={searched} className="border p-3">
        <header className="flex items-start gap-2">
          {inFlight && <InFlightIndicator />}
          <div className="min-w-0 flex-1">
            <h1 className={cn('text-lg font-bold', !untitled && 'font-mono')}>
              {events.length > 1 ? (
                <Tooltip label={events.map((event) => event.name).join(', ')}>
                  {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users can open the tooltip */}
                  <span tabIndex={0}>{`${events[0].name} +${events.length - 1}`}</span>
                </Tooltip>
              ) : (
                title
              )}
            </h1>
            <p className="text-xs text-muted-foreground tabular-nums">
              {summary.filter(Boolean).join(' · ')}
            </p>
          </div>
          {stepping && (
            <>
              <StepButton label="Previous request" onClick={onPrevious}>
                <ChevronUp />
              </StepButton>
              <StepButton label="Next request" onClick={onNext}>
                <ChevronDown />
              </StepButton>
            </>
          )}
        </header>
        {pasted ? (
          // SOURCE.md §8.4: a Manual Paste shows its Payload only.
          <div className="mt-3">{payloadView}</div>
        ) : (
          <CapturedSections request={request} inFlight={inFlight} vendor={!!vendor}>
            {payloadView}
          </CapturedSections>
        )}
      </article>
    </FindFilter>
  )
}

/** The metadata bar and the Payload / Headers / Response tabs of a captured request. */
function CapturedSections({
  request,
  inFlight,
  vendor,
  children,
}: {
  request: CapturedRequest
  inFlight?: boolean
  vendor: boolean
  children: ReactNode
}) {
  const [moreInfo, setMoreInfo] = useState(false)
  return (
    <>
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
        <span className={CHIP}>{request.resourceType}</span>
        <span className={CHIP}>matched "{request.matchedPattern}"</span>
      </div>
      {/* SOURCE.md §8.4: keyed so a new selection opens on its own default tab. */}
      <Tabs.Root
        key={request.id}
        defaultValue={!vendor && request.method.toUpperCase() === 'GET' ? 'response' : 'payload'}
        className="mt-3"
      >
        <Tabs.List className="flex border-b">
          {TABS.map(([value, label]) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="h-8 flex-1 text-xs text-muted-foreground data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-accent data-[state=active]:text-primary"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="payload" className="mt-3">
          {children}
        </Tabs.Content>
        <Tabs.Content value="headers" className="mt-3">
          <HeadersView request={request} inFlight={inFlight} />
        </Tabs.Content>
        <Tabs.Content value="response" className="mt-3">
          <ResponseView request={request} inFlight={inFlight} />
        </Tabs.Content>
      </Tabs.Root>
    </>
  )
}

/** The request's Payload, Vendor and decoded events, shared by the details card and the sidebar. */
export function describeRequest(request: CapturedRequest) {
  const payload = requestPayload(request)
  const vendor = requestVendor(request)
  const events = vendor?.decode(payload) ?? []
  const named = requestTitle(request, events)
  return { payload, vendor, events, title: named ?? 'Pasted payload', untitled: !named }
}

const TABS = [
  ['payload', 'Payload'],
  ['headers', 'Headers'],
  ['response', 'Response'],
] as const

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
    <span role="img" aria-label="In flight" className="mt-1.5 inline-flex">
      <Spinner />
    </span>
  )
}
