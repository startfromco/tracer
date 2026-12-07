import { useEffect, useState } from 'react'

const WIDTH_KEY = 'tracer:sidebar-width'
const MIN = 200
const DEFAULT = 256

/** 640px at most, leaving 272px for the rail and the details (SOURCE.md §3.2). */
const maxWidth = () => Math.max(MIN, Math.min(640, window.innerWidth - 272))
const clamp = (width: number) => Math.min(Math.max(width, MIN), maxWidth())

/** The docked sidebar width, saved in `localStorage` (SOURCE.md §16.5). */
export function useSidebarWidth() {
  const [width, setWidth] = useState(() => Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT)
  // The limit depends on the panel width, so a resize re-clamps what is shown.
  const [, rerender] = useState(0)
  useEffect(() => {
    const onResize = () => rerender((n) => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const resize = (next: number) => {
    const clamped = clamp(next)
    localStorage.setItem(WIDTH_KEY, String(clamped))
    setWidth(clamped)
  }
  return [clamp(width), resize] as const
}

/** The drag handle on the docked sidebar's right edge, also driven by keys (SOURCE.md §10.4, §17). */
export function SidebarResizeHandle({
  width,
  onResize,
}: {
  width: number
  onResize: (width: number) => void
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA window-splitter pattern; <hr> can't take focus or keys.
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={maxWidth()}
      tabIndex={0}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 32 : 16
        const next = {
          ArrowLeft: width - step,
          ArrowRight: width + step,
          Home: MIN,
          End: maxWidth(),
          Enter: DEFAULT,
        }[event.key]
        if (next === undefined) return
        event.preventDefault()
        onResize(next)
      }}
      onDoubleClick={() => onResize(DEFAULT)}
      onMouseDown={(event) => {
        event.preventDefault()
        const startX = event.clientX
        const move = (moved: MouseEvent) => onResize(width + moved.clientX - startX)
        const stop = () => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', stop)
        }
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', stop)
      }}
      className="sticky top-0 z-10 -ml-1 h-screen w-1 shrink-0 cursor-col-resize hover:bg-primary focus-visible:bg-primary"
    />
  )
}
