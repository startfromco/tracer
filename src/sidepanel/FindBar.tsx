import { Search } from 'lucide-react'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { highlightMatches } from './find-highlight'

/** The Find bar: `Cmd/Ctrl+F` searches the text under `target` (SOURCE.md §15, §17). */
export function FindBar({ target }: { target: RefObject<HTMLElement | null> }) {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(0)
  const [query, setQuery] = useState('')
  const [marks, setMarks] = useState<HTMLElement[]>([])
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const returnFocus = useRef<Element | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // A modal dialog owns Escape while it is open.
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
        if (!open) return
        setOpen(false)
        if (returnFocus.current instanceof HTMLElement) returnFocus.current.focus()
        return
      }
      const mac = navigator.platform.startsWith('Mac')
      if (event.key.toLowerCase() !== 'f' || !(mac ? event.metaKey : event.ctrlKey)) return
      event.preventDefault()
      if (document.activeElement !== input.current) returnFocus.current = document.activeElement
      setOpen(true)
      setOpened((n) => n + 1)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (!opened) return
    input.current?.focus()
    input.current?.select()
  }, [opened])

  // Re-applies whenever the searched content changes: a new tab, Hit or request.
  useEffect(() => {
    const root = target.current
    if (!open || !root) return
    let current = { marks: [] as HTMLElement[], clear: () => {} }
    const observer = new MutationObserver(apply)
    function apply() {
      observer.disconnect()
      current.clear()
      current = highlightMatches(root as HTMLElement, query)
      setMarks(current.marks)
      setActive(0)
      observer.observe(root as HTMLElement, { subtree: true, childList: true, characterData: true })
    }
    apply()
    return () => {
      observer.disconnect()
      current.clear()
    }
  }, [open, query, target])

  if (!open) return null
  return (
    <div className="sticky top-0 z-10 flex items-center gap-1 border-b bg-background p-1">
      <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 bg-muted px-2 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0" aria-hidden />
        <input
          ref={input}
          type="search"
          aria-label="Find in request"
          placeholder="Find in request…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
        />
      </label>
      {query && (
        <span className="shrink-0 px-1 text-xs text-muted-foreground tabular-nums">
          {marks.length ? `${active + 1} of ${marks.length}` : '0 matches'}
        </span>
      )}
    </div>
  )
}
