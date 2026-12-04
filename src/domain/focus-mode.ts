import { plural } from './format'

/** What engaging Focus Mode did: how many extensions it turned off, and the names of what it could not change. */
export interface FocusModeSummary {
  disabled: number
  notificationsBlocked: boolean
  failed: string[]
}

/** The toast after a Start that engaged Focus Mode (SOURCE §11.4). */
export function focusModeMessage({ disabled, failed }: FocusModeSummary): string {
  const turnedOff = `Focus Mode turned off ${plural(disabled, 'extension')}`
  return failed.length > 0
    ? `${turnedOff} but couldn't change: ${failed.join(', ')}.`
    : `${turnedOff} and blocked site notifications.`
}

/** The optional permissions Focus Mode needs; requested when it is switched on (ADR-0004). */
export const FOCUS_MODE_PERMISSIONS: chrome.permissions.Permissions = {
  permissions: ['management', 'contentSettings'],
}
