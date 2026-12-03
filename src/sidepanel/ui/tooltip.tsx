import { Tooltip as Radix } from 'radix-ui'
import type { ReactElement, ReactNode } from 'react'

/** An opaque, square, hairline-bordered tooltip with no shadow (DESIGN.md). */
export function Tooltip({
  label,
  children,
  ...root
}: { label: ReactNode; children: ReactElement } & Omit<Radix.TooltipProps, 'children'>) {
  return (
    <Radix.Root {...root}>
      <Radix.Trigger asChild>{children}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          sideOffset={4}
          className="z-50 border bg-background px-2 py-1 text-xs text-foreground"
        >
          {label}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}

export const TooltipProvider = Radix.Provider
