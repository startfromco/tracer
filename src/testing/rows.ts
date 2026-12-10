/** Query options for the request and Snapshot rows of a list, leaving out its Page Visit rows. */
export const ROW = { name: (name: string) => !name.startsWith('Page Visit ') }
