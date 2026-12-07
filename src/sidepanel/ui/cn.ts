import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** shadcn's class joiner: later Tailwind classes win over earlier ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

// Hover or focus reveals a row action; touch devices have no hover, so it always shows there.
export const REVEAL =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'

/** Material's 8% hover and 12% press state layer, tinted from the text colour. */
export const STATE = 'hover:bg-foreground/8 active:bg-foreground/12'

/** A DevTools filter field: 24px, a hairline box on the base surface, ringed on focus. */
export const FIELD =
  'flex h-6 items-center gap-1.5 border border-border bg-background px-2 text-muted-foreground focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring'

/** A DevTools tab: 26px, sized to its label; the active one is primary text over a 2px indicator. */
export const TAB =
  'relative h-[26px] px-3 text-xs text-muted-foreground hover:bg-foreground/8 hover:text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:opacity-0 data-[state=active]:text-primary data-[state=active]:after:opacity-100'

/** The grey strip a row of TABs sits on, as in a DevTools tabbed pane. */
export const TAB_STRIP = 'flex border-b bg-muted'

/** A section heading, as DevTools titles its Headers sections. */
export const SECTION = 'pb-1 font-medium text-foreground'

/** A DevTools filter button: 20px, borderless; the chosen one takes the secondary container. */
export const CHIP =
  'inline-flex h-5 items-center border border-transparent px-2 text-xs text-foreground hover:bg-foreground/8 aria-checked:border-transparent aria-checked:bg-secondary aria-checked:text-secondary-foreground aria-pressed:border-transparent aria-pressed:bg-secondary aria-pressed:text-secondary-foreground'

/** A key and value row: the key holds a fixed 2/5 column, a hairline beneath. */
export const KV_ROW = 'group flex items-start border-b py-1'
export const KV_KEY = 'w-2/5 shrink-0 pr-3 font-mono text-xs break-all text-muted-foreground'

/** A Material switch track and thumb (Radix Switch). */
export const SWITCH =
  'h-5 w-9 shrink-0 border-2 border-outline bg-field data-[state=checked]:border-primary data-[state=checked]:bg-primary'
export const SWITCH_THUMB =
  'block size-3 translate-x-0.5 bg-outline transition-transform duration-150 data-[state=checked]:size-3.5 data-[state=checked]:translate-x-4 data-[state=checked]:bg-primary-foreground motion-reduce:transition-none'

/** A dialog sheet: the base surface in a hairline, with square corners and the one shadow. */
export const DIALOG =
  'fixed inset-x-4 top-12 z-50 mx-auto max-w-lg border bg-background p-4 text-foreground shadow-xl'
