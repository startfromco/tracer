# Plan 001: Recording Start, Stop and auto-stop run one at a time

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/background/background.ts src/background/background.test.ts`
> If either file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: bug
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome extension. Its background service worker starts and stops
Recordings when a side panel sends `START_RECORDING` / `STOP_RECORDING`.
`startRecording` checks "is this tab already recording?" and only adds the new
Recording to its in-memory list three `await`s later. Three things go wrong in
that gap:

1. Two Starts for one tab (a double-click, or two panels) both pass the check,
   and the tab gets two active Recordings.
2. A Stop sent while a Start is pending fails with "not recording", and the
   Recording then starts anyway.
3. If the panel closes while a Start is pending, the auto-stop finds nothing to
   stop. The Recording is then created with no panel, and stays active until
   the tab closes. While it is active, Focus Mode keeps the user's other
   extensions turned off.

The fix is one promise queue: every Start, Stop and auto-stop runs after the
previous one finished.

## Current state

All code is in `src/background/background.ts`, inside the one big function
`startBackground()`. Test file: `src/background/background.test.ts`.

The check and the late push (`background.ts:271-301`):

```ts
  async function startRecording(
    tabId: number,
    tellFocusMode: (message: BackgroundMessage) => void,
  ) {
    if (recordings.some(activeOnTab(tabId))) throw new Error('this tab is already recording')
    const { url } = await chrome.tabs.get(tabId)
    const blocked = recordBlockedReason(url)
    if (blocked || !url) throw new Error(blocked)
    // Read once at Start (SOURCE §11.3); a resumed Recording keeps what it was started with.
    const { snapshots: snapshotsOn } = await readRecordingSettings().catch((err) => {
      ...
    })
    ...
    await putRecording(recording)
    recordings.push(recording)
    snapshots.start(recording)
    ...
    return recording.id
  }
```

Stop and auto-stop (`background.ts:302-320`):

```ts
  async function stopRecording(tabId: number, stoppedAt = Date.now()) {
    const at = recordings.findIndex(activeOnTab(tabId))
    if (at < 0) throw new Error('this tab is not recording')
    // Marked before the write, so a second stop of the same tab (panel and tab closing together) finds nothing.
    const stopped = { ...recordings[at], stoppedAt }
    recordings[at] = stopped
    snapshots.stop(tabId)
    if (!live()) void restoreUnlessLive()
    await putRecording(stopped)
    return stopped.id
  }
  /** Stops the tab's active Recording, if any, without an asking panel. */
  function autoStop(tabId: number, stoppedAt = Date.now()) {
    if (!recordings.some(activeOnTab(tabId))) return
    stopRecording(tabId, stoppedAt).then(
      (id) => tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => console.error('auto-stopping a Recording failed', err),
    )
  }
```

The command runner (`background.ts:331-349`). `restored` is a promise that
resolves once Recordings left open by a previous worker have been resumed:

```ts
  function runRecordingCommand(
    port: chrome.runtime.Port,
    tabId: number,
    command: RecordingCommand,
  ) {
    const run =
      command === 'START_RECORDING'
        ? (tabId: number) => startRecording(tabId, (message) => replyIfOpen(port, tabId, message))
        : stopRecording
    restored
      .then(() => run(tabId))
      .then(
        (id) => tellAll({ type: 'RECORDING_CHANGED', id }),
        (err) => {
          console.error(`${command} failed`, err)
          replyIfOpen(port, tabId, { type: 'RECORDING_FAILED', command })
        },
      )
  }
```

`autoStop` is called from four places: inside the `restored` chain itself
(`:232` and `:235`), from `chrome.tabs.onRemoved` (`:321`), and when a tab's
last panel disconnects (`:448`).

Repo conventions that apply:

- Plain TypeScript, no classes, no new dependencies. Two-space indent, single
  quotes, no semicolons (Biome formats; run `pnpm exec biome check --write <file>`).
- Comments say *why* in one line, as the excerpts above do.
- Domain words are capitalised in comments and messages: "Recording",
  "Focus Mode", "Snapshot".
- Tests never wait real time. They wait on the outcome:
  `await vi.waitFor(() => expect(...))`.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| This file's tests | `pnpm exec vitest run src/background/background.test.ts` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 (lint, typecheck, all tests, build) |

## Scope

**In scope** (the only files you should modify):
- `src/background/background.ts`
- `src/background/background.test.ts`

**Out of scope** (do NOT touch):
- `src/background/focus-mode.ts`, `src/background/snapshots.ts` — the Focus
  Mode queue (`focusModeQueue`) is a separate queue and stays as it is.
- `src/sidepanel/**` — the panel needs no change.
- Do not move code out of `startBackground` in this plan (Plan 011 does that).

## Git workflow

- Commit on the branch you were started on. This repo commits straight to
  `main` until its MVP; do not create a branch or a PR unless your operator
  told you to.
- A commit-msg hook enforces Conventional Commits. Example from this repo:
  `fix(ui): one 12px text size and one 16px icon size across the panel`.
  Use: `fix(background): run Recording commands one at a time`.
- A post-commit hook bumps the version in `package.json` and amends your
  commit. That is expected; do not undo it.
- Do NOT push.

## Steps

### Step 1: Write the three failing tests

In `src/background/background.test.ts`, inside `describe('Recordings', …)`,
right after the test named
`'a tab has at most one active Recording; other tabs can overlap'`, add three
tests. Use the helpers already defined in that `describe` (`START`, `STOP`,
`changes`, `failures`) and `fake.connect(monitorPortName(5))`.
`panel.postMessage(x)` sends a panel message; `panel.disconnect()` closes the
panel.

1. `'two Starts sent together make one Recording'`: connect a panel, call
   `panel.postMessage(START)` twice in a row with no `await` between them, then
   `await vi.waitFor(() => expect(changes(panel).length + failures(panel).length).toBe(2))`.
   Assert `failures(panel)` equals
   `[{ type: 'RECORDING_FAILED', command: 'START_RECORDING' }]` and
   `(await listRecordings())` has length 1.
2. `'a Stop sent during a Start stops that Recording'`: `panel.postMessage(START)`
   then immediately `panel.postMessage(STOP)`. Wait until `changes(panel)` has
   length 2. Assert `failures(panel)` is `[]` and that the one Recording in
   `await listRecordings()` has a defined `stoppedAt`.
3. `'a panel that closes during a Start leaves no active Recording'`:
   `panel.postMessage(START)` then immediately `panel.disconnect()`. Then
   `await vi.waitFor(async () => { const all = await listRecordings(); expect(all).toHaveLength(1); expect(all[0].stoppedAt).toBeDefined() })`.

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → exactly
these three new tests fail; every other test passes.

### Step 2: Add the queue and route all three paths through it

In `background.ts`, just above `async function startRecording`, add:

```ts
  // Start, Stop and auto-stop run one at a time, so each sees the last one's result.
  let recordingQueue: Promise<unknown> = restored
  const queueRecording = <T>(change: () => Promise<T>): Promise<T> => {
    const next = recordingQueue.then(change)
    recordingQueue = next.catch(() => {})
    return next
  }
```

(`restored` is declared above this point, at about line 223. If TypeScript
complains about use-before-declaration, move your block below `restored`.)

Change `runRecordingCommand` so it uses the queue instead of `restored.then`:

```ts
    queueRecording(() => run(tabId)).then(
      (id) => tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => { ...unchanged... },
    )
```

Change `autoStop` so its check and its stop both run inside the queue. Keep the
`stoppedAt = Date.now()` default parameter, so the stop time is the moment
`autoStop` was called, not the moment its turn came:

```ts
  function autoStop(tabId: number, stoppedAt = Date.now()) {
    queueRecording(async () =>
      recordings.some(activeOnTab(tabId)) ? stopRecording(tabId, stoppedAt) : undefined,
    ).then(
      (id) => id && tellAll({ type: 'RECORDING_CHANGED', id }),
      (err) => console.error('auto-stopping a Recording failed', err),
    )
  }
```

Do not change `startRecording` or `stopRecording` themselves.

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → all
tests pass, including the three new ones.

### Step 3: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

The three tests in Step 1. Pattern to copy: the existing test
`'a tab has at most one active Recording; other tabs can overlap'` in the same
`describe`.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "queueRecording" src/background/background.ts` shows the definition and exactly two call sites (`runRecordingCommand`, `autoStop`)
- [ ] `grep -n "\.then(() => run(tabId))" src/background/background.ts` → no matches
- [ ] The three new test names appear in `src/background/background.test.ts` and pass
- [ ] `git status` shows only the two in-scope files (plus `package.json` version bump from the hook and `plans/README.md`)
- [ ] `plans/README.md` status row updated

## STOP conditions

- The excerpts in "Current state" do not match the live code.
- After Step 2, an existing test (not one of your three) fails and the cause
  is not an obvious ordering assumption you can see in that test. Report the
  test name and its failure output.
- Making the tests pass seems to need a change to `stopRecording`,
  `startRecording`, `focus-mode.ts` or `snapshots.ts`.

## Maintenance notes

- Anything new that starts or stops a Recording must go through
  `queueRecording`, or the race returns.
- `removeRecording` (delete) is not queued; it only refuses active Recordings
  and awaits `restored`. If delete ever needs to interleave safely with
  Start/Stop, queue it too.
- Plan 011 moves this code into its own module; it must keep the queue.
