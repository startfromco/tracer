import { type DBSchema, openDB } from 'idb'
import { type CapturedRequest, isCapturedRequest } from '../domain/captured-request'
import { isRecording, type Recording } from '../domain/recording'
import type { SnapshotRef } from '../domain/recording-list'
import { isSnapshot, type Snapshot } from '../domain/snapshot'

// Layout decided in #7.
interface TracerDb extends DBSchema {
  'captured-requests': {
    key: string
    value: CapturedRequest
    indexes: { 'by-sentAt': number; 'by-recordingId': string }
  }
  recordings: { key: string; value: Recording }
  snapshots: { key: string; value: Snapshot; indexes: { 'by-recordingId': string } }
}

function openTracerDb() {
  return openDB<TracerDb>('tracer', 1, {
    upgrade(db) {
      const requests = db.createObjectStore('captured-requests', { keyPath: 'id' })
      requests.createIndex('by-sentAt', 'sentAt')
      requests.createIndex('by-recordingId', 'recordingId')
      db.createObjectStore('recordings', { keyPath: 'id' })
      db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex(
        'by-recordingId',
        'recordingId',
      )
    },
  })
}

/** Only the background calls this (ADR-0007). */
export async function putCapturedRequest(request: CapturedRequest): Promise<void> {
  const db = await openTracerDb()
  await db.put('captured-requests', request)
  db.close()
}

/** Only the background calls this (ADR-0007). Deletes every request outside a Recording and returns their ids. */
export async function deleteHistory(): Promise<string[]> {
  const db = await openTracerDb()
  const tx = db.transaction('captured-requests', 'readwrite')
  const ids: string[] = []
  for await (const cursor of tx.store) {
    if ((cursor.value as { recordingId?: unknown }).recordingId !== undefined) continue
    ids.push(cursor.key)
    await cursor.delete()
  }
  await tx.done
  db.close()
  return ids
}

/** A malformed record reads as missing, so the panel skips it instead of crashing. */
export async function getCapturedRequest(id: string): Promise<CapturedRequest | undefined> {
  const db = await openTracerDb()
  const request: unknown = await db.get('captured-requests', id)
  db.close()
  return isCapturedRequest(request) ? request : undefined
}

/** The history: every request outside a Recording, newest Sent Time first; malformed records are skipped. */
export async function listCapturedRequests(): Promise<CapturedRequest[]> {
  const db = await openTracerDb()
  const records: unknown[] = await db.getAllFromIndex('captured-requests', 'by-sentAt')
  db.close()
  return records
    .filter(isCapturedRequest)
    .filter((request) => request.recordingId === undefined)
    .reverse()
}

/** Only the background calls this (ADR-0007). Adds or replaces the Recording with its id. */
export async function putRecording(recording: Recording): Promise<void> {
  const db = await openTracerDb()
  await db.put('recordings', recording)
  db.close()
}

/** Only the background calls this (ADR-0007). Deletes the Recording, its Snapshots and its Captured Requests in one transaction. */
export async function deleteRecording(id: string): Promise<void> {
  const db = await openTracerDb()
  const tx = db.transaction(['recordings', 'snapshots', 'captured-requests'], 'readwrite')
  const keys = await Promise.all([
    tx.objectStore('snapshots').index('by-recordingId').getAllKeys(id),
    tx.objectStore('captured-requests').index('by-recordingId').getAllKeys(id),
  ])
  await Promise.all([
    tx.objectStore('recordings').delete(id),
    ...keys[0].map((key) => tx.objectStore('snapshots').delete(key)),
    ...keys[1].map((key) => tx.objectStore('captured-requests').delete(key)),
    tx.done,
  ])
  db.close()
}

/** A malformed record reads as missing. */
export async function getRecording(id: string): Promise<Recording | undefined> {
  const db = await openTracerDb()
  const recording: unknown = await db.get('recordings', id)
  db.close()
  return isRecording(recording) ? recording : undefined
}

/** Every Recording, newest start first; malformed records are skipped. */
export async function listRecordings(): Promise<Recording[]> {
  const db = await openTracerDb()
  const records: unknown[] = await db.getAll('recordings')
  db.close()
  return records.filter(isRecording).sort((a, b) => b.startedAt - a.startedAt)
}

/** Only the background calls this (ADR-0007). */
export async function putSnapshot(snapshot: Snapshot): Promise<void> {
  const db = await openTracerDb()
  await db.put('snapshots', snapshot)
  db.close()
}

/** A Recording's Snapshots, oldest first; malformed records are skipped. */
export async function listSnapshots(recordingId: string): Promise<Snapshot[]> {
  const db = await openTracerDb()
  const records: unknown[] = await db.getAllFromIndex('snapshots', 'by-recordingId', recordingId)
  db.close()
  return records.filter(isSnapshot).sort((a, b) => a.at - b.at)
}

/** Every request inside a Recording; malformed records are skipped. */
export async function listRecordedRequests(): Promise<CapturedRequest[]> {
  const db = await openTracerDb()
  const records: unknown[] = await db.getAllFromIndex('captured-requests', 'by-recordingId')
  db.close()
  return records.filter(isCapturedRequest)
}

/** Each Snapshot's Recording id and URL, all the Recordings list needs; records without a Recording id are skipped. */
export async function listSnapshotRefs(): Promise<SnapshotRef[]> {
  const db = await openTracerDb()
  const records = (await db.getAll('snapshots')) as unknown as Record<string, unknown>[]
  db.close()
  return records.flatMap(({ recordingId, url }) =>
    typeof recordingId === 'string'
      ? [typeof url === 'string' ? { recordingId, url } : { recordingId }]
      : [],
  )
}
