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

/** The extensions Focus Mode may turn off: every other enabled extension Chrome lets it disable. */
export const isFocusModeTarget = (item: chrome.management.ExtensionInfo) =>
  item.type === 'extension' && item.enabled && item.mayDisable && item.id !== chrome.runtime.id

/** The optional permissions Focus Mode needs; requested when it is switched on (ADR-0004). */
export const FOCUS_MODE_PERMISSIONS: chrome.permissions.Permissions = {
  permissions: ['management', 'contentSettings'],
}

/**
 * Tries to turn `id` back on; true once it is on, or no longer exists (#9). Shared by the background's silent
 * restore and the panel's click, which Chrome may require.
 */
export async function turnBackOn(id: string): Promise<boolean> {
  await chrome.management
    .setEnabled(id, true)
    .catch((err) => console.error(`turning ${id} back on failed`, err))
  return chrome.management.get(id).then(
    ({ enabled }) => enabled,
    () => true,
  )
}
