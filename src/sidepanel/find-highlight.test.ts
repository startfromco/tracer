import { expect, test } from 'vitest'
import { highlightMatches } from './find-highlight'

const html = (markup: string) => {
  const root = document.createElement('div')
  root.innerHTML = markup
  return root
}

test('wraps every case-insensitive match in a mark, in document order', () => {
  const root = html('<p>Page_view and PAGE</p><td>no</td><span>page</span>')
  const { marks } = highlightMatches(root, 'page')
  expect(marks.map((mark) => mark.textContent)).toEqual(['Page', 'PAGE', 'page'])
  expect(root.querySelectorAll('mark[data-find-match]')).toHaveLength(3)
})

test('clearing leaves the original Text nodes and text intact', () => {
  const root = html('<p>a page b page c</p>')
  const text = root.querySelector('p')?.firstChild
  const { clear } = highlightMatches(root, 'page')
  clear()
  expect(root.innerHTML).toBe('<p>a page b page c</p>')
  expect(root.querySelector('p')?.firstChild).toBe(text)
})

test('clearing keeps text that changed while highlighted', () => {
  const root = html('<p>page one</p>')
  const text = root.querySelector('p')?.firstChild as Text
  const { clear } = highlightMatches(root, 'page')
  text.nodeValue = 'replaced'
  clear()
  expect(root.innerHTML).toBe('<p>replaced</p>')
})

test('an empty query marks nothing', () => {
  const root = html('<p>page</p>')
  expect(highlightMatches(root, '').marks).toEqual([])
})
