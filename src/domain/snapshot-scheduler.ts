// When to take a Snapshot (SOURCE §11.3): once the tab's network has settled.
import type { Timers } from './correlator'

export const QUIET_MS = 500
/** Long-polling pages never settle, so a Snapshot waits at most this long. */
export const MAX_WAIT_MS = 5000

/** Holds at most one pending Snapshot for a tab and calls `shoot` with it once the tab settles. */
export function createSnapshotScheduler<T>(shoot: (job: T) => void, timers: Timers) {
  const inFlight = new Set<string>()
  let pending: { job: T } | undefined
  let quiet: ReturnType<typeof setTimeout> | undefined
  let cap: ReturnType<typeof setTimeout> | undefined

  const cancel = () => {
    pending = undefined
    for (const timer of [quiet, cap]) if (timer !== undefined) timers.clearTimeout(timer)
    quiet = cap = undefined
  }
  const fire = () => {
    if (!pending) return
    const { job } = pending
    cancel()
    shoot(job)
  }
  // Restarts the quiet period while nothing is in flight.
  const waitForQuiet = () => {
    if (quiet !== undefined) timers.clearTimeout(quiet)
    quiet = pending && inFlight.size === 0 ? timers.setTimeout(fire, QUIET_MS) : undefined
  }

  return {
    /** Replaces any Snapshot still waiting. */
    schedule(job: T) {
      cancel()
      pending = { job }
      cap = timers.setTimeout(fire, MAX_WAIT_MS)
      waitForQuiet()
    },
    requestStarted(id: string) {
      inFlight.add(id)
      waitForQuiet()
    },
    requestEnded(id: string) {
      if (inFlight.delete(id)) waitForQuiet()
    },
    cancel,
  }
}
