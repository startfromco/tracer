import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, test } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { getCapturedRequest, listCapturedRequests, putCapturedRequest } from './db'

const request: CapturedRequest = {
  id: 'r1',
  tabId: 7,
  method: 'GET',
  url: 'https://a.com/g/collect?v=2&en=page_view',
  query: 'v=2&en=page_view',
  sentAt: 1000,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
}

test('a saved Captured Request reads back by id', async () => {
  await putCapturedRequest(request)
  expect(await getCapturedRequest('r1')).toEqual(request)
})

test('database tracer v1 has the stores and indexes decided in #7', async () => {
  await putCapturedRequest(request)
  const db = await openDB('tracer')
  expect(db.version).toBe(1)
  expect([...db.objectStoreNames].sort()).toEqual(['captured-requests', 'recordings', 'snapshots'])
  const tx = db.transaction(['captured-requests', 'snapshots'])
  expect([...tx.objectStore('captured-requests').indexNames].sort()).toEqual([
    'by-recordingId',
    'by-sentAt',
  ])
  expect([...tx.objectStore('snapshots').indexNames]).toEqual(['by-recordingId'])
  db.close()
})

test('a malformed record read back from IndexedDB is skipped, not handed to the panel', async () => {
  await putCapturedRequest(request)
  const db = await openDB('tracer')
  await db.put('captured-requests', { id: 'bad', tabId: 'seven', url: 42 })
  db.close()
  expect(await getCapturedRequest('bad')).toBeUndefined()
})

test('the history lists every request without a Recording, newest Sent Time first, skipping malformed ones', async () => {
  await putCapturedRequest({ ...request, id: 'old', tabId: 8, sentAt: 500 })
  await putCapturedRequest({ ...request, id: 'new', sentAt: 3000 })
  await putCapturedRequest({ ...request, id: 'recorded', sentAt: 4000, recordingId: 'rec' })
  const db = await openDB('tracer')
  await db.put('captured-requests', { id: 'broken', sentAt: 5000 })
  db.close()
  const ids = (await listCapturedRequests()).map((saved) => saved.id)
  expect(ids.filter((id) => id === 'new' || id === 'old')).toEqual(['new', 'old'])
  expect(ids).not.toContain('recorded')
  expect(ids).not.toContain('broken')
})
