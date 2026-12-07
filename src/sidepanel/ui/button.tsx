import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn's Button, in Material 3's shapes: pill buttons, circular icon buttons.
const variants = {
  primary: 'h-9 rounded-full bg-primary px-4 text-primary-foreground hover:brightness-110',
  destructive:
    'h-9 rounded-full bg-destructive px-4 text-destructive-foreground hover:brightness-110',
  outline: 'h-9 rounded-full border border-outline px-4 text-primary hover:bg-primary/8',
  ghost: 'h-9 rounded-full px-3 text-primary hover:bg-primary/8 active:bg-primary/12',
  icon: 'size-8 rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground active:bg-foreground/12 aria-pressed:bg-secondary aria-pressed:text-secondary-foreground [&_svg]:size-[18px]',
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
