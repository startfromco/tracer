import { ChevronDown, ChevronUp, ListFilter, Search, X } from 'lucide-react'
import { createContext, type RefObject, useEffect, useRef, useState } from 'react'
import { highlightMatches } from './find-highlight'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** The Find query while "Filter matches" is on, otherwise `''` (SOURCE.md §15 filter mode). */
export const FindFilter = createContext('')

/** The Find bar: `Cmd/Ctrl+F` searches the text under `target` (SOURCE.md §15, §17). */
export function FindBar({
  target,
  onFilter,
}: {
  target: RefObject<HTMLElement | null>
  /** Called with the query to filter by, or `''` to show everything. */
  onFilter: (query: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [filtering, setFiltering] = useState(false)
  const [opened, setOpened] = useState(0)
  const [query, setQuery] = useState('')
  const [marks, setMarks] = useState<HTMLElement[]>([])
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const returnFocus = useRef<Element | null>(null)

  const close = () => {
    setOpen(false)
    if (returnFocus.current instanceof HTMLElement) returnFocus.current.focus()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // A modal dialog owns Escape while it is open.
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
        if (open) close()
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
  })

  const filter = open && filtering ? query : ''
  useEffect(() => onFilter(filter), [filter, onFilter])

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

  useEffect(() => {
    const mark = marks[active]
    if (!mark) return
    mark.dataset.findActive = ''
    mark.scrollIntoView({ block: 'nearest' })
    return () => {
      delete mark.dataset.findActive
    }
  }, [marks, active])

  const step = (by: number) => {
    if (marks.length) setActive((active + by + marks.length) % marks.length)
  }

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
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          }}
          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
        />
      </label>
      {query && (
        <span className="shrink-0 px-1 text-xs text-muted-foreground tabular-nums">
          {marks.length ? `${active + 1} of ${marks.length}` : '0 matches'}
        </span>
      )}
      <Tooltip label="Filter matches">
        <Button
          variant="icon"
          aria-label="Filter matches"
          aria-pressed={filtering}
          onClick={() => setFiltering(!filtering)}
          className="aria-pressed:bg-accent"
        >
          <ListFilter />
        </Button>
      </Tooltip>
      <Tooltip label="Previous match">
        <Button variant="icon" aria-label="Previous match" onClick={() => step(-1)}>
          <ChevronUp />
        </Button>
      </Tooltip>
      <Tooltip label="Next match">
        <Button variant="icon" aria-label="Next match" onClick={() => step(1)}>
          <ChevronDown />
        </Button>
      </Tooltip>
      <Tooltip label="Close Find">
        <Button variant="icon" aria-label="Close Find" onClick={close}>
          <X />
        </Button>
      </Tooltip>
    </div>
  )
}
