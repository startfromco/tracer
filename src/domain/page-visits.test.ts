import { expect, test } from 'vitest'
import { addLanding, type PageLanding, visitAt } from './page-visits'

let ids = 0
const newId = () => `v${++ids}`

/** Lands tab 1 on each URL in turn, one second apart; returns their visit ids. */
function land(...urls: string[]) {
  let landings: PageLanding[] = []
  urls.forEach((url, i) => {
    landings = addLanding(landings, { tabId: 1, url, at: i * 1000 }, newId)
  })
  return landings.map((landing) => landing.visitId)
}

test('reloads and query-string changes on the same origin and path stay in one Page Visit', () => {
  const [a, b, c] = land('https://a.com/p', 'https://a.com/p', 'https://a.com/p?q=1#top')
  expect(b).toBe(a)
  expect(c).toBe(a)
})

test('a different path or origin starts a new Page Visit', () => {
  const [a, b, c] = land('https://a.com/p', 'https://a.com/q', 'https://b.com/q')
  expect(new Set([a, b, c]).size).toBe(3)
})

test('a hash route is part of the Page Path; a plain fragment is not', () => {
  const [a, b, c, d] = land(
    'https://a.com/#/home',
    'https://a.com/#/home?tab=2',
    'https://a.com/#/cart',
    'https://a.com/#section',
  )
  expect(b).toBe(a)
  expect(c).not.toBe(a)
  expect(d).not.toBe(c)
})

test('returning to an earlier Page Path after another page starts a new Page Visit', () => {
  const [a, , c] = land('https://a.com/p', 'https://a.com/q', 'https://a.com/p')
  expect(c).not.toBe(a)
})

test('landings on different tabs do not share a Page Visit', () => {
  let landings = addLanding([], { tabId: 1, url: 'https://a.com/p', at: 0 }, newId)
  landings = addLanding(landings, { tabId: 2, url: 'https://a.com/p', at: 1 }, newId)
  expect(landings[1].visitId).not.toBe(landings[0].visitId)
})

test('only the latest 200 landings of a tab are kept', () => {
  let landings = addLanding([], { tabId: 2, url: 'https://a.com/', at: 0 }, newId)
  for (let at = 0; at < 205; at++)
    landings = addLanding(landings, { tabId: 1, url: `https://a.com/${at}`, at }, newId)
  const tab1 = landings.filter((landing) => landing.tabId === 1)
  expect(tab1).toHaveLength(200)
  expect(tab1[0].url).toBe('https://a.com/5')
  expect(landings.filter((landing) => landing.tabId === 2)).toHaveLength(1)
})

test('a request belongs to the latest landing of its tab at or before its Sent Time', () => {
  const landings: PageLanding[] = [
    { tabId: 1, url: 'https://a.com/p', at: 100, visitId: 'v1' },
    { tabId: 2, url: 'https://b.com/', at: 150, visitId: 'v2' },
    { tabId: 1, url: 'https://a.com/p?x=1', at: 200, visitId: 'v1' },
    { tabId: 1, url: 'https://a.com/q', at: 300, visitId: 'v3' },
  ]
  expect(visitAt(landings, 1, 50)).toBeUndefined()
  expect(visitAt(landings, 1, 250)).toEqual({ visitId: 'v1', url: 'https://a.com/p?x=1' })
  expect(visitAt(landings, 1, 300)).toEqual({ visitId: 'v3', url: 'https://a.com/q' })
  expect(visitAt(landings, 3, 300)).toBeUndefined()
})
