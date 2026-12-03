/** The first Match Pattern the URL contains (case-sensitive substring, SOURCE §6.1). */
export function firstMatch(url: string, patterns: readonly string[]): string | undefined {
  return patterns.find((pattern) => url.includes(pattern))
}
