// Settings that apply to Recordings started afterwards (SOURCE §14.1, §16.2).

export const RECORDING_SETTINGS_KEY = 'recordingSettings'

export interface RecordingSettings {
  /** Record Snapshots; off by default. */
  snapshots: boolean
  /** Focus Mode; off by default. */
  focusMode: boolean
  /** Extensions Focus Mode leaves on; kept when Focus Mode is turned off. */
  focusModeExcludedExtensionIds: string[]
}

const toRecordingSettings = (value: unknown): RecordingSettings => {
  const stored = value as Partial<RecordingSettings> | undefined
  const excluded = stored?.focusModeExcludedExtensionIds
  return {
    snapshots: stored?.snapshots === true,
    focusMode: stored?.focusMode === true,
    focusModeExcludedExtensionIds: Array.isArray(excluded)
      ? excluded.filter((id): id is string => typeof id === 'string')
      : [],
  }
}

export async function readRecordingSettings(): Promise<RecordingSettings> {
  const items = await chrome.storage.local.get(RECORDING_SETTINGS_KEY)
  return toRecordingSettings(items[RECORDING_SETTINGS_KEY])
}

/** Keeps stored keys this version does not know. */
export async function saveRecordingSettings(change: Partial<RecordingSettings>): Promise<void> {
  const items = await chrome.storage.local.get(RECORDING_SETTINGS_KEY)
  const current = (items[RECORDING_SETTINGS_KEY] ?? {}) as object
  await chrome.storage.local.set({ [RECORDING_SETTINGS_KEY]: { ...current, ...change } })
}

/** Returns a function that stops listening. */
export function onRecordingSettingsChanged(
  listener: (settings: RecordingSettings) => void,
): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[RECORDING_SETTINGS_KEY]
    if (area === 'local' && change) listener(toRecordingSettings(change.newValue))
  }
  chrome.storage.onChanged.addListener(onChanged)
  return () => chrome.storage.onChanged.removeListener(onChanged)
}
