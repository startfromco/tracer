# Plan 010: The background handles panel commands in an exhaustive switch, and never replies on a closed port

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/background/background.ts`
> Plan 001 changes `runRecordingCommand` and `autoStop` in this file; that is
> expected. If the two excerpts below differ from the live code, treat it as a
> STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none (independent of Plan 001; either order works)
- **Category**: bug / tech-debt
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome extension. Its side panel sends commands to the background
service worker over a `chrome.runtime.Port`. Two problems in the background's
handling:

1. Commands are dispatched by an `if / else if` chain with no final check. The
   command type `PanelMessage` is a TypeScript union, but adding a new member
   and forgetting the background branch compiles and then does nothing.
2. After saving a Manual Paste, the background replies with
   `port.postMessage` directly. If the panel closed while the save was in
   progress, Chrome throws on a disconnected port and the worker logs an
   unhandled rejection. Every other reply in the file goes through a helper
   that checks the port is still open.

## Current state

`src/background/background.ts`, inside `startBackground()`.

The helper every other reply uses (`:133-136`):

```ts
  /** Answers the asking panel, unless it closed meanwhile. */
  const replyIfOpen = (port: chrome.runtime.Port, tabId: number, message: BackgroundMessage) => {
    if (monitored.get(tabId)?.has(port)) port.postMessage(message)
  }
```

The Manual Paste save (`:350-361`):

```ts
  async function saveManualPaste(port: chrome.runtime.Port, tabId: number, text: string) {
    const request = manualPaste(text, { id: crypto.randomUUID(), tabId, sentAt: Date.now() })
    const reply = (message: BackgroundMessage) => port.postMessage(message)
    try {
      await putCapturedRequest(request)
    } catch (err) {
      console.error('saving a Manual Paste failed', err)
      return reply({ type: 'MANUAL_PASTE_FAILED' })
    }
    tellAll({ type: 'REQUEST_CAPTURED', id: request.id })
    reply({ type: 'MANUAL_PASTE_SAVED', id: request.id })
  }
```

The dispatcher (`:414-441`):

```ts
    port.onMessage.addListener((message: PanelMessage) => {
      if (message.type === 'LIST_IN_FLIGHT') port.postMessage(inFlightChanged(tabId))
      else if (message.type === 'LIST_CONSOLE') port.postMessage(consoleListed(tabId))
      else if (message.type === 'CLEAR_CONSOLE') {
        consoles.delete(tabId)
        tell(tabId, consoleListed(tabId))
      } else if (message.type === 'DELETE_CAPTURED_REQUESTS')
        deleteHistory().then(
          (ids) => tellAll({ type: 'REQUESTS_DELETED', ids }),
          (err) => {
            console.error('clearing the history failed', err)
            replyIfOpen(port, tabId, { type: 'DELETE_FAILED' })
          },
        )
      else if (message.type === 'DELETE_RECORDING')
        removeRecording(message.id).then(
          () => tellAll({ type: 'RECORDING_CHANGED', id: message.id }),
          (err) => {
            console.error('deleting a Recording failed', err)
            replyIfOpen(port, tabId, { type: 'DELETE_FAILED', recordingId: message.id })
          },
        )
      else if (message.type === 'FORGET_PENDING_RESTORE')
        void focusMode(() => forgetPendingRestore(message.ids))
      else if (isSaveManualPaste(message)) void saveManualPaste(port, tabId, message.text)
      else if (message.type === 'START_RECORDING' || message.type === 'STOP_RECORDING')
        runRecordingCommand(port, tabId, message.type)
    })
```

The union, in `src/domain/messages.ts`:

```ts
export type PanelMessage =
  | { type: 'PING' }
  | { type: RecordingCommand }          // 'START_RECORDING' | 'STOP_RECORDING'
  | { type: 'LIST_IN_FLIGHT' }
  | { type: 'DELETE_CAPTURED_REQUESTS' }
  | { type: 'DELETE_RECORDING'; id: string }
  | SaveManualPaste                     // { type: 'SAVE_MANUAL_PASTE'; text: string }
  | { type: 'LIST_CONSOLE' }
  | { type: 'CLEAR_CONSOLE' }
  | { type: 'FORGET_PENDING_RESTORE'; ids: string[] }
```

`PING` has no branch today: it exists only to keep the service worker awake.
`isSaveManualPaste` is a runtime guard (it also rejects empty text); keep
using it.

Tests: `src/background/background.test.ts`. Helpers defined at the top of that
file: `fake.connect(monitorPortName(5))` returns the panel end of a port;
`panel.postMessage(x)` sends a command; `panel.peer.sent` is everything the
background sent to that panel; `panel.disconnect()` closes it;
`captured(panel)` lists the `REQUEST_CAPTURED` messages a panel received. The
Manual Paste tests are in a `describe` just above `describe('Recordings', …)`.

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- Tests wait on outcomes with `vi.waitFor(() => expect(...))`, never on time.
  To prove something did *not* happen, wait for a later event on the same
  path first.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Background tests | `pnpm exec vitest run src/background/background.test.ts` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/background/background.ts`
- `src/background/background.test.ts`

**Out of scope**:
- `src/domain/messages.ts` — no protocol change.
- Runtime guards for `DELETE_RECORDING.id` and `FORGET_PENDING_RESTORE.ids`.
  The port only accepts this extension's own pages, and the protocol file
  documents that port messages are not re-checked.
- The `chrome.runtime.onMessage` listener further down (messages from the
  page bridge); it has its own guards.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, one commit per step, e.g.
  `fix(background): a Manual Paste reply skips a closed panel`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Failing test for the closed-port reply

In the Manual Paste `describe` of `background.test.ts` add:

```ts
  test('a panel that closes during the save gets no reply', async () => {
    const port = fake.connect(monitorPortName(5))
    const other = fake.connect(monitorPortName(6))
    port.postMessage({ type: 'SAVE_MANUAL_PASTE', text: 'en=x' })
    port.disconnect()
    // The other panel hearing about the save proves the write and the reply step ran.
    await announced(other, 1)
    expect(
      port.peer.sent.filter((m) => (m as { type: string }).type.startsWith('MANUAL_PASTE')),
    ).toEqual([])
  })
```

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → only
this new test fails.

### Step 2: Reply through `replyIfOpen`

In `saveManualPaste`, change the `reply` line to:

```ts
    const reply = (message: BackgroundMessage) => replyIfOpen(port, tabId, message)
```

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → all pass.

### Step 3: Turn the dispatcher into an exhaustive switch

Rewrite the `port.onMessage.addListener` callback as
`switch (message.type) { … }`. One `case` per type; each body is exactly what
its `if` branch did:

- `case 'PING': break` with the comment `// Its arrival alone keeps the worker awake.`
- `case 'SAVE_MANUAL_PASTE':` body
  `if (isSaveManualPaste(message)) void saveManualPaste(port, tabId, message.text)`
- `case 'START_RECORDING':` and `case 'STOP_RECORDING':` share
  `runRecordingCommand(port, tabId, message.type)`
- end with
  ```ts
        default:
          // A new PanelMessage type fails to compile here until it is handled.
          message satisfies never
  ```

Put `break` after each case body. Use braces around a case body that has more
than one statement.

**Verify**: `pnpm typecheck` → exit 0. Then prove the check works: temporarily
remove `case 'CLEAR_CONSOLE'` and its body, run `pnpm typecheck` → an error at
the `satisfies never` line. Restore it; `pnpm typecheck` → exit 0.
Then `pnpm exec vitest run src/background/background.test.ts` → all pass.

### Step 4: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

One new test (Step 1). The exhaustiveness check is compile-time and is
verified by hand in Step 3. All existing background tests must pass unchanged.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "satisfies never" src/background/background.ts` → 1 match
- [ ] `grep -n "=> port.postMessage(message)" src/background/background.ts` → no matches
- [ ] `grep -n "case 'PING'" src/background/background.ts` → 1 match
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code (beyond Plan
  001's changes to `runRecordingCommand`/`autoStop`).
- The Step 1 test passes before Step 2. The fake port may not record sends to
  a closed port the way this plan assumes; report what `port.peer.sent` holds.
- `message satisfies never` reports an error with all nine types handled.
  Report the error text; do not replace it with a cast.

## Maintenance notes

- A new `PanelMessage` type now fails `pnpm typecheck` until the background
  handles it. Plan 008 gives the panel side the same guarantee for
  `BackgroundMessage`.
- `LIST_IN_FLIGHT` and `LIST_CONSOLE` reply with `port.postMessage` directly.
  That is safe: they reply synchronously, inside the message event of an open
  port.
