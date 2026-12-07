import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** shadcn's class joiner: later Tailwind classes win over earlier ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

// Hover or focus reveals a row action; touch devices have no hover, so it always shows there.
export const REVEAL =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'

/** Material's 8% hover and 12% press state layer, tinted from the text colour. */
export const STATE = 'hover:bg-foreground/8 active:bg-foreground/12'

/** A search or filter field: a 36px pill on the high container, ringed on focus. */
export const FIELD =
  'flex h-9 items-center gap-2 rounded-full bg-field px-3 text-muted-foreground focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring'

/** A primary tab: the active one is primary text over a 3px indicator with rounded top corners. */
export const TAB =
  'relative h-10 flex-1 text-xs font-medium text-muted-foreground hover:bg-foreground/8 hover:text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-primary after:opacity-0 data-[state=active]:text-primary data-[state=active]:after:opacity-100'

/** A section heading: title-small in the primary colour. */
export const SECTION = 'pb-1 font-medium text-primary'

/** A filter chip: 32px, outlined; the chosen one takes the secondary container. */
export const CHIP =
  'inline-flex h-8 items-center rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-foreground/8 aria-checked:border-transparent aria-checked:bg-secondary aria-checked:text-secondary-foreground aria-pressed:border-transparent aria-pressed:bg-secondary aria-pressed:text-secondary-foreground'

/** A key and value row: the key holds a fixed 2/5 column, a hairline beneath. */
export const KV_ROW = 'group flex items-start border-b py-2'
export const KV_KEY = 'w-2/5 shrink-0 pr-3 font-mono text-xs break-all text-muted-foreground'

/** A Material switch track and thumb (Radix Switch). */
export const SWITCH =
  'h-5 w-9 shrink-0 rounded-full border-2 border-outline bg-field data-[state=checked]:border-primary data-[state=checked]:bg-primary'
export const SWITCH_THUMB =
  'block size-3 translate-x-0.5 rounded-full bg-outline transition-transform duration-150 data-[state=checked]:size-3.5 data-[state=checked]:translate-x-4 data-[state=checked]:bg-primary-foreground motion-reduce:transition-none'

/** A dialog sheet: the high container with Material's 28px corners and level-3 shadow. */
export const DIALOG =
  'fixed inset-x-4 top-12 z-50 mx-auto max-w-lg rounded-3xl bg-field p-6 text-foreground shadow-xl'
