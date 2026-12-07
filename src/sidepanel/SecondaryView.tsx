import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** A main-pane view other than Request Details: a back button, a title, then the content. */
export function SecondaryView({
  title,
  onBack,
  aside,
  children,
}: {
  title: string
  onBack: () => void
  /** The view's metadata or action, aligned right (DESIGN.md). */
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title}>
      <header className="-mx-3 -mt-3 mb-3 flex h-[26px] items-center gap-1 border-b bg-muted px-1 min-[35rem]:-mx-4">
        <Tooltip label="Back to request details">
          <Button variant="icon" aria-label="Back" onClick={onBack}>
            <ChevronLeft />
          </Button>
        </Tooltip>
        <h1 className="font-medium">{title}</h1>
        {aside && <span className="mr-2 ml-auto text-xs text-muted-foreground">{aside}</span>}
      </header>
      {children}
    </section>
  )
}
