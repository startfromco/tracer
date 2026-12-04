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
