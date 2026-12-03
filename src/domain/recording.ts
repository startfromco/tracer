const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const twoDigits = (n: number) => String(n).padStart(2, '0')

/** `<hostname> – <D Mon YYYY, HH:MM>` in local time (SOURCE.md §11.1); `url` is the tab's top-level URL at Start. */
export function recordingName(url: string, startedAt: number): string {
  const at = new Date(startedAt)
  const date = `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`
  const time = `${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())}`
  return `${new URL(url).hostname} – ${date}, ${time}`
}

/** A user-started, user-stopped journey on one Monitored Tab (GLOSSARY). Stored in `recordings`; never renamed. */
export interface Recording {
  id: string
  tabId: number
  /** The tab's top-level URL at Start. */
  url: string
  name: string
  /** Epoch milliseconds. */
  startedAt: number
  /** Absent while the Recording is active. */
  stoppedAt?: number
}

const WEB_STORE = /^https:\/\/(chromewebstore\.google\.com\/|chrome\.google\.com\/webstore)/

/** Why Record is disabled on a tab at `url` (SOURCE.md §11.1), or undefined when it can record. */
export function recordBlockedReason(url: string | undefined): string | undefined {
  const parsed = url ? URL.parse(url) : null
  if (!parsed) return 'This tab has no page to record'
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
    return `Tracer can't record ${parsed.protocol} pages`
  if (WEB_STORE.test(parsed.href)) return "Chrome doesn't let extensions record the Web Store"
  return undefined
}

/** True when a request from `tabId` sent at `sentAt` belongs to `recording`: both ends inclusive. */
export const isRecorded = (
  recording: Recording,
  { tabId, sentAt }: { tabId: number; sentAt: number },
) =>
  tabId === recording.tabId &&
  recording.startedAt <= sentAt &&
  sentAt <= (recording.stoppedAt ?? Number.POSITIVE_INFINITY)

/** Guard on records read back from IndexedDB (#14 trust boundaries). */
export function isRecording(value: unknown): value is Recording {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    ['id', 'url', 'name'].every((key) => typeof record[key] === 'string') &&
    typeof record.tabId === 'number' &&
    typeof record.startedAt === 'number' &&
    (record.stoppedAt === undefined || typeof record.stoppedAt === 'number')
  )
}
