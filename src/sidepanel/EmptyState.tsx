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
      <Icon aria-hidden className="mb-3 size-6 text-muted-foreground" />
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1 flex max-w-72 flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
