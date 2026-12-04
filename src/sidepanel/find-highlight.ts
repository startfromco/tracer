import { findMatches } from '../domain/find'

/**
 * Wraps each match of `query` under `root` in `<mark data-find-match>` (SOURCE.md §15).
 * Each matched Text node stays in place, holding the text before its first match, so React
 * keeps a live handle on it; `clear` restores it unless React changed it meanwhile.
 */
export function highlightMatches(root: Node, query: string) {
  const marks: HTMLElement[] = []
  const restores: (() => void)[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode()) texts.push(walker.currentNode as Text)
  for (const text of texts) {
    const value = text.data
    const starts = findMatches(value, query)
    if (starts.length === 0) continue
    const added: Node[] = []
    for (const [i, start] of starts.entries()) {
      const mark = document.createElement('mark')
      mark.dataset.findMatch = ''
      mark.textContent = value.slice(start, start + query.length)
      marks.push(mark)
      added.push(mark)
      const end = start + query.length
      const next = starts[i + 1] ?? value.length
      if (next > end) added.push(document.createTextNode(value.slice(end, next)))
    }
    const head = value.slice(0, starts[0])
    text.after(...added)
    text.data = head
    restores.push(() => {
      for (const node of added) node.parentNode?.removeChild(node)
      if (text.data === head) text.data = value
    })
  }
  return {
    marks,
    clear: () => {
      for (const restore of restores) restore()
    },
  }
}
