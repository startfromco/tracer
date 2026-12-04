/** What engaging Focus Mode did: how many extensions it turned off, and the names of what it could not change. */
export interface FocusModeSummary {
  disabled: number
  notificationsBlocked: boolean
  failed: string[]
}
