// @vitest-environment node
// A service worker has no DOM; node also gives IndexedDB a Blob it can clone.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import type { Recording } from '../domain/recording'
import type { Snapshot } from '../domain/snapshot'
import {
  deleteRecording,
  getCapturedRequest,
  getRecording,
  listCapturedRequests,
  listRecordedRequests,
  listRecordings,
  listSnapshotRefs,
  listSnapshots,
  putCapturedRequest,
  putRecording,
  putSnapshot,
} from './db'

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

const recording: Recording = {
  id: 'rec1',
  tabId: 7,
  url: 'https://a.com/',
  name: 'a.com – 30 Oct 2026, 14:05',
  startedAt: 1000,
}

test('a saved Recording reads back by id, and an update replaces it', async () => {
  await putRecording(recording)
  await putRecording({ ...recording, stoppedAt: 2000 })
  expect(await getRecording('rec1')).toEqual({ ...recording, stoppedAt: 2000 })
})

test('Recordings list newest start first, skipping malformed records', async () => {
  await putRecording(recording)
  await putRecording({ ...recording, id: 'rec2', startedAt: 3000 })
  const db = await openDB('tracer')
  await db.put('recordings', { id: 'broken', startedAt: 'soon' })
  db.close()
  expect((await listRecordings()).map(({ id }) => id)).toEqual(['rec2', 'rec1'])
  expect(await getRecording('broken')).toBeUndefined()
})

test('Snapshots read back by Recording, oldest first, with their PNG', async () => {
  const snapshot = (id: string, recordingId: string, at: number): Snapshot => ({
    id,
    recordingId,
    url: 'https://shop.example.com/',
    at,
    page: { visitId: 'v1', url: 'https://shop.example.com/' },
    width: 1280,
    height: 3417,
    png: new Blob([new Uint8Array([0x89, 0x50])], { type: 'image/png' }),
  })
  await putSnapshot(snapshot('s2', 'rec1', 2000))
  await putSnapshot(snapshot('s1', 'rec1', 1000))
  await putSnapshot(snapshot('s3', 'rec2', 1500))
  const saved = await listSnapshots('rec1')
  expect(saved.map(({ id }) => id)).toEqual(['s1', 's2'])
  expect(saved[0]).toMatchObject({ width: 1280, height: 3417, page: { visitId: 'v1' } })
  expect(new Uint8Array(await saved[0].png.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50]))
})

test("a Recording's Snapshots skip malformed records", async () => {
  const db = await openDB('tracer')
  await db.put('snapshots', { id: 'bad1', recordingId: 'rec7', at: 1000 })
  await db.put('snapshots', {
    id: 'bad2',
    recordingId: 'rec7',
    url: 'https://a.com/',
    at: 2000,
    width: 1,
    height: 1,
    png: 'not a blob',
  })
  await db.put('snapshots', {
    id: 'good',
    recordingId: 'rec7',
    url: 'https://a.com/',
    at: 3000,
    width: 1,
    height: 1,
    png: new Blob(),
  })
  db.close()
  expect((await listSnapshots('rec7')).map(({ id }) => id)).toEqual(['good'])
  await deleteRecording('rec7')
})

test('recorded requests list only those with a Recording, skipping malformed ones', async () => {
  await putCapturedRequest({ ...request, id: 'loose-r' })
  await putCapturedRequest({ ...request, id: 'in-rec', recordingId: 'rec9' })
  const db = await openDB('tracer')
  await db.put('captured-requests', { id: 'broken-r', recordingId: 'rec9' })
  db.close()
  const ids = (await listRecordedRequests()).map(({ id }) => id)
  expect(ids).toContain('in-rec')
  expect(ids).not.toContain('loose-r')
  expect(ids).not.toContain('broken-r')
})

test('Snapshots read back as their Recording id and URL, skipping records without a Recording id', async () => {
  const db = await openDB('tracer')
  await db.put('snapshots', { id: 's1', recordingId: 'rec9', url: 'https://a.com/x', png: 'blob' })
  await db.put('snapshots', { id: 's2', recordingId: 'rec9', url: 42 })
  await db.put('snapshots', { id: 's3' })
  db.close()
  expect(await listSnapshotRefs()).toEqual([
    { recordingId: 'rec9', url: 'https://a.com/x' },
    { recordingId: 'rec9' },
  ])
})

test('deleting a Recording removes it with all its Snapshots and Captured Requests, leaving the rest', async () => {
  await putRecording(recording)
  await putRecording({ ...recording, id: 'rec2' })
  await putCapturedRequest({ ...request, id: 'mine', recordingId: 'rec1' })
  await putCapturedRequest({ ...request, id: 'theirs', recordingId: 'rec2' })
  await putCapturedRequest({ ...request, id: 'loose' })
  const db = await openDB('tracer')
  await db.put('snapshots', { id: 'snap-mine', recordingId: 'rec1' })
  await db.put('snapshots', { id: 'snap-theirs', recordingId: 'rec2' })
  db.close()
  await deleteRecording('rec1')
  expect(await getRecording('rec1')).toBeUndefined()
  expect(await getRecording('rec2')).toBeDefined()
  expect(await getCapturedRequest('mine')).toBeUndefined()
  expect(await getCapturedRequest('theirs')).toBeDefined()
  expect(await getCapturedRequest('loose')).toBeDefined()
  expect(await listSnapshotRefs()).not.toContainEqual({ recordingId: 'rec1' })
  expect(await listSnapshotRefs()).toContainEqual({ recordingId: 'rec2' })
})

test('a failed write still closes its connection', async () => {
  globalThis.indexedDB = new IDBFactory()
  // A record without the `id` key path makes the put throw.
  await expect(putCapturedRequest({} as CapturedRequest)).rejects.toThrow()
  // A leaked connection would block this version change for ever.
  const blocked = vi.fn()
  const db = await openDB('tracer', 2, { blocked })
  expect(blocked).not.toHaveBeenCalled()
  db.close()
})
