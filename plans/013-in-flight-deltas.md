# Plan 013: In-flight updates send one request, not the whole list

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/domain/messages.ts src/background/background.ts src/sidepanel/App.tsx src/sidepanel/usePanelConnection.ts`
> Plans 001, 008, 010 and 011 change these files; that is expected. Find code
> by name. If `IN_FLIGHT_CHANGED` is no longer in `src/domain/messages.ts`,
> treat it as a STOP condition.

## Status

- **Priority**: P3
- **Effort**: M
- **Risk**: MED (changes the port protocol on both sides)
- **Depends on**: plans/008-panel-connection-hook.md and plans/010-exhaustive-panel-commands.md should land first. With both in place the compiler points at every site that must handle the new messages. Without them this plan still works; the panel handler is then the `if` chain in `App.tsx`.
- **Category**: perf
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome extension. Its background service worker tells each side
panel about requests that have been sent but not completed ("In-flight
Requests"). Every time one request starts or finishes, the background sends
the panel the *entire* list of that tab's in-flight requests, each with its
body (up to 256 KB of request body and 100 KB of response body).

With N requests in flight at once, a burst costs on the order of N² request
copies through the port. On a page that fires many matching requests together
(uploads, batched analytics), this is megabytes of structured cloning for
nothing. The confidence that this hurts real users is medium: it depends on
the traffic. The change is contained, so it is worth doing after the
higher-priority plans.

## Current state

### Protocol — `src/domain/messages.ts`

```ts
export type BackgroundMessage =
  | { type: 'REQUEST_CAPTURED'; id: string }
  | { type: 'IN_FLIGHT_CHANGED'; requests: CapturedRequest[] }
  ...
```

The doc comment above it says: "`IN_FLIGHT_CHANGED` carries every In-flight
Request of the panel's tab". A panel asks for the list with
`{ type: 'LIST_IN_FLIGHT' }` when it connects.

### Background — `src/background/background.ts`

```ts
  const inFlightChanged = (tabId: number): BackgroundMessage => ({
    type: 'IN_FLIGHT_CHANGED',
    requests: [...inFlight.values()]
      .map(({ request }) => tagged(request))
      .filter((request) => request.tabId === tabId),
  })
  function track(request: CapturedRequest) {
    const expiry =
      inFlight.get(request.id)?.expiry ?? setTimeout(() => untrack(request), IN_FLIGHT_EXPIRY_MS)
    inFlight.set(request.id, { request, expiry })
    tell(request.tabId, inFlightChanged(request.tabId))
  }
  function untrack(request: CapturedRequest) {
    const entry = inFlight.get(request.id)
    if (!entry) return
    clearTimeout(entry.expiry)
    inFlight.delete(request.id)
    tell(request.tabId, inFlightChanged(request.tabId))
  }
```

`tell(tabId, message)` sends to every panel of one tab. `tagged(request)` adds
a `recordingId` when the request belongs to a Recording.

`inFlightChanged(tabId)` is also the reply to `LIST_IN_FLIGHT`
(`port.postMessage(inFlightChanged(tabId))` in the port dispatcher). That use
stays.

`stopObservingWebRequests()` clears the map without telling anyone
(`inFlight.clear()`); it only runs when no panel is connected. Leave it.

### Panel — the message handler

In `src/sidepanel/usePanelConnection.ts` if Plan 008 landed, otherwise in the
big effect in `src/sidepanel/App.tsx`:

```ts
      if (message.type === 'IN_FLIGHT_CHANGED') setInFlight(message.requests)
```

(or the equivalent `case 'IN_FLIGHT_CHANGED':`).

### Tests that mention the message

- `src/background/background.test.ts` reads the in-flight list through one
  helper near the top of the file:

  ```ts
  /** The requests the latest IN_FLIGHT_CHANGED told the panel end of `port` about. */
  const inFlight = (panel: FakePort) =>
    (
      panel.peer.sent
        .filter((message) => (message as { type: string }).type === 'IN_FLIGHT_CHANGED')
        .at(-1) as { requests: CapturedRequest[] } | undefined
    )?.requests
  ```

- Panel tests (`src/sidepanel/App.test.tsx`, `App.export.test.tsx`,
  `App.recordings.test.tsx`) *send* `IN_FLIGHT_CHANGED` to the panel. Because
  that message stays valid, those tests need no change.

### Conventions

- `src/domain/messages.ts` is the single definition of the protocol; keep its
  doc comments accurate.
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- Glossary: "In-flight Request" (never "pending request").
- Tests wait on outcomes with `vi.waitFor`, never on time.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Background tests | `pnpm exec vitest run src/background/background.test.ts` | all pass |
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/domain/messages.ts`
- `src/background/background.ts` (`track` and `untrack` only)
- `src/sidepanel/usePanelConnection.ts` (or `src/sidepanel/App.tsx` if Plan 008 has not landed) — the message handler only
- `src/background/background.test.ts` — the `inFlight` helper only, plus one new test
- `src/sidepanel/App.test.tsx` — two new tests

**Out of scope**:
- Removing `IN_FLIGHT_CHANGED` or `LIST_IN_FLIGHT`. Both stay: the full list is
  still the reply to `LIST_IN_FLIGHT`.
- Stripping bodies from in-flight requests. The details view shows them.
- `src/domain/correlator.ts`.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, e.g. `perf(background): send in-flight changes one request at a time`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Add the two messages to the protocol

In `src/domain/messages.ts`, add to `BackgroundMessage`:

```ts
  | { type: 'IN_FLIGHT_UPSERTED'; request: CapturedRequest }
  | { type: 'IN_FLIGHT_REMOVED'; id: string }
```

Update the doc comment: `IN_FLIGHT_CHANGED` "answers `LIST_IN_FLIGHT` with
every In-flight Request of the panel's tab"; `IN_FLIGHT_UPSERTED` "adds or
replaces one"; `IN_FLIGHT_REMOVED` "drops one, when it was saved, expired or
its pattern was removed". Both go to every panel of the request's tab.

**Verify**: `pnpm typecheck` → if Plan 008 landed, an error at the
`satisfies never` line in `usePanelConnection.ts` (the new types are
unhandled). Otherwise exit 0. Either is expected.

### Step 2: Handle them in the panel

In the panel's message handler add:

```ts
// IN_FLIGHT_UPSERTED
setInFlight((current) => [
  ...current.filter(({ id }) => id !== message.request.id),
  message.request,
])
// IN_FLIGHT_REMOVED
setInFlight((current) => current.filter(({ id }) => id !== message.id))
```

(as two `case`s, or two `else if` branches, matching the handler's style).
Order within the array does not matter: the list is sorted by Sent Time where
it is used.

Tests, in `src/sidepanel/App.test.tsx`. Find the existing tests that send
`IN_FLIGHT_CHANGED` (search for that string, around the middle of the file)
and copy their setup and their `hit(id, name, sentAt)` helper:

1. `IN_FLIGHT_UPSERTED` with a request shows a row for it; a second
   `IN_FLIGHT_UPSERTED` with the same id and a different name replaces it
   (one row, new name).
2. `IN_FLIGHT_REMOVED` with that id removes the row.

**Verify**: `pnpm typecheck` → exit 0. `pnpm exec vitest run src/sidepanel` →
all pass.

### Step 3: Make the background test helper understand deltas

In `src/background/background.test.ts`, replace the `inFlight` helper with one
that replays all three message types, so existing assertions keep their
meaning:

```ts
/** The In-flight Requests the panel end of `port` knows of, replayed from every in-flight message it received. */
const inFlight = (panel: FakePort) => {
  let requests: CapturedRequest[] | undefined
  for (const message of panel.peer.sent as { type: string }[]) {
    if (message.type === 'IN_FLIGHT_CHANGED')
      requests = (message as unknown as { requests: CapturedRequest[] }).requests
    else if (message.type === 'IN_FLIGHT_UPSERTED') {
      const { request } = message as unknown as { request: CapturedRequest }
      requests = [...(requests ?? []).filter(({ id }) => id !== request.id), request]
    } else if (message.type === 'IN_FLIGHT_REMOVED') {
      const { id } = message as unknown as { id: string }
      requests = (requests ?? []).filter((request) => request.id !== id)
    }
  }
  return requests
}
```

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → all
pass (the background still sends only `IN_FLIGHT_CHANGED` at this point).

### Step 4: Send deltas from the background

In `background.ts`:

```ts
  function track(request: CapturedRequest) {
    const expiry =
      inFlight.get(request.id)?.expiry ?? setTimeout(() => untrack(request), IN_FLIGHT_EXPIRY_MS)
    inFlight.set(request.id, { request, expiry })
    tell(request.tabId, { type: 'IN_FLIGHT_UPSERTED', request: tagged(request) })
  }
  function untrack(request: CapturedRequest) {
    const entry = inFlight.get(request.id)
    if (!entry) return
    clearTimeout(entry.expiry)
    inFlight.delete(request.id)
    tell(request.tabId, { type: 'IN_FLIGHT_REMOVED', id: request.id })
  }
```

Leave `inFlightChanged` and the `LIST_IN_FLIGHT` reply as they are.

Add one test to `background.test.ts`, next to the existing in-flight tests
(search the file for `IN_FLIGHT_EXPIRY_MS` or `inFlight(panel)`):
`'an in-flight change sends one request, not the list'` — with two matching
requests started and not completed on one tab, assert that the last message of
type `IN_FLIGHT_UPSERTED` in `panel.peer.sent` has a single `request` field
and that no `IN_FLIGHT_CHANGED` was sent after the reply to the panel's first
`LIST_IN_FLIGHT`. Copy the way neighbouring tests start a request without
completing it.

**Verify**: `pnpm exec vitest run src/background/background.test.ts` → all pass.

If existing tests fail here because they assert on `IN_FLIGHT_CHANGED`
messages directly instead of through the `inFlight` helper (for example
counting them, or comparing the whole `panel.peer.sent` array), update those
assertions to the equivalent delta message. If more than eight such
assertions need rewriting, see STOP conditions.

### Step 5: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

- Panel: two new tests in `App.test.tsx` (Step 2), modelled on the existing
  `IN_FLIGHT_CHANGED` tests there.
- Background: one new test (Step 4); the replaying helper (Step 3) keeps the
  existing in-flight tests meaningful.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -c "IN_FLIGHT_UPSERTED" src/domain/messages.ts src/background/background.ts` → each file at least 1
- [ ] `grep -n "tell(request.tabId, inFlightChanged" src/background/background.ts` → no matches
- [ ] `grep -n "inFlightChanged(tabId)" src/background/background.ts` → still at least 1 match (the `LIST_IN_FLIGHT` reply)
- [ ] Only in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- More than eight existing background assertions need rewriting in Step 4.
  Report the count and two examples; the maintainer may prefer to keep the
  current protocol.
- A panel test shows a request appearing twice (once in flight, once saved)
  after Step 2 or Step 4. The background announces `REQUEST_CAPTURED` before
  it removes the in-flight copy, and the panel hides an in-flight row whose id
  is already saved; if that no longer holds, report it.
- `tagged` is not in scope inside `track` (Plan 011 moved it). Use the name
  the file now imports or destructures (`const { snapshots, tagged } = recordings`).

## Maintenance notes

- The panel and the background are always the same extension version (a
  Chrome update reloads both), so there is no mixed-version protocol concern.
- If in-flight traffic is still heavy after this, the next step is to send
  bodies only for the selected request. That needs a product decision about
  what the details view shows while a request is in flight.
