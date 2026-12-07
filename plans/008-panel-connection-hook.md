# Plan 008: The panel's port, history loading and message handling live in one hook, with an exhaustive switch

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel/App.tsx src/domain/messages.ts`
> If either changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding. Small differences from
> Plans 002, 003, 004 or 006 are expected (they touch other parts of
> `App.tsx`); a difference inside the excerpts below is a STOP condition,
> except the one Plan 004 adds (see Step 2).

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (a move-only refactor of ordering-sensitive code; ten test files guard it)
- **Depends on**: none required. Run it after Plans 002–004 and 006 if those
  are also being executed, so they do not conflict with the move.
- **Category**: tech-debt (architecture)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

`src/sidepanel/App.tsx` is the side panel's root React component: 728 lines,
24 `useState` calls, and the most-changed file in the repository. The densest
part is one 85-line effect that loads four IndexedDB stores, connects a
`chrome.runtime.Port` to the background service worker, reconnects when the
worker restarts, pings it every 20 seconds, and handles twelve kinds of
message through an `if / else if` chain. That chain has no final check, so a
new message type added to the protocol compiles and is then silently ignored.

This plan moves that effect and the state it owns into a hook,
`usePanelConnection`, and turns the chain into a `switch` that fails to
compile when a message type is unhandled. Behaviour must not change at all.

## Current state

### The protocol — `src/domain/messages.ts`

```ts
export type PanelMessage =
  | { type: 'PING' }
  | { type: RecordingCommand }
  | { type: 'LIST_IN_FLIGHT' }
  | { type: 'DELETE_CAPTURED_REQUESTS' }
  | { type: 'DELETE_RECORDING'; id: string }
  | SaveManualPaste
  | { type: 'LIST_CONSOLE' }
  | { type: 'CLEAR_CONSOLE' }
  | { type: 'FORGET_PENDING_RESTORE'; ids: string[] }

export type RecordingCommand = 'START_RECORDING' | 'STOP_RECORDING'

export type BackgroundMessage =
  | { type: 'REQUEST_CAPTURED'; id: string }
  | { type: 'IN_FLIGHT_CHANGED'; requests: CapturedRequest[] }
  | { type: 'REQUESTS_DELETED'; ids: string[] }
  | { type: 'DELETE_FAILED'; recordingId?: string }
  | { type: 'MANUAL_PASTE_SAVED'; id: string }
  | { type: 'MANUAL_PASTE_FAILED' }
  | { type: 'RECORDING_CHANGED'; id: string }
  | { type: 'RECORDING_FAILED'; command: RecordingCommand }
  | { type: 'SNAPSHOT_SAVED'; id: string; recordingId: string }
  | ({ type: 'FOCUS_MODE_ENGAGED' } & FocusModeSummary)
  | { type: 'CONSOLE_ENTRY_ADDED'; entry: ConsoleEntry; truncated: boolean }
  | { type: 'CONSOLE_LISTED'; entries: ConsoleEntry[]; truncated: boolean }
```

### State that moves — `src/sidepanel/App.tsx`

Declared in `App` today (line numbers at commit `ad8b144`):

```tsx
  const [saved, setSaved] = useState<CapturedRequest[]>([])                    // :82
  const [inFlight, setInFlight] = useState<CapturedRequest[]>([])              // :83
  const port = useRef<chrome.runtime.Port>(undefined)                          // :101
  // Settles the save in progress when the background replies.
  const pasteReply = useRef<(message: BackgroundMessage) => void>(undefined)   // :105
  const [recordings, setRecordings] = useState<Recording[]>([])                // :106
  // Every request saved into a Recording.
  const [recorded, setRecorded] = useState<CapturedRequest[]>([])              // :109
  // Re-read on SNAPSHOT_SAVED; IndexedDB hands back Blob handles without reading the PNGs.
  const [snapshots, setSnapshots] = useState<SnapshotRef[]>([])                // :111
  const [failedCommand, setFailedCommand] = useState<RecordingCommand>()       // :112
  const [consoleBuffer, setConsoleBuffer] = useState<ConsoleBuffer>(EMPTY_CONSOLE) // :113
```

and the module-level helper at `:77-79`:

```tsx
/** `saved` with `request` put in Sent Time order, replacing any earlier copy. */
const withSaved = (saved: CapturedRequest[], request: CapturedRequest) =>
  [...saved.filter((row) => row.id !== request.id), request].sort((a, b) => b.sentAt - a.sentAt)
```

### The effect that moves — `App.tsx:250-335` (complete)

```tsx
  useEffect(() => {
    const handle = async (message: BackgroundMessage) => {
      if (message.type === 'IN_FLIGHT_CHANGED') setInFlight(message.requests)
      else if (message.type === 'DELETE_FAILED')
        toast.error(
          message.recordingId ? "Couldn't delete the recording" : "Couldn't clear the history",
        )
      else if (message.type === 'REQUESTS_DELETED') {
        const gone = new Set(message.ids)
        setSaved((current) => current.filter((request) => !gone.has(request.id)))
        // Clear history clears every request pin (#38), not just the deleted ones.
        setPinnedIds([])
      } else if (message.type === 'MANUAL_PASTE_SAVED' || message.type === 'MANUAL_PASTE_FAILED')
        pasteReply.current?.(message)
      else if (message.type === 'REQUEST_CAPTURED') {
        const request = await getCapturedRequest(message.id)
        if (!request) return
        if (request.recordingId === undefined) setSaved((current) => withSaved(current, request))
        else setRecorded((current) => withSaved(current, request))
      } else if (message.type === 'RECORDING_CHANGED') {
        const recording = await getRecording(message.id)
        // A Recording that is gone was deleted, with everything in it.
        const kept = <T extends { recordingId?: string }>(items: T[]) =>
          items.filter(({ recordingId }) => recordingId !== message.id)
        if (!recording) {
          setRecorded(kept)
          setSnapshots(kept)
        }
        setRecordings((current) =>
          [
            ...current.filter(({ id }) => id !== message.id),
            ...(recording ? [recording] : []),
          ].sort((a, b) => b.startedAt - a.startedAt),
        )
      } else if (message.type === 'RECORDING_FAILED') setFailedCommand(message.command)
      else if (message.type === 'SNAPSHOT_SAVED') setSnapshots(await listSnapshotRefs())
      else if (message.type === 'FOCUS_MODE_ENGAGED') {
        const text = focusModeMessage(message)
        if (message.failed.length > 0) toast.warning(text)
        else toast(text)
      } else if (message.type === 'CONSOLE_LISTED') setConsoleBuffer(message)
      else if (message.type === 'CONSOLE_ENTRY_ADDED') {
        const { entry, truncated } = message
        setConsoleBuffer((buffer) => mergeConsoleEntry(buffer, entry, truncated))
      }
    }
    // In arrival order, after the history loads, so a saved record replaces its in-flight copy before that copy is dropped.
    let queue = Promise.all([
      listCapturedRequests().then((history) =>
        setSaved((current) => current.reduce(withSaved, history)),
      ),
      listRecordings().then(setRecordings),
      listRecordedRequests().then((stored) =>
        setRecorded((current) => current.reduce(withSaved, stored)),
      ),
      listSnapshotRefs().then(setSnapshots),
    ]).catch((err) => console.error('reading the history failed', err))
    const onMessage = (message: BackgroundMessage) => {
      queue = queue
        .then(() => handle(message))
        .catch((err) => console.error('panel message failed', err))
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      // The old port took any unanswered paste with it.
      pasteReply.current?.({ type: 'MANUAL_PASTE_FAILED' })
      const next = chrome.runtime.connect({ name: monitorPortName(tabId) })
      port.current = next
      next.onMessage.addListener(onMessage)
      next.onDisconnect.addListener(connect)
      const list: PanelMessage = { type: 'LIST_IN_FLIGHT' }
      next.postMessage(list)
      // The rail's error dot needs the Console before it is opened.
      const listConsole: PanelMessage = { type: 'LIST_CONSOLE' }
      next.postMessage(listConsole)
    }
    connect()
    // An open port alone no longer keeps the service worker alive; messages do.
    const ping: PanelMessage = { type: 'PING' }
    const timer = setInterval(() => port.current?.postMessage(ping), PING_INTERVAL_MS)
    return () => {
      clearInterval(timer)
      port.current?.onDisconnect.removeListener(connect)
      port.current?.disconnect()
    }
  }, [tabId])
```

### Code in `App` that uses the port directly

Seven sites build a `PanelMessage` and call `port.current?.postMessage(...)`:

- `sendCommand` (`:156-161`):
  ```tsx
  const sendCommand = (command: RecordingCommand) => {
    setFailedCommand(undefined)
    if (command === 'START_RECORDING') setStarting(true)
    const message: PanelMessage = { type: command }
    port.current?.postMessage(message)
  }
  ```
- `toggleConsole` (`:347-353`) sends `{ type: 'LIST_CONSOLE' }`.
- `savePaste` (`:356-369`):
  ```tsx
  const savePaste = (text: string) =>
    new Promise<void>((resolve, reject) => {
      pasteReply.current = (message) => {
        pasteReply.current = undefined
        if (message.type !== 'MANUAL_PASTE_SAVED') return reject()
        setSelectedId(message.id)
        setFollow(true)
        setPasting(false)
        if (!wide) setSidebarOpen(false)
        resolve()
      }
      const save: PanelMessage = { type: 'SAVE_MANUAL_PASTE', text }
      port.current?.postMessage(save)
    })
  ```
- `onClear` in `<SidebarHeader>` (`:465-468`) sends `{ type: 'DELETE_CAPTURED_REQUESTS' }`.
- `onDelete` in `<RecordingTimeline>` (`:553-556`) sends `{ type: 'DELETE_RECORDING', id: timeline.id }`.
- `onForget` in `<PendingRestoreBanner>` (`:594-597`) sends `{ type: 'FORGET_PENDING_RESTORE', ids }`.
- `onClear` in `<ConsolePage>` (`:605-608`) sends `{ type: 'CLEAR_CONSOLE' }`.
- `onDismiss={() => setFailedCommand(undefined)}` on `<RecordingsPanel>` (`:540`).

`setPinnedIds` is declared at `App.tsx:163`:
`const [pinnedIds, setPinnedIds] = useState(readPinnedIds)`.

### Conventions

- Hooks in this folder are named `useX` and live in their own file when
  shared (`usePermission.ts`, `theme.ts`). Doc comment on the export, one
  line.
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>` (it also sorts imports).
- `src/sidepanel` may import from `src/domain` and `src/storage`, never from
  `src/background` (a lint rule enforces it).
- Keep every existing comment that moves with its code.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/usePanelConnection.ts` (create)
- `src/sidepanel/App.tsx`

**Out of scope**:
- Every test file. This is a behaviour-preserving move; if a test needs
  changing, that is a STOP condition.
- `src/domain/messages.ts` and all of `src/background/**`.
- Any other clean-up of `App.tsx` (selection, sidebar layout, history
  derivation). Tempting, but not this plan.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits. Two commits: Step 1+2 as
  `refactor(sidepanel): move the port and message handling into usePanelConnection`,
  Step 3 as `refactor(sidepanel): handle background messages in an exhaustive switch`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Create the hook by moving code, unchanged

Create `src/sidepanel/usePanelConnection.ts` exporting:

```ts
/** The panel's link to the background: the stored history, live updates over the port, and commands back. */
export function usePanelConnection(tabId: number, onHistoryCleared: () => void) {
  ...
  return {
    saved,
    inFlight,
    recordings,
    recorded,
    snapshots,
    consoleBuffer,
    failedCommand,
    dismissFailure: () => setFailedCommand(undefined),
    send,
    savePaste,
  }
}
```

Move into it, verbatim:

- the `withSaved` helper (module level in the new file);
- the seven `useState` lines and two `useRef` lines listed under "State that
  moves";
- the whole effect quoted above.

Then make exactly these adjustments inside the hook:

1. In the `REQUESTS_DELETED` branch, replace `setPinnedIds([])` with
   `onHistoryCleared()`.
2. Change the effect's dependency list from `[tabId]` to
   `[tabId, onHistoryCleared]`.
3. Add `send`:
   ```ts
   const send = (message: PanelMessage) => port.current?.postMessage(message)
   ```
4. Add `savePaste`, which resolves with the saved request's id and knows
   nothing about selection:
   ```ts
   /** Saves a Manual Paste; resolves with its id, rejects if the background could not save it. */
   const savePaste = (text: string) =>
     new Promise<string>((resolve, reject) => {
       pasteReply.current = (message) => {
         pasteReply.current = undefined
         if (message.type === 'MANUAL_PASTE_SAVED') resolve(message.id)
         else reject()
       }
       send({ type: 'SAVE_MANUAL_PASTE', text })
     })
   ```

Move the imports the hook needs (`toast` from `sonner`; the `storage/db`
readers; `monitorPortName`, `PING_INTERVAL_MS`, the message types;
`focusModeMessage`; `EMPTY_CONSOLE`, `mergeConsoleEntry`, `ConsoleBuffer`;
`Recording`; `SnapshotRef`; `CapturedRequest`).

**Verify**: `pnpm typecheck` → errors only in `App.tsx` (it still declares the
moved names). That is expected at this point.

### Step 2: Use the hook from `App`

In `App.tsx`:

1. Delete the moved state, refs, `withSaved`, and the effect.
2. Near the top of `App`, after `pinnedIds` is declared (the hook needs
   `setPinnedIds`, so move the `pinnedIds` `useState` line up if necessary):
   ```tsx
   const clearPins = useCallback(() => setPinnedIds([]), [])
   const {
     saved, inFlight, recordings, recorded, snapshots, consoleBuffer,
     failedCommand, dismissFailure, send, savePaste: sendPaste,
   } = usePanelConnection(tabId, clearPins)
   ```
   Import `useCallback` from `react`.
3. Replace each `port.current?.postMessage(...)` site with `send({...})`, and
   delete the now-unneeded local `const x: PanelMessage = …` variables:
   - `sendCommand`: `dismissFailure()`, then the `setStarting` line, then
     `send({ type: command })`.
   - `toggleConsole`: `send({ type: 'LIST_CONSOLE' })`.
   - `<SidebarHeader onClear>`: `send({ type: 'DELETE_CAPTURED_REQUESTS' })`.
   - `<RecordingTimeline onDelete>`: `send({ type: 'DELETE_RECORDING', id: timeline.id })`.
   - `<PendingRestoreBanner onForget>`: `send({ type: 'FORGET_PENDING_RESTORE', ids })`.
   - `<ConsolePage onClear>`: `send({ type: 'CLEAR_CONSOLE' })`.
   - `<RecordingsPanel onDismiss>`: `onDismiss={dismissFailure}`.
4. Replace `savePaste` with:
   ```tsx
   const savePaste = async (text: string) => {
     const id = await sendPaste(text)
     setSelectedId(id)
     setFollow(true)
     setPasting(false)
     if (!wide) setSidebarOpen(false)
   }
   ```
5. Remove imports `App.tsx` no longer uses (Biome reports them).

If Plan 004 already added a `fault` state set inside the moved effect, move
that state into the hook too and add `fault` to the hook's return value.

**Verify**: `pnpm typecheck` → exit 0. Then
`pnpm exec vitest run src/sidepanel` → all pass with **no test file modified**.

### Step 3: Make the handler an exhaustive switch

In `usePanelConnection.ts`, rewrite `handle` as `switch (message.type)` with
one `case` per message type, each body exactly what its `if` branch did
(`MANUAL_PASTE_SAVED` and `MANUAL_PASTE_FAILED` share a body). End with:

```ts
        default:
          // A new BackgroundMessage type fails to compile here until it is handled.
          message satisfies never
```

Use braces around any `case` body that declares a `const`.

**Verify**: `pnpm typecheck` → exit 0. Then prove the check works: temporarily
delete the `case 'CONSOLE_LISTED':` block, run `pnpm typecheck` → it must
report an error at the `satisfies never` line. Restore the case, and
`pnpm typecheck` → exit 0.

### Step 4: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

No new tests. The ten existing `src/sidepanel/App*.test.tsx` files drive the
whole panel through a fake port and a fake IndexedDB; they are the safety net
and must pass unmodified. The compile-time check is verified by hand in
Step 3.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -c "port.current" src/sidepanel/App.tsx` → 0
- [ ] `grep -n "satisfies never" src/sidepanel/usePanelConnection.ts` → 1 match
- [ ] `grep -c "chrome.runtime.connect" src/sidepanel/App.tsx` → 0
- [ ] `git diff --stat ad8b144..HEAD -- 'src/sidepanel/*.test.tsx'` shows no change made by this plan
- [ ] `wc -l src/sidepanel/App.tsx` is at least 80 lines smaller than before this plan
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- The effect in `App.tsx` differs from the excerpt in more than the Plan 004
  addition described in Step 2.
- After Step 2, any panel test fails. Do not edit tests to make them pass.
  Report the failing test names and output. The usual cause is a changed
  order of state updates; compare your hook line by line with the excerpt.
- Biome reports a hook-dependency problem you cannot resolve without changing
  behaviour.

## Maintenance notes

- A new `BackgroundMessage` type now fails `pnpm typecheck` until
  `usePanelConnection` handles it. That is the point.
- The queue in the effect (history loads first, then messages one at a time)
  is what keeps saved rows and in-flight rows consistent. Do not parallelise
  it.
- `savePaste` holds a single pending reply. Two saves at once would orphan the
  first (this was already true before the move). If the Paste dialog can ever
  send a second save before the first reply, make the reply slot a queue.
- Next extractions, if wanted: selection and stepping (`current`, `select`,
  `onPrevious`, `onNext`) into a `useStepping` hook, and the history
  derivation (`all`, `filtered`, `days`) into a pure function in `src/domain`.
