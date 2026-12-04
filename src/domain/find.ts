// Find in Request Details (SOURCE.md §15).

/** Where `query` starts in `text`, case-insensitive and literal, without overlaps. */
export function findMatches(text: string, query: string): number[] {
  if (!query) return []
  // shortcut: assumes lower-casing keeps string length, true outside a few rare letters such as 'İ'.
  const haystack = text.toLowerCase()
  const needle = query.toLowerCase()
  const starts: number[] = []
  for (
    let at = haystack.indexOf(needle);
    at >= 0;
    at = haystack.indexOf(needle, at + needle.length)
  )
    starts.push(at)
  return starts
}

/** Whether any of `texts` contains `query`, case-insensitive. */
export const anyMatches = (texts: (string | undefined)[], query: string) =>
  texts.some((text) => text !== undefined && findMatches(text, query).length > 0)

/**
 * `value` pruned to the branches that match `query` (SOURCE.md §15 filter mode): a matching key
 * keeps its whole subtree, a matching primitive keeps itself. `undefined` when nothing matches.
 */
export function filterJson(value: unknown, query: string): unknown {
  if (Array.isArray(value)) {
    const kept = value.map((item) => filterJson(item, query)).filter((item) => item !== undefined)
    return kept.length ? kept : undefined
  }
  if (value !== null && typeof value === 'object') {
    const kept = Object.entries(value).flatMap(([key, child]) => {
      const pruned = anyMatches([key], query) ? child : filterJson(child, query)
      return pruned === undefined ? [] : [[key, pruned]]
    })
    return kept.length ? Object.fromEntries(kept) : undefined
  }
  return anyMatches([String(value)], query) ? value : undefined
}

/** The lines of `text` that match `query`. */
export const filterLines = (text: string, query: string) =>
  text
    .split(/\r?\n/)
    .filter((line) => anyMatches([line], query))
    .join('\n')
