// History grouping (SOURCE.md §10.3): by day, then by Page Visit.

import type { CapturedRequest } from './captured-request'
import { type PageVisitRef, pagePath, urlHost } from './page-visits'
import type { Snapshot } from './snapshot'
import { decodeRequest } from './vendors'

/** A Snapshot placed in a timeline at the time it was taken. */
export interface SnapshotItem {
  snapshot: Snapshot
  id: string
  sentAt: number
  page?: PageVisitRef
}

export const isSnapshotItem = (item: CapturedRequest | SnapshotItem): item is SnapshotItem =>
  'snapshot' in item

/** A Page Visit as a selectable row in a list, keyed by its section. */
export interface PageItem {
  id: string
  sentAt: number
  visit: NonNullable<HistorySection<unknown>['visit']>
}

export const isPageItem = (item: object): item is PageItem => 'visit' in item

export interface HistoryDay<T> {
  label: string
  sections: HistorySection<T>[]
}

/** One Page Visit's requests within a day; `visit` is absent for requests with no Page Visit. */
export interface HistorySection<T> {
  /** Unique across the history, e.g. to remember which sections are collapsed. */
  key: string
  visit?: {
    /** The Route the visit was entered with: its earliest item's page URL. */
    url: string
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
 * are listed, but a Page Visit's start and counts come from all of them. Without `now`, one
 * unlabelled day holds everything.
 */
export function groupHistory<T extends CapturedRequest | SnapshotItem>(
  requests: T[],
  now: number | undefined,
  shown: (request: T) => boolean = () => true,
): HistoryDay<T>[] {
  const newest = [...requests].sort((a, b) => b.sentAt - a.sentAt)
  // Newest first, so each visit ends up with its earliest item's time and URL.
  const entered = new Map<string, { startedAt: number; url: string }>()
  for (const { page, sentAt } of newest)
    if (page) entered.set(page.visitId, { startedAt: sentAt, url: page.url })

  const days = new Map<string, HistoryDay<T>>()
  for (const request of newest) {
    const label = now === undefined ? '' : dayLabel(request.sentAt, now)
    const day = days.get(label) ?? { label, sections: [] }
    days.set(label, day)
    const key = `${label}|${request.page?.visitId ?? ''}`
    let section = day.sections.find((s) => s.key === key)
    if (!section) {
      section = { key, requests: [] }
      if (request.page) {
        const { url, startedAt } = entered.get(request.page.visitId) ?? {
          url: request.page.url,
          startedAt: request.sentAt,
        }
        section.visit = {
          url,
          path: pagePath(url),
          hostname: urlHost(url),
          startedAt,
          analytics: 0,
          api: 0,
        }
      }
      day.sections.push(section)
    }
    if (shown(request)) section.requests.push(request)
    // Snapshots are not requests, so they leave the counts alone.
    if (section.visit && !isSnapshotItem(request)) {
      if (decodeRequest(request).vendor) section.visit.analytics++
      else section.visit.api++
    }
  }
  return [...days.values()]
    .map((day) => ({ ...day, sections: day.sections.filter((s) => s.requests.length > 0) }))
    .filter((day) => day.sections.length > 0)
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0)

export function dayLabel(time: number, now: number): string {
  const today = startOfDay(now)
  const day = startOfDay(time)
  if (day === today) return 'Today'
  if (day === startOfDay(today - 1)) return 'Yesterday'
  return new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

/** A section's Page Visit row, if it has one. */
export const pageItem = ({ key, visit }: HistorySection<unknown>): PageItem | undefined =>
  visit && { id: key, sentAt: visit.startedAt, visit }

/** The rows in list order: each Page Visit, then its requests unless it is collapsed. */
export const visibleRows = <T>(days: HistoryDay<T>[], collapsed: ReadonlySet<string>) =>
  days.flatMap((day) =>
    day.sections.flatMap((section): (T | PageItem)[] => {
      const page = pageItem(section)
      const requests = collapsed.has(section.key) ? [] : section.requests
      return page ? [page, ...requests] : requests
    }),
  )

/** A Recording's timeline: its Page Visit sections, and the requests and Snapshots in each, oldest first. */
export const timelineSections = <T extends CapturedRequest>(
  requests: T[],
  snapshots: Snapshot[] = [],
) =>
  groupHistory<T | SnapshotItem>(
    [
      ...requests,
      ...snapshots.map((snapshot) => ({
        snapshot,
        id: snapshot.id,
        sentAt: snapshot.at,
        page: snapshot.page,
      })),
    ],
    undefined,
  )
    .flatMap((day) => day.sections)
    .reverse()
    .map((section) => ({ ...section, requests: [...section.requests].reverse() }))
