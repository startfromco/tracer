// The Pending Restore banner (#9, ADR-0004): the one place the panel changes browser state itself,
// because only its click carries the user gesture Chrome may require to turn an extension back on.
import { useEffect, useState } from 'react'
import { FOCUS_MODE_KEY, readFocusModeState } from '../storage/focus-mode'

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

export function PendingRestoreBanner() {
  const ids = usePendingIds()
  const name = useNames(ids)
  if (ids.length === 0) return null
  return (
    <section aria-label="Pending Restore" className="border-b px-2 py-1.5">
      <p className="font-medium">
        Focus Mode left {ids.length} {ids.length === 1 ? 'extension' : 'extensions'} off
      </p>
      <ul>
        {ids.map((id) => (
          <li key={id}>{name(id)}</li>
        ))}
      </ul>
    </section>
  )
}
