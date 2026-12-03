// Match Patterns live in chrome.storage.local (#7). The panel writes them; the
// background reacts through onChanged.

export const MATCH_PATTERN_CONFIG_KEY = 'matchPatternConfig'

/** shortcut: Custom patterns only; Apps arrive with the upload ticket. */
export interface MatchPatternConfig {
  custom: string[]
}

const EMPTY_CONFIG: MatchPatternConfig = { custom: [] }

/** Every active pattern, de-duplicated, in matching order (SOURCE §6.1). */
export const activePatterns = (config: MatchPatternConfig) => [...new Set(config.custom)]

/** A fresh install has no patterns (SOURCE §6.1). */
export async function readMatchPatternConfig(): Promise<MatchPatternConfig> {
  const items = await chrome.storage.local.get(MATCH_PATTERN_CONFIG_KEY)
  return (items[MATCH_PATTERN_CONFIG_KEY] as MatchPatternConfig | undefined) ?? EMPTY_CONFIG
}

/** Returns a function that stops listening. */
export function onMatchPatternConfigChanged(
  listener: (config: MatchPatternConfig) => void,
): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[MATCH_PATTERN_CONFIG_KEY]
    if (area === 'local' && change)
      listener((change.newValue as MatchPatternConfig | undefined) ?? EMPTY_CONFIG)
  }
  chrome.storage.onChanged.addListener(onChanged)
  return () => chrome.storage.onChanged.removeListener(onChanged)
}

export async function readActivePatterns(): Promise<string[]> {
  return activePatterns(await readMatchPatternConfig())
}

export function onActivePatternsChanged(listener: (patterns: string[]) => void): () => void {
  return onMatchPatternConfigChanged((config) => listener(activePatterns(config)))
}

export async function saveMatchPatternConfig(config: MatchPatternConfig): Promise<void> {
  await chrome.storage.local.set({ [MATCH_PATTERN_CONFIG_KEY]: config })
}
