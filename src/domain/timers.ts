/** setTimeout and clearTimeout, passed in so tests can swap in fake time. */
export interface Timers {
  setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void
}
