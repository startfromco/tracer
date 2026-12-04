// The Pending Restore banner (#9, ADR-0004): the one place the panel changes browser state itself,
// because only its click carries the user gesture Chrome may require to turn an extension back on.
import { useEffect, useState } from 'react'
import {
  FOCUS_MODE_KEY,
  readFocusModeState,
  turnBackOn,
  writeFocusModeState,
} from '../storage/focus-mode'
import { Button } from './ui/button'
import { usePermission } from './usePermission'

const MANAGEMENT: chrome.permissions.Permissions = { permissions: ['management'] }
const EXTENSIONS_PAGE = 'chrome://extensions'

/** Drops `ids` from the saved state, re-read so a change the background made meanwhile is kept. */
async function forget(ids: (id: string) => boolean) {
  const state = await readFocusModeState()
  await writeFocusModeState({
    ...state,
    disabledExtensionIds: state.disabledExtensionIds.filter((id) => !ids(id)),
  })
}

/** What Focus Mode left off, read from the saved state and kept current. */
function usePendingIds() {
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => {
    const read = () =>
      readFocusModeState().then(
        (state) => setIds(state.disabledExtensionIds),
        (err) => console.error('reading the Focus Mode state failed', err),
      )
    const onChanged = (changes: object, area: string) => {
      if (area === 'local' && FOCUS_MODE_KEY in changes) void read()
    }
    void read()
    chrome.storage.onChanged.addListener(onChanged)
    return () => chrome.storage.onChanged.removeListener(onChanged)
  }, [])
  return ids
}

/** Names by id; an id stays its own name when `management` cannot say. */
function useNames(ids: string[]) {
  const [names, setNames] = useState<Record<string, string>>({})
  const key = ids.join()
  useEffect(() => {
    let current = true
    for (const id of key ? key.split(',') : [])
      chrome.management?.get(id).then(
        ({ name }) => current && setNames((known) => ({ ...known, [id]: name })),
        () => {},
      )
    return () => {
      current = false
    }
  }, [key])
  return (id: string) => names[id] ?? id
}

/** `primary` is false when the view below has its own filled button (DESIGN.md One Filled Button Rule). */
export function PendingRestoreBanner({ primary }: { primary: boolean }) {
  const ids = usePendingIds()
  const name = useNames(ids)
  // The user can revoke `management` in Chrome; asking again needs this click too.
  const permitted = usePermission(MANAGEMENT, true)
  const [failures, setFailures] = useState<Record<string, number>>({})

  /** Runs inside the click handler, so Chrome sees the user gesture. */
  async function restore(targets: string[]) {
    try {
      if (!permitted) {
        // A grant reaches `permitted` through chrome.permissions.onAdded.
        if (!(await chrome.permissions.request(MANAGEMENT))) return
      }
      const done = new Set<string>()
      for (const id of targets) {
        if (await turnBackOn(id)) done.add(id)
        else setFailures((counts) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }))
      }
      if (done.size > 0) await forget((id) => done.has(id))
    } catch (err) {
      console.error('turning extensions back on failed', err)
    }
  }

  if (ids.length === 0) return null
  return (
    <section aria-label="Pending Restore" className="flex flex-col gap-1 border-b px-2 py-1.5">
      <p className="font-medium">
        Focus Mode left {ids.length} {ids.length === 1 ? 'extension' : 'extensions'} off
      </p>
      <ul>
        {ids.map((id) => (
          <li key={id} className="flex h-7 items-center gap-1">
            <span className="flex-1 truncate">{name(id)}</span>
            {(failures[id] ?? 0) >= 2 && (
              <a
                href={EXTENSIONS_PAGE}
                className="text-primary underline"
                // A page cannot navigate to chrome:// itself.
                onClick={(event) => {
                  event.preventDefault()
                  void chrome.tabs.create({ url: EXTENSIONS_PAGE })
                }}
              >
                Open chrome://extensions
              </a>
            )}
            {failures[id] && (
              <Button aria-label={`Retry ${name(id)}`} onClick={() => void restore([id])}>
                Retry
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-1">
        <Button
          onClick={() =>
            forget(() => true).catch((err) => console.error('leaving them off failed', err))
          }
        >
          Leave them off
        </Button>
        <Button variant={primary ? 'primary' : 'ghost'} onClick={() => void restore(ids)}>
          {permitted ? 'Turn all on' : 'Grant permission'}
        </Button>
      </div>
    </section>
  )
}
