// Focus Mode (SOURCE §11.4, ADR-0004): turns off the user's other extensions and blocks
// site notifications, saving what it changed before each change.
import { FOCUS_MODE_PERMISSIONS, type FocusModeSummary } from '../domain/focus-mode'
import {
  type FocusModeState,
  readFocusModeState,
  turnBackOn,
  writeFocusModeState,
} from '../storage/focus-mode'
import { readRecordingSettings } from '../storage/recording-settings'

const ALL_SITES = '<all_urls>'

/** Engages Focus Mode if it is on and permitted; undefined when it is not. Never throws. */
export async function engageFocusMode(): Promise<FocusModeSummary | undefined> {
  try {
    const settings = await readRecordingSettings()
    // The user can remove the permissions in Chrome while the setting stays on.
    if (!settings.focusMode || !(await chrome.permissions.contains(FOCUS_MODE_PERMISSIONS)))
      return undefined
    const state = await readFocusModeState()
    const summary: FocusModeSummary = { disabled: 0, notificationsBlocked: false, failed: [] }
    const save = (change: Partial<FocusModeState>) => {
      Object.assign(state, change)
      return writeFocusModeState(state)
    }

    await save({ notificationsBlocked: true })
    try {
      await chrome.contentSettings.notifications.set({
        primaryPattern: ALL_SITES,
        setting: 'block',
      })
      summary.notificationsBlocked = true
    } catch (err) {
      console.error('blocking site notifications failed', err)
      summary.failed.push('site notifications')
      await save({ notificationsBlocked: false })
    }

    const excluded = new Set([chrome.runtime.id, ...settings.focusModeExcludedExtensionIds])
    const targets = (await chrome.management.getAll()).filter(
      (item) =>
        item.type === 'extension' && item.enabled && item.mayDisable && !excluded.has(item.id),
    )
    for (const { id, name } of targets) {
      // Turned on by hand during a Pending Restore: it stays saved whatever happens now.
      const pending = state.disabledExtensionIds.includes(id)
      if (!pending) await save({ disabledExtensionIds: [...state.disabledExtensionIds, id] })
      try {
        await chrome.management.setEnabled(id, false)
        summary.disabled++
      } catch (err) {
        console.error(`turning off ${name} failed`, err)
        summary.failed.push(name)
        if (!pending)
          await save({
            disabledExtensionIds: state.disabledExtensionIds.filter((kept) => kept !== id),
          })
      }
    }
    return summary
  } catch (err) {
    console.error('engaging Focus Mode failed', err)
    return { disabled: 0, notificationsBlocked: false, failed: ['Focus Mode'] }
  }
}

/** Puts back what Focus Mode changed; whatever stays saved is left for a later restore. Never throws. */
export async function releaseFocusMode(): Promise<void> {
  try {
    const state = await readFocusModeState()
    if (state.notificationsBlocked) {
      try {
        await chrome.contentSettings.notifications.clear({})
        state.notificationsBlocked = false
        await writeFocusModeState(state)
      } catch (err) {
        console.error('restoring site notifications failed', err)
      }
    }
    for (const id of [...state.disabledExtensionIds]) {
      if (!(await turnBackOn(id))) continue
      state.disabledExtensionIds = state.disabledExtensionIds.filter((kept) => kept !== id)
      await writeFocusModeState(state)
    }
  } catch (err) {
    console.error('releasing Focus Mode failed', err)
  }
}

/** Drops `ids` from the Pending Restore: the panel turned them back on, or the user left them off. Never throws. */
export async function forgetPendingRestore(ids: string[]): Promise<void> {
  try {
    const state = await readFocusModeState()
    await writeFocusModeState({
      ...state,
      disabledExtensionIds: state.disabledExtensionIds.filter((id) => !ids.includes(id)),
    })
  } catch (err) {
    console.error('forgetting the Pending Restore failed', err)
  }
}
