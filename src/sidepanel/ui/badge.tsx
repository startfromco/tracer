import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Badge variants, coloured per DESIGN.md (default is the Blue Wash status chip).
const variants = {
  default: 'bg-accent text-accent-foreground',
  secondary: 'bg-muted text-foreground',
  destructive: 'bg-destructive text-primary-foreground',
}

export function Badge({
  variant = 'default',
  className,
  ...props
}: ComponentProps<'span'> & { variant?: keyof typeof variants }) {
  return (
    <span
      className={cn('px-1.5 text-xs font-medium tabular-nums', variants[variant], className)}
      {...props}
    />
  )
}
