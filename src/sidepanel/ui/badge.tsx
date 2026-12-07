import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Badge variants, coloured per DESIGN.md (default is the outlined chip).
const variants = {
  default: 'border border-outline',
  secondary: 'bg-muted text-foreground',
  destructive: 'bg-destructive text-destructive-foreground',
}

export function Badge({
  variant = 'default',
  className,
  ...props
}: ComponentProps<'span'> & { variant?: keyof typeof variants }) {
  return (
    <span
      className={cn(
        'rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
