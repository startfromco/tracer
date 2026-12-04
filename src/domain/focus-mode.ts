/** What engaging Focus Mode did: how many extensions it turned off, and the names of what it could not change. */
export interface FocusModeSummary {
  disabled: number
  notificationsBlocked: boolean
  failed: string[]
}

/** The toast after a Start that engaged Focus Mode (SOURCE §11.4). */
export function focusModeMessage({ disabled, failed }: FocusModeSummary): string {
  const turnedOff = `Focus Mode turned off ${disabled} ${disabled === 1 ? 'extension' : 'extensions'}`
  return failed.length > 0
    ? `${turnedOff} but couldn't change: ${failed.join(', ')}.`
    : `${turnedOff} and blocked site notifications.`
}
