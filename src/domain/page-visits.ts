// Page Visit tracking (SOURCE §10.1, §16.3): where each Monitored Tab was, and when.

/** One top-level arrival of a tab on a URL: a navigation, load or Route change. */
export interface PageLanding {
  tabId: number
  url: string
  /** Epoch milliseconds. */
  at: number
  visitId: string
}

/** The Page Visit a Captured Request was sent during. */
export interface PageVisitRef {
  visitId: string
  /** The URL of the landing active at the request's Sent Time. */
  url: string
}

export const LANDINGS_PER_TAB = 200

/** The Route without its query; a `#/` or `#!/` fragment is a hash route. */
/** The URL's hostname. */
export const urlHost = (url: string) => new URL(url).hostname

export function pagePath(url: string): string {
  const { pathname, hash } = new URL(url)
  return pathname + (/^#!?\//.test(hash) ? hash.split('?')[0] : '')
}

/** Origin plus Page Path. */
export function pageKey(url: string): string {
  try {
    return new URL(url).origin + pagePath(url)
  } catch {
    return url
  }
}

/** Appends a landing; it joins the tab's current Page Visit when it stays on the same Page Path. */
export function addLanding(
  landings: PageLanding[],
  landing: Omit<PageLanding, 'visitId'>,
  newId: () => string,
): PageLanding[] {
  const last = landings.filter(({ tabId }) => tabId === landing.tabId).at(-1)
  const visitId = last && pageKey(last.url) === pageKey(landing.url) ? last.visitId : newId()
  const next = [...landings, { ...landing, visitId }]
  const ofTab = next.filter(({ tabId }) => tabId === landing.tabId)
  if (ofTab.length <= LANDINGS_PER_TAB) return next
  return next.filter((item) => item !== ofTab[0])
}

/** The tab's Page Visit active at `sentAt`: its latest landing at or before then. */
export function visitAt(
  landings: PageLanding[],
  tabId: number,
  sentAt: number,
): PageVisitRef | undefined {
  let active: PageLanding | undefined
  for (const landing of landings)
    if (landing.tabId === tabId && landing.at <= sentAt && landing.at >= (active?.at ?? -Infinity))
      active = landing
  return active && { visitId: active.visitId, url: active.url }
}

/** Guard on landings read back from chrome.storage.session. */
export const isPageLanding = (value: unknown): value is PageLanding =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as PageLanding).tabId === 'number' &&
  typeof (value as PageLanding).url === 'string' &&
  typeof (value as PageLanding).at === 'number' &&
  typeof (value as PageLanding).visitId === 'string'
