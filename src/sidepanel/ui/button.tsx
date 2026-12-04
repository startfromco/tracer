import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Button, cut to the variants DESIGN.md uses so far.
const variants = {
  primary: 'h-7 bg-primary px-3 font-medium text-primary-foreground',
  destructive: 'h-7 bg-destructive px-3 font-medium text-primary-foreground',
  outline: 'h-7 border border-foreground px-3 font-medium hover:bg-muted',
  ghost: 'h-7 px-2 font-medium text-muted-foreground hover:text-foreground',
  icon: 'size-6 text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background',
}

export function Button({
  variant = 'ghost',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof variants }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1 text-xs transition-colors [&_svg]:size-4',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
