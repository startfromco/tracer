// Match Patterns live in chrome.storage.local (#7). The panel writes them; the
// background reacts through onChanged.

export const MATCH_PATTERN_CONFIG_KEY = 'matchPatternConfig'

/** shortcut: Custom patterns only; Apps arrive with the upload ticket. */
export interface MatchPatternConfig {
  custom: string[]
}

const activePatterns = (config: MatchPatternConfig | undefined) => config?.custom ?? []

export async function readActivePatterns(): Promise<string[]> {
  const items = await chrome.storage.local.get(MATCH_PATTERN_CONFIG_KEY)
  return activePatterns(items[MATCH_PATTERN_CONFIG_KEY] as MatchPatternConfig | undefined)
}

export function onActivePatternsChanged(listener: (patterns: string[]) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[MATCH_PATTERN_CONFIG_KEY]
    if (area === 'local' && change) listener(activePatterns(change.newValue as MatchPatternConfig))
  })
}

export async function saveMatchPatternConfig(config: MatchPatternConfig): Promise<void> {
  await chrome.storage.local.set({ [MATCH_PATTERN_CONFIG_KEY]: config })
}
