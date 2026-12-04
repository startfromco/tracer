// Small formatters the panel and the exports share.

/** `1 request`, `2 requests`: `noun` with an `s` unless `n` is 1. */
export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** HH:MM:SS, as the history rows, the capture lamp and the Console show times. */
export const timeWithSeconds = (time: number) =>
  new Date(time).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
