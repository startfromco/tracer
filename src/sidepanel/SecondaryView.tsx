import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

/** A main-pane view other than Request Details: a back button, a title, then the content. */
export function SecondaryView({
  title,
  onBack,
  children,
}: {
  title: string
  onBack: () => void
  children: ReactNode
}) {
  return (
    <section aria-label={title}>
      <header className="mb-3 flex items-center gap-1">
        <Tooltip label="Back to request details">
          <Button variant="icon" className="size-7" aria-label="Back" onClick={onBack}>
            <ChevronLeft />
          </Button>
        </Tooltip>
        <h1 className="text-base font-semibold">{title}</h1>
      </header>
      {children}
    </section>
  )
}
