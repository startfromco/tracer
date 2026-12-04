// Settings that apply to Recordings started afterwards (SOURCE §14.1, §16.2).

export const RECORDING_SETTINGS_KEY = 'recordingSettings'

export interface RecordingSettings {
  /** Record Snapshots; off by default. */
  snapshots: boolean
}

const toRecordingSettings = (value: unknown): RecordingSettings => ({
  snapshots: (value as Partial<RecordingSettings> | undefined)?.snapshots === true,
})

export async function readRecordingSettings(): Promise<RecordingSettings> {
  const items = await chrome.storage.local.get(RECORDING_SETTINGS_KEY)
  return toRecordingSettings(items[RECORDING_SETTINGS_KEY])
}

/** Keeps stored keys this version does not know (Focus Mode arrives in M4). */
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
