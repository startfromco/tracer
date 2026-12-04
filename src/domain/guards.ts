// Hand-written guards shared across trust boundaries (ADR-0006).

/** The strings in `value` when it is an array; anything else reads as none. */
export const stringItems = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
