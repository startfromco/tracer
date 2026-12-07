# Plan 004: Empty lists say so, and storage or connection failures show on screen

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel/App.tsx src/sidepanel/HistorySidebar.tsx src/sidepanel/RecordingsPanel.tsx src/sidepanel/RecordingTimeline.tsx src/sidepanel/ConsolePage.tsx`
> If any changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding; on a mismatch, treat it
> as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none. If Plan 008 landed first, the load and connect code
  quoted from `App.tsx` lives in `src/sidepanel/usePanelConnection.ts`; apply
  Step 4 there and have the hook return the `fault` value.
- **Category**: bug (UI states)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome side-panel extension for analytics QA. Its design doc says:
"explain empty or limited data in one plain sentence". Today:

- An empty request list, an empty Recordings list, and a search with no
  matches all render as blank space.
- The Console opens filtered to Errors only. On a page with warnings and logs
  but no errors, the area under the chips is blank and looks broken.
- If reading the saved history from IndexedDB fails, the error is only logged
  and the panel shows "Waiting for a request", which is false.
- If the panel cannot connect to the background (for example after the
  extension was updated: "Extension context invalidated"), it silently stops
  working.

## Current state

### `src/sidepanel/HistorySidebar.tsx:100-129` — renders nothing when empty

```tsx
  return (
    <div ref={list} aria-label={label} role="listbox">
      {pinnedRows.length > 0 && (
        ...
      )}
      {days.map((day) => (
        ...
      ))}
    </div>
  )
```

Its props are declared at `:33-63`. `HistorySidebar` is used twice: in
`App.tsx` for the Requests tab, and in `RecordingTimeline.tsx:94-100` for a
Recording's timeline:

```tsx
      <HistorySidebar
        {...list}
        days={[{ label: '', sections }]}
        pinnedRows={[]}
        label="Recording timeline"
        offsetFrom={startedAt}
      />
```

In `App.tsx` (`:509-525`) it is rendered as `<HistorySidebar days={days} … />`.
There, `search` is the search text, `kind` the chosen kind filter (or
`undefined`), and `all` every request.

### `src/sidepanel/RecordingsPanel.tsx:135-154` — an empty `<ul>`

```tsx
          <ul aria-label="Recordings">
            {groupRecordings(shown, Date.now()).map((day) => (
```

`shown` is the filtered list; `recordings` is all of them.

### `src/sidepanel/ConsolePage.tsx:109-135` — blank when the filter hides everything

```tsx
      {entries.length === 0 ? (
        <EmptyState icon={Terminal} title="No Console Entries yet">
          ...
        </EmptyState>
      ) : (
        // shortcut: the height leaves room for the header, search and chips; measure it if notices grow.
        <ol ref={list} onScroll={onScroll} className="max-h-[calc(100vh-8rem)] divide-y overflow-y-auto">
          {visible.map((entry, i) => (
```

`visible` is `entries` filtered by the level chips and the search.

### `src/sidepanel/App.tsx:296-326` — failures only logged

```tsx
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
    ...
    const connect = () => {
      // The old port took any unanswered paste with it.
      pasteReply.current?.({ type: 'MANUAL_PASTE_FAILED' })
      const next = chrome.runtime.connect({ name: monitorPortName(tabId) })
      port.current = next
      ...
    }
    connect()
```

The main pane starts at `App.tsx:589`:

```tsx
        <main className="main-pane min-w-0 flex-1">
          {/* A Pending Restore exists only while Focus Mode is not engaged. */}
          {!recordings.some(isActive) && (
            <PendingRestoreBanner
```

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- UI copy: glossary words capitalised — "Recording", "Console Entry",
  "Captured Request". Plain sentences. No exclamation marks.
- Muted helper text uses `text-muted-foreground`. An error box in this code
  base looks like `role="alert"` with `border border-destructive p-3`
  (see `SettingsPage.tsx:72`).
- Design rules (enforced by `scripts/design-rules.test.ts`): no `rounded-*`,
  no shadows, no raw hex colours.
- Use the existing `Button` from `./ui/button`.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/HistorySidebar.tsx`, `src/sidepanel/RecordingTimeline.tsx`,
  `src/sidepanel/RecordingsPanel.tsx`, `src/sidepanel/ConsolePage.tsx`,
  `src/sidepanel/App.tsx`
- Tests: `src/sidepanel/App.search.test.tsx`, `src/sidepanel/App.recordings.test.tsx`,
  `src/sidepanel/App.console.test.tsx`, `src/sidepanel/App.test.tsx`

**Out of scope**:
- `toast.error` calls for failed deletes (`App.tsx:253-256`) — making those
  persistent is deferred.
- Error handling for Match Pattern writes in `MatchPatternsPage.tsx` and
  `UploadedApps.tsx` — deferred.
- `src/sidepanel/EmptyState.tsx` — do not use it for the list messages; it is a
  60vh-tall main-pane component and would not fit a sidebar.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, one commit per step, e.g.
  `fix(ui): empty lists explain themselves`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: The request list and the timeline explain an empty state

In `HistorySidebar`, add a prop `empty: string` ("what to say when there are no
rows"). At the top of the component's `return`, before the listbox:

```tsx
  if (pinnedRows.length === 0 && days.length === 0)
    return <p className="px-5 py-3 text-muted-foreground">{empty}</p>
```

Pass it from both callers:

- `App.tsx`:
  `empty={search.trim() || kind ? 'No requests match.' : 'No requests yet.'}`
- `RecordingTimeline.tsx`: `empty="No requests in this Recording yet."`
  (`RecordingTimeline` passes `days={[{ label: '', sections }]}`, which has
  length 1 even when `sections` is empty. Change it to
  `days={sections.length > 0 ? [{ label: '', sections }] : []}` so the empty
  message shows.)

Tests:
- `App.search.test.tsx`: after typing a search that matches nothing, the text
  "No requests match." is shown.
- `App.test.tsx`: with no requests stored and the sidebar open, "No requests
  yet." is shown. (The sidebar is closed by default in narrow mode; click the
  button named "Show captured requests" first.)

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

### Step 2: The Recordings list explains an empty state

In `RecordingsPanel.tsx`, replace the `<ul aria-label="Recordings">…</ul>`
with a conditional: when `shown.length === 0`, render

```tsx
            <p className="px-5 py-3 text-muted-foreground">
              {recordings.length === 0
                ? "No Recordings yet. Record journey saves this tab's matching requests until you stop."
                : 'No Recordings match.'}
            </p>
```

otherwise the existing `<ul>` unchanged.

Test (`App.recordings.test.tsx`): open the Recordings tab with nothing stored
→ text starting "No Recordings yet." is shown.

**Verify**: `pnpm exec vitest run src/sidepanel/App.recordings.test.tsx` → all pass.

### Step 3: The Console says when its filters hide everything

In `ConsolePage.tsx`, between the `entries.length === 0 ? (<EmptyState …/>)`
branch and the `<ol>` branch, add a middle branch for
`visible.length === 0`:

```tsx
      ) : visible.length === 0 ? (
        <p role="status" className="py-3 text-muted-foreground">
          Nothing matches the chosen levels or search. {entries.length} hidden.
        </p>
      ) : (
```

Test (`App.console.test.tsx`): copy the setup of an existing test that delivers
a Console Entry, deliver one with `level: 'warn'` and no errors, open the
Console → the text "Nothing matches the chosen levels or search. 1 hidden." is
shown.

**Verify**: `pnpm exec vitest run src/sidepanel/App.console.test.tsx` → all pass.

### Step 4: Storage and connection failures show an alert

In `App.tsx`:

1. Add state: `const [fault, setFault] = useState<'history' | 'connection'>()`.
2. In the `.catch` of the initial `Promise.all`, keep the `console.error` and
   add `setFault('history')`:

```ts
    ]).catch((err) => {
      console.error('reading the history failed', err)
      setFault('history')
    })
```

3. Wrap the body of `connect` in `try { … } catch (err) { … }`. In the catch:
   `console.error('connecting to the background failed', err)` and
   `setFault('connection')`. Do not retry in the catch.
4. As the first child of `<main>`, before the Pending Restore banner, add:

```tsx
          {fault && (
            <div role="alert" className="mb-3 flex items-center gap-2 border border-destructive p-3">
              <p className="flex-1">
                {fault === 'history'
                  ? "Tracer couldn't read the saved history."
                  : 'Tracer lost its connection to the browser.'}
              </p>
              <Button variant="outline" onClick={() => location.reload()}>
                Reload panel
              </Button>
            </div>
          )}
```

Tests (`App.test.tsx`; `fake`, `IDBFactory`, `vi` are already available in that
file):

1. History failure — before `render`, replace IndexedDB with one that throws,
   and silence the expected log:

```ts
  globalThis.indexedDB = { open: () => { throw new Error('quota') } } as unknown as IDBFactory
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<App tabId={3} />)
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    expect.stringContaining("couldn't read the saved history"),
  )
```

2. Connection failure — before `render`:

```ts
  fake.chrome.runtime.connect.mockImplementationOnce(() => {
    throw new Error('Extension context invalidated')
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
```

   then expect an alert containing "lost its connection".

Call `vi.restoreAllMocks()` at the end of each of these two tests.

**Verify**: `pnpm exec vitest run src/sidepanel/App.test.tsx` → all pass.

### Step 5: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

Six new tests, listed per step. Patterns: neighbouring tests in each named
file.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -rn "No requests match\.\|No requests yet\." src/sidepanel/App.tsx` → 1 line containing both strings
- [ ] `grep -n "No Recordings yet" src/sidepanel/RecordingsPanel.tsx` → 1 match
- [ ] `grep -n "Nothing matches the chosen levels" src/sidepanel/ConsolePage.tsx` → 1 match
- [ ] `grep -n "setFault(" src/sidepanel/App.tsx` → 2 matches (or in `usePanelConnection.ts` if Plan 008 landed)
- [ ] Only in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code and Plan 008 has
  not landed (if it has, follow the "Depends on" note instead).
- `src/single-surface.test.ts` fails because of `location.reload()`. Report it;
  do not weaken that test.
- An existing test asserts that an empty list renders a `listbox`. Report the
  test name rather than deleting the assertion.

## Maintenance notes

- New lists should take an `empty` sentence the same way.
- Deferred: persistent errors for failed deletes; error UI for Match Pattern
  storage writes; a real retry instead of "Reload panel".
