import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** DESIGN.md Empty states: a 20px stroke icon, a bold line, then muted lines saying what will show up. */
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
    <div className="flex h-full flex-col items-center justify-center text-center">
      <Icon aria-hidden className="mb-2 size-5 text-muted-foreground" />
      <p className="font-semibold">{title}</p>
      <p className="flex flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
