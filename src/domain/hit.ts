export type ValueType = 'string' | 'number' | 'boolean' | 'json'

/** Percent-decodes with `+` as space; returns the raw text when the encoding is malformed. */
export function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '))
  } catch {
    return raw
  }
}

export function detectValueType(value: string): { type: ValueType; prettyValue?: string } {
  if (value === 'true' || value === 'false') return { type: 'boolean' }
  if (value.trim() !== '' && Number.isFinite(Number(value))) return { type: 'number' }
  if (/^\s*(\{[\s\S]*\}|\[[\s\S]*\])\s*$/.test(value)) {
    try {
      return { type: 'json', prettyValue: JSON.stringify(JSON.parse(value), null, 2) }
    } catch {}
  }
  return { type: 'string' }
}

/** One Hit per non-empty line of a Payload. */
export function splitHits(payload: string): string[] {
  return payload.split(/\r?\n/).filter((line) => line !== '')
}
