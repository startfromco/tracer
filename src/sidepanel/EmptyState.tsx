import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** DESIGN.md Empty states: a 24px stroke icon, a bold line, then muted lines saying what will show up. */
export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">
        <Icon aria-hidden className="size-6" />
      </span>
      <p className="text-base font-medium">{title}</p>
      <p className="mt-1 flex max-w-72 flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
