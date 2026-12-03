// Match Patterns live in chrome.storage.local (#7). The panel writes them; the
// background reacts through onChanged.
import type { UploadedApp } from '../domain/pattern-upload'

export const MATCH_PATTERN_CONFIG_KEY = 'matchPatternConfig'

/** An uploaded App plus its on/off switch (SOURCE §16.2). */
export interface AppConfig extends UploadedApp {
  enabled: boolean
}

export interface MatchPatternConfig {
  custom: string[]
  /** Absent until the first upload. */
  apps?: AppConfig[]
}

const EMPTY_CONFIG: MatchPatternConfig = { custom: [] }

/** Every active pattern, de-duplicated, in matching order (SOURCE §6.1). */
export const activePatterns = (config: MatchPatternConfig) => [
  ...new Set([
    ...config.custom,
    ...(config.apps ?? [])
      .filter((app) => app.enabled)
      .flatMap((app) => app.matchers.flatMap((group) => group.matchers)),
  ]),
]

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
