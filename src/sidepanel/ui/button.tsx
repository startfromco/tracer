import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Button, cut to the variants DESIGN.md uses so far.
const variants = {
  primary: 'bg-primary px-2.5 py-1 text-primary-foreground',
  destructive: 'bg-destructive px-2.5 py-1 text-primary-foreground',
  outline: 'border px-2.5 py-1',
  ghost: 'px-2 py-1 text-muted-foreground hover:text-foreground',
  icon: 'size-6 text-muted-foreground hover:text-foreground aria-pressed:text-primary',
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
