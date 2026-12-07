import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** DESIGN.md Empty states: a muted 32px stroke icon, a medium line, then muted lines saying what will show up. */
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
      <Icon aria-hidden strokeWidth={1.5} className="mb-3 size-8 text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 flex max-w-72 flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
