// The Analytics Data Export (SOURCE.md §12.4, ADR-0005): every GA4 and Adobe Event as versioned JSON.

import { type CapturedRequest, requestPayload } from './captured-request'
import { pagePath, urlHost } from './page-visits'
import type { Recording } from './recording'
import { recordingHost } from './recording-list'
import type { DecodedEvent, DecodedParam, Vendor } from './vendor'
import { requestVendor } from './vendors'

export interface AnalyticsExportInput {
  recording: Recording
  /** Saved Captured Requests only: In-flight Requests are never exported. */
  requests: CapturedRequest[]
  exportedAt: number
}

const iso = (ms: number) => new Date(ms).toISOString()

/** The Analytics Data Export as pretty-printed JSON. */
export function analyticsJson({ recording, requests, exportedAt }: AnalyticsExportInput): string {
  const { startedAt, stoppedAt } = recording
  return JSON.stringify(
    {
      format: 'tracer.analytics',
      version: 1,
      exportedAt: iso(exportedAt),
      recording: {
        hostname: recordingHost(recording),
        startedAt: iso(startedAt),
        stoppedAt: stoppedAt === undefined ? null : iso(stoppedAt),
        durationMs: stoppedAt === undefined ? null : stoppedAt - startedAt,
      },
      pages: pages(recording, requests),
    },
    null,
    2,
  )
}

interface Page {
  path: string | null
  url: string | null
  host: string | null
  firstEventAt: string
  events: ReturnType<typeof event>[]
}

/** One Hit of an Analytics Request: its decoded Event, and its 1-based place in the request's batch. */
export interface RecordedHit {
  request: CapturedRequest
  vendor: Vendor
  event: DecodedEvent
  index: number
  size: number
}

/** Every Hit of the Analytics Requests in Sent Time order; requests with no recognised Vendor are left out. */
export function recordedHits(requests: CapturedRequest[]): RecordedHit[] {
  return [...requests]
    .sort((a, b) => a.sentAt - b.sentAt)
    .flatMap((request) => {
      const vendor = requestVendor(request)
      if (!vendor) return []
      const events = vendor.decode(requestPayload(request))
      return events.map((event, i) => ({
        request,
        vendor,
        event,
        index: i + 1,
        size: events.length,
      }))
    })
}

/** Pages and events run in Sent Time order. */
function pages(recording: Recording, requests: CapturedRequest[]): Page[] {
  const byVisit = new Map<string | undefined, Page>()
  for (const hit of recordedHits(requests)) {
    const { request } = hit
    const url = request.page?.url
    let page = byVisit.get(request.page?.visitId)
    if (!page) {
      page = {
        path: url === undefined ? null : pagePath(url),
        url: url ?? null,
        host: url === undefined ? null : urlHost(url),
        firstEventAt: iso(request.sentAt),
        events: [],
      }
      byVisit.set(request.page?.visitId, page)
    }
    page.events.push(event(hit, recording, page.path))
  }
  return [...byVisit.values()]
}

function event(
  { event: { name, params }, vendor, request, index, size }: RecordedHit,
  recording: Recording,
  path: string | null,
) {
  return {
    name,
    vendor: vendor.id,
    timestamp: iso(request.sentAt),
    offsetMs: request.sentAt - recording.startedAt,
    pagePath: path,
    ...(size > 1 && { batch: { index, size } }),
    properties: properties(vendor, params),
  }
}

const GA4_GROUPS = {
  common: 'params',
  event: 'eventParams',
  user: 'userProperties',
  unrecognized: 'other',
} as const

/** Adobe's file groups, in file order. */
export const ADOBE_GROUPS = ['eVars', 'props', 'other'] as const

/** An Adobe wire key's group: eVars are `v<N>`, props `c<N>`. */
export const adobeGroup = (key: string): (typeof ADOBE_GROUPS)[number] =>
  /^v[1-9]\d{0,2}$/.test(key) ? 'eVars' : /^c[1-9]\d{0,2}$/.test(key) ? 'props' : 'other'

const groupOf = (vendor: Vendor, { key, category }: DecodedParam) =>
  vendor.id === 'ga' ? GA4_GROUPS[category] : adobeGroup(key)

/**
 * The Hit's parameters in their file groups; every group is present, even when empty. A repeated
 * key becomes an array, and display keys shared by different wire keys fall back to the wire keys.
 */
function properties(vendor: Vendor, params: DecodedParam[]) {
  const names = vendor.id === 'ga' ? Object.values(GA4_GROUPS) : ADOBE_GROUPS
  const groups: Record<string, Record<string, unknown>> = {}
  for (const name of names) {
    // Each wire key's values, in first-sent order.
    const byKey = new Map<string, DecodedParam[]>()
    for (const param of params)
      if (groupOf(vendor, param) === name)
        byKey.set(param.key, [...(byKey.get(param.key) ?? []), param])
    const displayKeys = [...byKey.values()].map(([first]) => first.displayKey)
    const shared = (displayKey: string) =>
      displayKeys.indexOf(displayKey) !== displayKeys.lastIndexOf(displayKey)
    groups[name] = Object.fromEntries(
      [...byKey].map(([key, [first, ...rest]]) => [
        shared(first.displayKey) ? key : first.displayKey,
        rest.length === 0 ? value(first) : [first, ...rest].map(value),
      ]),
    )
  }
  return groups
}

/** Wire fidelity (ADR-0005): only values that parse as JSON objects or arrays are expanded. */
const value = ({ decodedValue, valueType }: DecodedParam): unknown =>
  valueType === 'json' ? JSON.parse(decodedValue) : decodedValue
