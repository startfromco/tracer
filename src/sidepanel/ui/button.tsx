import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Button at DevTools' 24px density, with 8%/12% state layers, every corner square.
const variants = {
  primary: 'h-6 bg-primary px-3 text-primary-foreground hover:brightness-110',
  destructive: 'h-6 bg-destructive px-3 text-destructive-foreground hover:brightness-110',
  outline: 'h-6 border border-border px-3 text-primary hover:bg-primary/8',
  ghost: 'h-6 px-2 text-primary hover:bg-primary/8 active:bg-primary/12',
  icon: 'size-6 text-muted-foreground hover:bg-foreground/8 hover:text-foreground active:bg-foreground/12 aria-pressed:bg-secondary aria-pressed:text-primary [&_svg]:size-4',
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
        'inline-flex shrink-0 items-center justify-center gap-1.5 text-xs font-medium transition-colors disabled:hover:bg-transparent [&_svg]:size-4',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
