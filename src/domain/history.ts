// History grouping (SOURCE.md §10.3): by day, then by Page Visit.

import { type CapturedRequest, requestPayload } from './captured-request'
import { pagePath } from './page-visits'
import { detectVendor } from './vendors'

export interface HistoryDay<T> {
  label: string
  sections: HistorySection<T>[]
}

/** One Page Visit's requests within a day; `visit` is absent for requests with no Page Visit. */
export interface HistorySection<T> {
  /** Unique across the history, e.g. to remember which sections are collapsed. */
  key: string
  visit?: {
    path: string
    hostname: string
    /** The Sent Time of the visit's earliest request. */
    startedAt: number
    analytics: number
    api: number
  }
  requests: T[]
}

/**
 * Groups requests by local day, then Page Visit; everything newest first. Only `shown` requests
 * are listed, but a Page Visit's start and counts come from all of them.
 */
export function groupHistory<T extends CapturedRequest>(
  requests: T[],
  now: number,
  shown: (request: T) => boolean = () => true,
): HistoryDay<T>[] {
  const newest = [...requests].sort((a, b) => b.sentAt - a.sentAt)
  const started = new Map<string, number>()
  for (const { page, sentAt } of newest) if (page) started.set(page.visitId, sentAt)

  const days = new Map<string, HistoryDay<T>>()
  for (const request of newest) {
    const label = dayLabel(request.sentAt, now)
    const day = days.get(label) ?? { label, sections: [] }
    days.set(label, day)
    const key = `${label}|${request.page?.visitId ?? ''}`
    let section = day.sections.find((s) => s.key === key)
    if (!section) {
      section = { key, requests: [] }
      if (request.page) {
        const { url, visitId } = request.page
        const visit = { analytics: 0, api: 0, startedAt: started.get(visitId) ?? request.sentAt }
        section.visit = { path: pagePath(url), hostname: new URL(url).hostname, ...visit }
      }
      day.sections.push(section)
    }
    if (shown(request)) section.requests.push(request)
    if (section.visit) {
      if (detectVendor(request.url, requestPayload(request))) section.visit.analytics++
      else section.visit.api++
    }
  }
  return [...days.values()]
    .map((day) => ({ ...day, sections: day.sections.filter((s) => s.requests.length > 0) }))
    .filter((day) => day.sections.length > 0)
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0)

function dayLabel(time: number, now: number): string {
  const today = startOfDay(now)
  const day = startOfDay(time)
  if (day === today) return 'Today'
  if (day === startOfDay(today - 1)) return 'Yesterday'
  return new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

/** The requests in list order, leaving out collapsed sections. */
export const visibleRows = <T>(days: HistoryDay<T>[], collapsed: ReadonlySet<string>) =>
  days.flatMap((day) =>
    day.sections.flatMap((section) => (collapsed.has(section.key) ? [] : section.requests)),
  )
