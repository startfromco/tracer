import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** shadcn's class joiner: later Tailwind classes win over earlier ones. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

// Hover or focus reveals a row action; touch devices have no hover, so it always shows there.
export const REVEAL =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'

/** A search or filter field: sunken, 28px tall, ringed on focus. */
export const FIELD =
  'flex h-7 items-center gap-1.5 bg-muted px-2 text-muted-foreground focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring'

/** A tab trigger: the active tab is bold over a 3px ink rule. */
export const TAB =
  '-mb-px h-8 flex-1 border-b-[3px] border-transparent text-xs font-medium text-muted-foreground hover:text-foreground data-[state=active]:border-foreground data-[state=active]:font-bold data-[state=active]:text-foreground'

/** A section heading: bold, over the 2px ink rule every section sits under. */
export const SECTION = 'border-b-2 border-foreground pb-1 font-bold'

/** A filter chip; the chosen one is ink-filled. */
export const CHIP =
  'h-6 px-2 text-xs font-medium hover:bg-muted aria-checked:bg-foreground aria-checked:text-background aria-pressed:bg-foreground aria-pressed:text-background'

/** A key and value row: the key holds a fixed 2/5 column, a hairline beneath. */
export const KV_ROW = 'group flex items-start gap-3 border-b py-1.5'
export const KV_KEY = 'w-2/5 shrink-0 font-mono text-xs font-semibold break-all'
