import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import { type CapturedRequest, isCapturedRequest } from '../domain/captured-request'
import { isRecording, type Recording } from '../domain/recording'
import { isSnapshot, type Snapshot, type SnapshotRef } from '../domain/snapshot'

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

/** Runs `use` on a fresh connection and closes it afterwards, even when `use` throws. */
async function withDb<T>(use: (db: IDBPDatabase<TracerDb>) => Promise<T>): Promise<T> {
  const db = await openTracerDb()
  try {
    return await use(db)
  } finally {
    db.close()
  }
}

/** Only the background calls this (ADR-0007). */
export async function putCapturedRequest(request: CapturedRequest): Promise<void> {
  await withDb((db) => db.put('captured-requests', request))
}

/** Only the background calls this (ADR-0007). Deletes every request outside a Recording and returns their ids. */
export function deleteHistory(): Promise<string[]> {
  return withDb(async (db) => {
    const tx = db.transaction('captured-requests', 'readwrite')
    const ids: string[] = []
    for await (const cursor of tx.store) {
      if ((cursor.value as { recordingId?: unknown }).recordingId !== undefined) continue
      ids.push(cursor.key)
      await cursor.delete()
    }
    await tx.done
    return ids
  })
}

/** A malformed record reads as missing, so the panel skips it instead of crashing. */
export async function getCapturedRequest(id: string): Promise<CapturedRequest | undefined> {
  const request: unknown = await withDb((db) => db.get('captured-requests', id))
  return isCapturedRequest(request) ? request : undefined
}

/** The history: every request outside a Recording, newest Sent Time first; malformed records are skipped. */
export async function listCapturedRequests(): Promise<CapturedRequest[]> {
  const records: unknown[] = await withDb((db) =>
    db.getAllFromIndex('captured-requests', 'by-sentAt'),
  )
  return records
    .filter(isCapturedRequest)
    .filter((request) => request.recordingId === undefined)
    .reverse()
}

/** Only the background calls this (ADR-0007). Adds or replaces the Recording with its id. */
export async function putRecording(recording: Recording): Promise<void> {
  await withDb((db) => db.put('recordings', recording))
}

/** Only the background calls this (ADR-0007). Deletes the Recording, its Snapshots and its Captured Requests in one transaction. */
export async function deleteRecording(id: string): Promise<void> {
  await withDb(async (db) => {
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
  })
}

/** A malformed record reads as missing. */
export async function getRecording(id: string): Promise<Recording | undefined> {
  const recording: unknown = await withDb((db) => db.get('recordings', id))
  return isRecording(recording) ? recording : undefined
}

/** Every Recording, newest start first; malformed records are skipped. */
export async function listRecordings(): Promise<Recording[]> {
  const records: unknown[] = await withDb((db) => db.getAll('recordings'))
  return records.filter(isRecording).sort((a, b) => b.startedAt - a.startedAt)
}

/** Only the background calls this (ADR-0007). */
export async function putSnapshot(snapshot: Snapshot): Promise<void> {
  await withDb((db) => db.put('snapshots', snapshot))
}

/** A Recording's Snapshots, oldest first; malformed records are skipped. */
export async function listSnapshots(recordingId: string): Promise<Snapshot[]> {
  const records: unknown[] = await withDb((db) =>
    db.getAllFromIndex('snapshots', 'by-recordingId', recordingId),
  )
  return records.filter(isSnapshot).sort((a, b) => a.at - b.at)
}

/** Every request inside a Recording; malformed records are skipped. */
export async function listRecordedRequests(): Promise<CapturedRequest[]> {
  const records: unknown[] = await withDb((db) =>
    db.getAllFromIndex('captured-requests', 'by-recordingId'),
  )
  return records.filter(isCapturedRequest)
}

/** Each Snapshot's Recording id and URL, all the Recordings list needs; records without a Recording id are skipped. */
export async function listSnapshotRefs(): Promise<SnapshotRef[]> {
  const records: Partial<Record<keyof Snapshot, unknown>>[] = await withDb((db) =>
    db.getAll('snapshots'),
  )
  return records.flatMap(({ recordingId, url }) =>
    typeof recordingId === 'string'
      ? [typeof url === 'string' ? { recordingId, url } : { recordingId }]
      : [],
  )
}
