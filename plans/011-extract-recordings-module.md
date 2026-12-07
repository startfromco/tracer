# Plan 011: The Recording lifecycle lives in its own background module

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/background/background.ts`
> This plan REQUIRES Plan 001 to have landed (it adds `recordingQueue` /
> `queueRecording`). Run `grep -n "queueRecording" src/background/background.ts`;
> if there is no match, STOP: Plan 001 is missing. Plan 010 may also have
> landed (the dispatcher is then a `switch`); that is fine.

## Status

- **Priority**: P3
- **Effort**: L
- **Risk**: MED (a move-only refactor of the most delicate background code; an 1,800-line test file guards it)
- **Depends on**: plans/001-serialise-recording-commands.md (required). Run after plans/010-exhaustive-panel-commands.md if that is also being executed.
- **Category**: tech-debt (architecture)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

`src/background/background.ts` is the Chrome extension's service worker. Its
one function, `startBackground()`, is a 425-line closure holding thirteen
pieces of mutable state for a dozen unrelated jobs: opening the side panel,
tracking in-flight requests, observing `chrome.webRequest`, console buffers,
page-script registration, the port registry — and the whole Recording
lifecycle (resume after a restart, start, stop, auto-stop, delete, tagging
requests, the Focus Mode queue and its toolbar badge).

It is the most-changed non-UI file in the repository, and the Recording code
is the part where a real race was found (Plan 001). That code has no
interface of its own: it can only be reached through the whole worker.

This plan moves the Recording lifecycle, unchanged, into
`src/background/recordings.ts` behind a small interface. `startBackground`
keeps the wiring. Behaviour must not change at all; the existing test file is
the proof.

## Current state

All in `src/background/background.ts` (line numbers at commit `ad8b144`;
Plan 001 and Plan 010 shift them slightly — find code by name).

### What moves

Everything between the comment
`// Recordings this worker started or resumed, …` (`:206`) and the end of
`removeRecording` (`:330`), namely:

| Name | Kind | What it is |
|---|---|---|
| `recordings` | `const recordings: Recording[] = []` | Recordings this worker started or resumed |
| `snapshots` | `const snapshots = createSnapshots(a, b, c)` | the Snapshot taker; its third argument writes `snapshotsUnavailable` onto a Recording |
| `workerStartedAt` | `const` | `Date.now()` at start |
| `restored` | promise | resolves when Recordings left open by a previous worker are resumed or auto-stopped |
| `focusModeQueue`, `focusMode` | queue | engaging and releasing Focus Mode one at a time |
| `live` | function | `recordings.some(isActive)` |
| `showPendingRestore` | async function | sets the toolbar badge |
| `restoreUnlessLive` | function | releases Focus Mode when no Recording is live |
| `void restored.then(restoreUnlessLive)` | statement | runs once at start |
| `activeOnOtherTab` | function | |
| `tagged` | function | adds `recordingId` to a request sent during a Recording |
| `recordingQueue`, `queueRecording` | queue | added by Plan 001 |
| `startRecording`, `stopRecording`, `autoStop`, `removeRecording` | functions | |

The `snapshots` construction today (`:208-220`):

```ts
  const snapshots = createSnapshots(
    async (tabId, at) => visitAt(await landings, tabId, at),
    ({ id, recordingId }) => tellAll({ type: 'SNAPSHOT_SAVED', id, recordingId }),
    (id, snapshotsUnavailable) => {
      const at = recordings.findIndex((recording) => recording.id === id)
      if (at < 0) return
      recordings[at] = { ...recordings[at], snapshotsUnavailable }
      putRecording(recordings[at]).then(
        () => tellAll({ type: 'RECORDING_CHANGED', id }),
        (err) => console.error('saving why Snapshots stopped failed', err),
      )
    },
  )
```

The resume code that needs to know whether a tab still has a panel (`:234-236`):

```ts
          setTimeout(() => {
            if (!monitored.has(recording.tabId)) autoStop(recording.tabId)
          }, PANEL_RECONNECT_GRACE_MS)
```

### What stays in `background.ts` and how it uses the moved code

| Site | Uses |
|---|---|
| `inFlightChanged` (`:137-142`) | `tagged(request)` |
| `onBeforeRequest`, `onCompleted`, `onErrorOccurred` (`:157-188`) | `snapshots.requestStarted` / `snapshots.requestEnded` |
| `save` (`:190-205`) | `await restored`, `tagged(...)` |
| `chrome.tabs.onRemoved` listener (`:321`) | `autoStop(tabId)` |
| `runRecordingCommand` (`:331-349`) | `startRecording` / `stopRecording` through `queueRecording` |
| `onConnect` (`:395`) | `void restored.then(restoreUnlessLive)` |
| dispatcher, `DELETE_RECORDING` | `removeRecording(message.id)` |
| dispatcher, `FORGET_PENDING_RESTORE` | `void focusMode(() => forgetPendingRestore(message.ids))` |
| `onDisconnect` (`:448`) | `autoStop(tabId)` |
| `onMessage` route change (`:467`) | `snapshots.routeChanged(...)` |

`export const PANEL_RECONNECT_GRACE_MS = 15_000` (`:48`) is exported from
`background.ts` and imported by `background.test.ts`. It moves to the new
file; `background.ts` must re-export it so the test import keeps working:
`export { PANEL_RECONNECT_GRACE_MS } from './recordings'`.

### Conventions

- The neighbouring module `src/background/snapshots.ts` is the pattern to
  copy: `export function createSnapshots(dep1, dep2, dep3) { …closure state…; return { start(…) {…}, stop, … } }`
  — a factory that takes its dependencies as arguments and returns an object
  of functions, each with a one-line doc comment.
- `src/background` may import from `src/domain` and `src/storage`, never from
  `src/sidepanel`.
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>` (it also sorts and prunes imports).
- Keep every comment that moves with its code, word for word.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Background tests | `pnpm exec vitest run src/background/background.test.ts` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/background/recordings.ts` (create)
- `src/background/background.ts`

**Out of scope**:
- `src/background/background.test.ts` — must pass unmodified. Needing to edit
  it is a STOP condition.
- `src/background/snapshots.ts`, `src/background/focus-mode.ts` — called, not
  changed.
- Extracting anything else from `startBackground` (in-flight tracking, the
  port registry, page scripts). One module per plan.
- Any behaviour change, however small, including log messages.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits. One commit:
  `refactor(background): move the Recording lifecycle into its own module`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Record the baseline

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → all
pass. Note the number of tests; it must be the same at the end.

### Step 2: Create `src/background/recordings.ts`

```ts
/** A resumed Recording whose panel has not reconnected by then is stopped (SOURCE.md §11.1). */
export const PANEL_RECONNECT_GRACE_MS = 15_000

/**
 * The Recording lifecycle: resuming after a worker restart, Start, Stop, auto-stop, delete,
 * tagging requests, Snapshots, and Focus Mode with its Pending Restore badge.
 */
export function createRecordings(deps: {
  /** Sends a message to every open panel. */
  tellAll: (message: BackgroundMessage) => void
  /** Whether the tab has an open panel. */
  isMonitored: (tabId: number) => boolean
  /** The Page Visit a tab was on at a time; handed to Snapshots. */
  visitAt: Parameters<typeof createSnapshots>[0]
}) {
  // …everything listed under "What moves", pasted unchanged…

  return {
    /** Resolves once Recordings left open by a previous worker are resumed or stopped. */
    restored,
    snapshots,
    tagged,
    /** Runs a Start or Stop in the Recording queue; resolves with the Recording's id. */
    run: (
      command: RecordingCommand,
      tabId: number,
      tellFocusMode: (message: BackgroundMessage) => void,
    ) =>
      queueRecording(() =>
        command === 'START_RECORDING' ? startRecording(tabId, tellFocusMode) : stopRecording(tabId),
      ),
    autoStop,
    remove: removeRecording,
    restoreUnlessLive,
    /** Drops extensions from the Pending Restore, in Focus Mode's queue (ADR-0004). */
    forgetPendingRestore: (ids: string[]) => focusMode(() => forgetPendingRestore(ids)),
  }
}
```

Inside the pasted code make exactly these substitutions and no others:

- `tellAll(` → `deps.tellAll(`
- `monitored.has(recording.tabId)` → `deps.isMonitored(recording.tabId)`
- the first argument of `createSnapshots(...)`,
  `async (tabId, at) => visitAt(await landings, tabId, at)`, → `deps.visitAt`

Move the imports the pasted code needs (from `../domain/recording`,
`../domain/messages`, `../storage/db`, `../storage/focus-mode`,
`../storage/recording-settings`, `./focus-mode`, `./snapshots`,
`../domain/captured-request`).

**Verify**: `pnpm exec tsc --noEmit 2>&1 | grep "src/background/recordings.ts"`
→ no output (the new file has no type errors of its own; errors in
`background.ts` are expected until Step 3).

### Step 3: Use the module from `background.ts`

1. Delete from `startBackground` everything that moved, and the
   `PANEL_RECONNECT_GRACE_MS` constant. Add at the top level:
   `export { PANEL_RECONNECT_GRACE_MS } from './recordings'`.
2. Immediately after `replyIfOpen` is defined, create the module:

```ts
  const recordings = createRecordings({
    tellAll,
    isMonitored: (tabId) => monitored.has(tabId),
    visitAt: async (tabId, at) => visitAt(await landings, tabId, at),
  })
  const { snapshots, tagged } = recordings
```

   (`landings` and `tellAll` are both declared above that point.)
3. Update the sites in the "What stays" table:
   - `save`: `await restored` → `await recordings.restored`
   - `chrome.tabs.onRemoved`: `recordings.autoStop(tabId)`
   - `onDisconnect`: `recordings.autoStop(tabId)`
   - `onConnect`: `void recordings.restored.then(recordings.restoreUnlessLive)`
   - `DELETE_RECORDING`: `recordings.remove(message.id)`
   - `FORGET_PENDING_RESTORE`: `void recordings.forgetPendingRestore(message.ids)`
   - `runRecordingCommand` becomes:

```ts
  function runRecordingCommand(
    port: chrome.runtime.Port,
    tabId: number,
    command: RecordingCommand,
  ) {
    recordings
      .run(command, tabId, (message) => replyIfOpen(port, tabId, message))
      .then(
        (id) => tellAll({ type: 'RECORDING_CHANGED', id }),
        (err) => {
          console.error(`${command} failed`, err)
          replyIfOpen(port, tabId, { type: 'RECORDING_FAILED', command })
        },
      )
  }
```

4. Let Biome prune the imports `background.ts` no longer uses:
   `pnpm exec biome check --write src/background/background.ts src/background/recordings.ts`.

**Verify**: `pnpm typecheck` → exit 0.
`pnpm exec vitest run src/background/background.test.ts` → all pass, same test
count as Step 1, test file unmodified.

### Step 4: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

No new tests. `src/background/background.test.ts` drives the worker from the
outside through a fake Chrome, so it does not care where the code lives. It
must pass with zero edits; that is the acceptance test for a move-only
refactor.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `git diff --stat ad8b144..HEAD -- src/background/background.test.ts` shows no change made by this plan
- [ ] `grep -n "async function startRecording\|async function stopRecording\|focusModeQueue" src/background/background.ts` → no matches
- [ ] `grep -n "export function createRecordings" src/background/recordings.ts` → 1 match
- [ ] `grep -c "queueRecording" src/background/recordings.ts` → at least 3 (Plan 001's queue moved with the code)
- [ ] `wc -l src/background/background.ts` is at least 110 lines smaller than before this plan
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- `queueRecording` is not in `background.ts` (Plan 001 has not landed).
- After Step 3, any background test fails. Do not edit the test file and do
  not "fix" behaviour. Diff your `recordings.ts` against the code you removed;
  the cause is almost always a substitution beyond the three listed, or a
  statement that ran at start (`void restored.then(restoreUnlessLive)`) that
  was dropped. If you cannot find it in two attempts, restore both files with
  `git checkout` and report the failing test names.
- TypeScript reports a use-before-declaration you can only fix by reordering
  code in a way that changes when something runs.
- You find that code outside the "What moves" table reads or writes the
  `recordings` array directly. Report the line.

## Maintenance notes

- `createRecordings` still calls the global `chrome.*` and the storage
  functions directly, as the rest of the background does; tests install a
  global fake. It was not given injected Chrome interfaces on purpose — that
  would be a larger change than a move.
- Good next extractions, in order of value: the port registry (`monitored`,
  `tell`, `tellAll`, `replyIfOpen`), then capture (`correlator`, `inFlight`,
  the four `webRequest` listeners, `bodyText`).
- A reviewer should read the diff with `git diff --color-moved` and expect
  almost all of it to be moved lines.
