// Match Patterns live in chrome.storage.local (#7). The panel writes them; the
// background reacts through onChanged.
import type { PatternGroup, UploadedApp } from '../domain/pattern-upload'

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
      .flatMap((app) => app.groups.flatMap((group) => group.patterns)),
  ]),
]

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

// shortcut: also reads the pre-rename `matchers` keys so M1 testers keep their Apps; drop after MVP.
type Untrusted = Record<string, unknown>

const toAppConfig = (value: unknown): AppConfig[] => {
  if (typeof value !== 'object' || value === null) return []
  const { appName, enabled, groups = (value as Untrusted).matchers } = value as Untrusted
  if (typeof appName !== 'string' || typeof enabled !== 'boolean' || !Array.isArray(groups))
    return []
  const patternGroups: PatternGroup[] = []
  for (const group of groups) {
    if (typeof group !== 'object' || group === null) return []
    const { name, patterns = (group as Untrusted).matchers } = group as Untrusted
    if (typeof name !== 'string' || !isStringArray(patterns)) return []
    patternGroups.push({ name, patterns })
  }
  return [{ appName, enabled, groups: patternGroups }]
}

/** Guard on the stored config (#14 trust boundaries): malformed patterns and Apps are dropped. */
function toMatchPatternConfig(value: unknown): MatchPatternConfig {
  if (typeof value !== 'object' || value === null) return EMPTY_CONFIG
  const { custom, apps } = value as Record<string, unknown>
  const config: MatchPatternConfig = {
    custom: Array.isArray(custom) ? custom.filter((item) => typeof item === 'string') : [],
  }
  if (Array.isArray(apps)) config.apps = apps.flatMap(toAppConfig)
  return config
}

/** A fresh install has no patterns (SOURCE §6.1). */
export async function readMatchPatternConfig(): Promise<MatchPatternConfig> {
  const items = await chrome.storage.local.get(MATCH_PATTERN_CONFIG_KEY)
  return toMatchPatternConfig(items[MATCH_PATTERN_CONFIG_KEY])
}

/** Returns a function that stops listening. */
export function onMatchPatternConfigChanged(
  listener: (config: MatchPatternConfig) => void,
): () => void {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[MATCH_PATTERN_CONFIG_KEY]
    if (area === 'local' && change) listener(toMatchPatternConfig(change.newValue))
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

/**
 * Applies `update` to the stored config, so a write never undoes another panel's change.
 * Returning the same object skips the write.
 */
export async function updateMatchPatternConfig(
  update: (config: MatchPatternConfig) => MatchPatternConfig,
): Promise<void> {
  const current = await readMatchPatternConfig()
  const next = update(current)
  if (next !== current) await saveMatchPatternConfig(next)
}
