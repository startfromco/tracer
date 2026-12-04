// What Focus Mode changed, saved before each change so it can be undone after a crash (SOURCE §11.4, §16.2).

export const FOCUS_MODE_KEY = 'focusMode'

export interface FocusModeState {
  disabledExtensionIds: string[]
  notificationsBlocked: boolean
}

export async function readFocusModeState(): Promise<FocusModeState> {
  const stored = (await chrome.storage.local.get(FOCUS_MODE_KEY))[FOCUS_MODE_KEY] as
    | Partial<FocusModeState>
    | undefined
  const ids = stored?.disabledExtensionIds
  return {
    disabledExtensionIds: Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string')
      : [],
    notificationsBlocked: stored?.notificationsBlocked === true,
  }
}

/** Removes the key once nothing is left to undo. */
export async function writeFocusModeState(state: FocusModeState): Promise<void> {
  if (state.disabledExtensionIds.length === 0 && !state.notificationsBlocked)
    await chrome.storage.local.remove(FOCUS_MODE_KEY)
  else await chrome.storage.local.set({ [FOCUS_MODE_KEY]: state })
}
