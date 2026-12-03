// The hand-written guard on an uploaded Apps file (SOURCE §6.3). All-or-nothing:
// any error rejects the whole file, and every error carries its JSON path.
// The file names both levels `matchers` (SOURCE §6.3); inside Tracer they are `groups` and `patterns`.

export interface PatternGroup {
  name: string
  patterns: string[]
}

export interface UploadedApp {
  appName: string
  groups: PatternGroup[]
}

export type PatternUploadResult =
  | { ok: true; apps: UploadedApp[] }
  | { ok: false; errors: string[] }

export const MAX_UPLOAD_BYTES = 102_400

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonBlank = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== ''

const unknownKeys = (value: Record<string, unknown>, path: string, allowed: string[]) =>
  Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${path}.${key}: unknown key`)

export function parsePatternUpload(text: string): PatternUploadResult {
  if (new TextEncoder().encode(text).length > MAX_UPLOAD_BYTES)
    return { ok: false, errors: ['$: the file is larger than 100 KB (102,400 bytes)'] }
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['$: not valid JSON'] }
  }
  const single = isObject(root)
  if (!single && !(Array.isArray(root) && root.length > 0))
    return { ok: false, errors: ['$: expected an App object or a non-empty array of Apps'] }

  const errors: string[] = []
  const apps: UploadedApp[] = []
  const appNames = new Set<string>()
  for (const [i, app] of (single ? [root] : (root as unknown[])).entries()) {
    const path = single ? '$' : `$[${i}]`
    if (!isObject(app)) {
      errors.push(`${path}: expected an App object`)
      continue
    }
    errors.push(...unknownKeys(app, path, ['appName', 'matchers']))
    const appName = nonBlank(app.appName) ? app.appName.trim() : undefined
    if (appName === undefined) errors.push(`${path}.appName: must be a non-blank string`)
    else if (appNames.has(appName))
      errors.push(`${path}.appName: duplicate appName "${appName}" in this file`)
    else appNames.add(appName)

    if (!Array.isArray(app.matchers) || app.matchers.length === 0) {
      errors.push(`${path}.matchers: must be a non-empty array of Pattern Groups`)
      continue
    }
    const groups: PatternGroup[] = []
    const groupNames = new Set<string>()
    for (const [j, group] of app.matchers.entries()) {
      const groupPath = `${path}.matchers[${j}]`
      if (!isObject(group)) {
        errors.push(`${groupPath}: expected a Pattern Group object`)
        continue
      }
      errors.push(...unknownKeys(group, groupPath, ['name', 'matchers']))
      const name = nonBlank(group.name) ? group.name.trim() : undefined
      if (name === undefined) errors.push(`${groupPath}.name: must be a non-blank string`)
      else if (groupNames.has(name))
        errors.push(`${groupPath}.name: duplicate name "${name}" in this App`)
      else groupNames.add(name)

      if (!Array.isArray(group.matchers) || group.matchers.length === 0) {
        errors.push(`${groupPath}.matchers: must be a non-empty array of patterns`)
        continue
      }
      const patterns = new Set<string>()
      for (const [k, pattern] of group.matchers.entries()) {
        if (nonBlank(pattern)) patterns.add(pattern.trim())
        else errors.push(`${groupPath}.matchers[${k}]: must be a non-blank string`)
      }
      if (name !== undefined) groups.push({ name, patterns: [...patterns] })
    }
    if (appName !== undefined) apps.push({ appName, groups })
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, apps }
}
