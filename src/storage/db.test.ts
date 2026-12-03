import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, test } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { getCapturedRequest, putCapturedRequest } from './db'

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
