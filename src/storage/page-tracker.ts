// Page Visit landings live in chrome.storage.session so they outlive a service-worker
// restart but not the browser session (SOURCE §16.3). Only the background uses them.
import { isPageLanding, type PageLanding } from '../domain/page-visits'

const PAGE_TRACKER_KEY = 'page-tracker'

/** Malformed entries read as missing. */
export async function readPageLandings(): Promise<PageLanding[]> {
  const stored: unknown = (await chrome.storage.session.get(PAGE_TRACKER_KEY))[PAGE_TRACKER_KEY]
  return Array.isArray(stored) ? stored.filter(isPageLanding) : []
}

export const writePageLandings = (landings: PageLanding[]) =>
  chrome.storage.session.set({ [PAGE_TRACKER_KEY]: landings })
