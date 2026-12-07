# Plan 007: Every IndexedDB connection is closed, even when the operation fails

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/storage/db.ts src/storage/db.test.ts`
> If either changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding; on a mismatch, treat it
> as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: bug
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer (a Chrome extension) stores its history in IndexedDB through the `idb`
library. Every function in `src/storage/db.ts` opens a connection, does its
work, and calls `db.close()` on the next line. When the work throws (a failed
`put`, an aborted transaction), the `close()` line is skipped and the
connection leaks. The background service worker and the panel are long-lived,
so leaked connections pile up, and an open connection blocks any future
schema upgrade (version 2) from starting.

## Current state

`src/storage/db.ts` (146 lines). The opener (`:17-30`):

```ts
function openTracerDb() {
  return openDB<TracerDb>('tracer', 1, {
    upgrade(db) {
      ...
    },
  })
}
```

Thirteen functions follow the same shape. Three representative ones:

```ts
/** Only the background calls this (ADR-0007). */
export async function putCapturedRequest(request: CapturedRequest): Promise<void> {
  const db = await openTracerDb()
  await db.put('captured-requests', request)
  db.close()
}
```

```ts
/** A malformed record reads as missing, so the panel skips it instead of crashing. */
export async function getCapturedRequest(id: string): Promise<CapturedRequest | undefined> {
  const db = await openTracerDb()
  const request: unknown = await db.get('captured-requests', id)
  db.close()
  return isCapturedRequest(request) ? request : undefined
}
```

```ts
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
```

The full list of functions to convert: `putCapturedRequest`, `deleteHistory`,
`getCapturedRequest`, `listCapturedRequests`, `putRecording`,
`deleteRecording`, `getRecording`, `listRecordings`, `putSnapshot`,
`listSnapshots`, `listRecordedRequests`, `listSnapshotRefs`. (Count them with
`grep -c "db.close()" src/storage/db.ts`; expect 12.)

Tests: `src/storage/db.test.ts` (runs in the `node` environment with
`fake-indexeddb/auto`). Its first lines:

```ts
// @vitest-environment node
// A service worker has no DOM; node also gives IndexedDB a Blob it can clone.
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, test } from 'vitest'
```

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write src/storage/db.ts`.
- Keep every existing doc comment (`/** … */`) above its function unchanged.
- The exported function names, parameters and return types must not change:
  the background and the panel both import them.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Storage tests | `pnpm exec vitest run src/storage/db.test.ts` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/storage/db.ts`
- `src/storage/db.test.ts`

**Out of scope**:
- Reusing one cached connection across calls. It would be faster, but every
  test file replaces `globalThis.indexedDB` with a fresh `IDBFactory` in
  `beforeEach`, and a cached connection would keep pointing at the old one.
  Do not attempt it in this plan.
- Any change to the schema, the store names, the indexes or the version.
- Callers in `src/background/**` and `src/sidepanel/**`.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, e.g. `fix(storage): close the database when an operation fails`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Write the failing test

In `src/storage/db.test.ts` add:

```ts
test('a failed write still closes its connection', async () => {
  // A record without the `id` key path makes the put throw.
  await expect(putCapturedRequest({} as CapturedRequest)).rejects.toThrow()
  // A leaked connection would block this version change for ever.
  const blocked = vi.fn()
  const db = await openDB('tracer', 2, { blocked })
  expect(blocked).not.toHaveBeenCalled()
  db.close()
})
```

Add `vi` to the `vitest` import. This test bumps the database to version 2, so
give it a fresh database: at the top of the test add
`globalThis.indexedDB = new IDBFactory()` and import `IDBFactory` from
`'fake-indexeddb'` (as `src/background/background.test.ts` does), and put the
test **last** in the file so no later test sees version 2.

**Verify**: `pnpm exec vitest run src/storage/db.test.ts` → the new test fails
(either `blocked` was called, or the test times out waiting on `openDB`).
Every other test passes.

### Step 2: Add one helper and route every function through it

Below `openTracerDb`, add:

```ts
/** Runs `use` on a fresh connection and closes it afterwards, even when `use` throws. */
async function withDb<T>(use: (db: IDBPDatabase<TracerDb>) => Promise<T>): Promise<T> {
  const db = await openTracerDb()
  try {
    return await use(db)
  } finally {
    db.close()
  }
}
```

Import the type: change the first line to
`import { type DBSchema, type IDBPDatabase, openDB } from 'idb'`.

Convert each of the twelve functions. The body moves into the callback, the
`const db = await openTracerDb()` and `db.close()` lines disappear, and code
that ran after `db.close()` stays after the `await withDb(...)`. Examples:

```ts
export async function putCapturedRequest(request: CapturedRequest): Promise<void> {
  await withDb((db) => db.put('captured-requests', request))
}

export async function getCapturedRequest(id: string): Promise<CapturedRequest | undefined> {
  const request: unknown = await withDb((db) => db.get('captured-requests', id))
  return isCapturedRequest(request) ? request : undefined
}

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
```

Change nothing else about what each function does.

**Verify**: `pnpm exec vitest run src/storage/db.test.ts` → all pass, including
the new test.

### Step 3: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

One new test (Step 1). The existing 186-line `db.test.ts` covers every
function's behaviour and must stay green unchanged.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -c "db.close()" src/storage/db.ts` → 1 (inside `withDb`)
- [ ] `grep -c "withDb(" src/storage/db.ts` → 13 (definition + 12 uses)
- [ ] `git diff ad8b144 -- src/storage/db.ts | grep "^-export"` shows no removed or renamed export (signature lines may change `async function` to `function` only)
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code, or the
  `db.close()` count is not 12.
- The new test passes before Step 2 (fake-indexeddb may not model blocked
  upgrades). In that case keep Step 2, replace the test with one that spies
  on the connection: `vi.spyOn(IDBDatabase.prototype, 'close')` and asserts it
  was called once after the rejected `putCapturedRequest`. If that also cannot
  be made to fail before Step 2, stop and report.
- Any existing test in `src/background` or `src/sidepanel` fails after Step 2.

## Maintenance notes

- A new `list*`/`get*`/`put*` function goes through `withDb`.
- Deferred: one cached connection per context with `blocking`/`terminated`
  handlers. It needs a test-only reset (tests swap `globalThis.indexedDB`),
  so measure the per-call open cost before taking that on.
