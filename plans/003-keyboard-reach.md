# Plan 003: Every list is reachable by keyboard, and the narrow overlay keeps focus

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel/App.tsx src/sidepanel/HistorySidebar.tsx`
> If either changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding; on a mismatch, treat it
> as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW–MED (focus changes can disturb existing sidebar tests)
- **Depends on**: none. If Plan 008 already landed, `App.tsx` line numbers
  differ; find the code by the quoted text instead.
- **Category**: bug (accessibility)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome side-panel extension for analytics QA. Its product brief
requires every list to be steppable by keyboard. Three gaps:

1. The request list is a `role="listbox"` where only the *selected* row has
   `tabIndex=0`. When nothing in the list is selected, no row can be reached
   with Tab at all. This happens whenever a user opens a Recording made on
   another tab or another day: the whole timeline is unreachable by keyboard.
2. Every row has a Pin button in the Tab order. A list of 300 requests adds
   300 Tab stops before the user reaches the main pane.
3. Below 560px the sidebar is an overlay over the main pane. Opening it leaves
   focus on the rail button, so Escape (handled on the overlay) does nothing.
   Picking a row closes the overlay and focus falls to `<body>`. Escape also
   clears the Requests search even when the Recordings tab is showing.

## Current state

### `src/sidepanel/HistorySidebar.tsx`

The list (`:33-99`). `order` is every visible row in arrow-key order;
`selectedId` may be `undefined` or the id of a row that is not in `order`:

```tsx
export function HistorySidebar({
  days, collapsed, onToggle, selectedId, onSelect, onPick, pinnedRows, order, onTogglePin,
  label = 'Captured requests', offsetFrom,
}: { ... }) {
  const list = useRef<HTMLDivElement>(null)
  const step = (row: Row | SnapshotItem, by: 1 | -1) => { ... }
  const row = (request: Row | SnapshotItem) =>
    isSnapshotItem(request) ? (
      <SnapshotRow
        key={request.id}
        item={request}
        selected={request.id === selectedId}
        ...
      />
    ) : (
      <HistoryRow
        key={request.id}
        row={request}
        selected={request.id === selectedId}
        pinned={pinnedRows.includes(request)}
        onTogglePin={onTogglePin && (() => onTogglePin(request.id))}
        ...
      />
    )
```

Both row components set the roving tabindex from `selected`
(`SnapshotRow` at `:186-190`, `HistoryRow` at `:240-244`):

```tsx
    <div
      role="option"
      data-id={item.id}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
```

`HistoryRow`'s key handler and Pin button (`:245-292`):

```tsx
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') onPick()
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            onStep(event.key === 'ArrowDown' ? 1 : -1)
          else return
          event.preventDefault()
        }}
...
        {onTogglePin && (
          <Button
            variant="icon"
            aria-label={pinned ? 'Unpin' : 'Pin'}
            aria-pressed={pinned}
            onClick={(event) => {
              event.stopPropagation()
              onTogglePin()
            }}
            className={cn(
              !pinned && 'absolute right-1 bg-muted group-aria-selected:bg-secondary',
              !pinned && REVEAL,
            )}
          >
            <Pin />
          </Button>
        )}
```

### `src/sidepanel/App.tsx`

`wide` is true at 560px and wider. `sidebarToggle` is a ref to the rail's
toggle button. `sidebarTab` is `'requests'` or `'recordings'`. `search` is the
Requests search text.

The toggle (`:383-397`):

```tsx
            <Button
              ref={sidebarToggle}
              variant="icon"
              aria-label={sidebarLabel}
              aria-expanded={sidebarOpen}
              onClick={() => {
                if (sidebarOpen && sidebarPinned) pinSidebar(false)
                setSidebarOpen(!sidebarOpen)
              }}
              className="mb-auto"
            >
```

The overlay (`:443-457`):

```tsx
        {sidebarOpen && (
          <aside
            className={
              wide
                ? 'sticky top-0 h-screen shrink-0 overflow-y-auto border-r bg-background'
                : 'fixed inset-y-0 right-0 left-8 z-40 overflow-y-auto bg-background'
            }
            style={wide ? { width: sidebarWidth } : undefined}
            onKeyDown={(event) => {
              if (wide || event.key !== 'Escape') return
              if (search) return setSearch('')
              setSidebarOpen(false)
              sidebarToggle.current?.focus()
            }}
          >
```

Picking a row closes the overlay, in two places (`:515` and `:578`):

```tsx
                  onPick={() => wide || setSidebarOpen(false)}
```

The main pane (`:589`):

```tsx
        <main className="main-pane min-w-0 flex-1">
```

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- One-line comments that say *why*.
- Tests use `@testing-library/react`; they find elements by role and name and
  never wait real time. `App.sidebar.test.tsx` holds the overlay tests;
  `App.timeline.test.tsx` the Recording timeline tests; `App.test.tsx` the
  request-list tests. In those files `setWide(true|false)` switches the
  560px breakpoint; the default is narrow.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Sidebar tests | `pnpm exec vitest run src/sidepanel/App.sidebar.test.tsx` | all pass |
| All panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/HistorySidebar.tsx`
- `src/sidepanel/App.tsx` (only the overlay, toggle, `onPick` and `<main>` spots quoted above)
- `src/sidepanel/App.sidebar.test.tsx`, `src/sidepanel/App.timeline.test.tsx`, `src/sidepanel/App.test.tsx` (add tests; adjust existing expectations only where a step says so)

**Out of scope**:
- `src/sidepanel/DecodedPayloadView.tsx` — its parameter rows also have several
  Tab stops each, but the focusable value there is deliberate (it opens the
  full-value tooltip). Not in this plan.
- `src/sidepanel/RecordingsPanel.tsx` — Recording rows are plain buttons and
  already reachable.
- The `j` / `k` shortcuts in `App.tsx`.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, one commit per step, e.g.
  `fix(a11y): the request list always has one tabbable row`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: The list always has exactly one tabbable row

In `HistorySidebar`, compute which row takes Tab:

```ts
  // The selected row takes Tab; with none in the list, the first row does, so the list is never unreachable.
  const tabbableId = order.some(({ id }) => id === selectedId) ? selectedId : order[0]?.id
```

Pass `tabbable={request.id === tabbableId}` to both `SnapshotRow` and
`HistoryRow`, add `tabbable: boolean` to both prop types, and change both
`tabIndex={selected ? 0 : -1}` to `tabIndex={tabbable ? 0 : -1}`.
Leave `aria-selected={selected}` unchanged.

Test (add to `src/sidepanel/App.timeline.test.tsx`): reuse the setup of an
existing test there that opens a Recording's timeline, but render `App` with a
`tabId` different from the one the stored requests carry (so no row is
selected). Assert that exactly one element with `role="option"` has
`tabindex="0"` and that it is the first option:

```ts
const options = screen.getAllByRole('option')
expect(options.filter((o) => o.tabIndex === 0)).toEqual([options[0]])
```

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

### Step 2: Pin leaves the Tab order and gets a key

In `HistoryRow`:

- Add `tabIndex={-1}` to the Pin `<Button>`.
- In the row's `onKeyDown`, add a branch before `else return`:
  `else if (event.key === 'p' && onTogglePin) onTogglePin()`
- On the row `<div role="option">` add
  `aria-keyshortcuts={onTogglePin ? 'P' : undefined}`.

Tests (add to `src/sidepanel/App.test.tsx`; search that file for
`name: 'Pin'` to find the existing pin tests and copy their setup):

1. The Pin button has `tabIndex` −1.
2. Focusing a row and `fireEvent.keyDown(row, { key: 'p' })` pins it (the same
   assertion the existing click-to-pin test makes).

**Verify**: `pnpm exec vitest run src/sidepanel/App.test.tsx` → all pass.

### Step 3: The narrow overlay takes focus when it opens, and gives it back

In `App.tsx`:

1. Add a ref for the aside: `const sidebar = useRef<HTMLElement>(null)` and put
   `ref={sidebar}` on the `<aside>`.
2. In the rail toggle's `onClick`, after `setSidebarOpen(!sidebarOpen)`, when
   it is opening in narrow mode, focus the list once it has rendered. Add this
   effect near the other effects:

```ts
  // Narrow: the overlay takes focus when it opens, so Escape and the arrow keys work at once.
  useEffect(() => {
    if (wide || !sidebarOpen) return
    const target =
      sidebar.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]') ??
      sidebar.current?.querySelector<HTMLElement>('input[type="search"]')
    target?.focus()
  }, [wide, sidebarOpen])
```

3. Replace both `onPick={() => wide || setSidebarOpen(false)}` with a shared
   function defined once above the `return`:

```ts
  // Narrow: a pick closes the overlay; focus goes back to its toggle rather than to <body>.
  const closeOverlay = () => {
    if (wide) return
    setSidebarOpen(false)
    sidebarToggle.current?.focus()
  }
```

   and use `onPick={closeOverlay}` in both places.

4. In the aside's `onKeyDown`, change `if (search) return setSearch('')` to
   `if (search && sidebarTab === 'requests') return setSearch('')`.

Tests (add to `src/sidepanel/App.sidebar.test.tsx`; copy the setup of the
existing narrow-overlay Escape test there — search the file for `Escape`):

1. Narrow, click the toggle ("Show captured requests") → `document.activeElement`
   is inside the `complementary` element.
2. Narrow, open, pick a row (click an option) → `document.activeElement` is the
   toggle button.
3. Narrow, type a Requests search, switch to the Recordings tab
   (`fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))`),
   press Escape inside the aside → the overlay closes
   (`screen.queryByRole('complementary')` is `null`).

If an existing test in that file asserted that focus stays on the toggle after
opening, update that one expectation to the new behaviour.

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

### Step 4: The covered main pane is inert while the overlay is open

On `<main>` add `inert={!wide && sidebarOpen}`.

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

**If more than three existing tests fail in this step** because they query the
main pane while the narrow overlay is open: revert this step only
(`git checkout src/sidepanel/App.tsx` for that one line), keep Steps 1–3, and
write "Step 4 skipped: N tests query main under the overlay" in your report.
That is an accepted outcome, not a failure.

### Step 5: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

Listed per step: one test for the tabbable row, two for Pin, three for the
overlay. Patterns: the neighbouring tests in each named file.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -c "tabIndex={tabbable ? 0 : -1}" src/sidepanel/HistorySidebar.tsx` → 2
- [ ] `grep -n "tabIndex={selected" src/sidepanel/HistorySidebar.tsx` → no matches
- [ ] `grep -n "closeOverlay" src/sidepanel/App.tsx` → 3 matches (definition + 2 uses)
- [ ] `grep -n "sidebarTab === 'requests'" src/sidepanel/App.tsx` → 1 match
- [ ] Only in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated (note there if Step 4 was skipped)

## STOP conditions

- An excerpt in "Current state" does not match the live code.
- After Step 1, tests fail that assert `tabindex` on unselected rows and it is
  not clear whether the test or the new rule is right. Report the test names.
- Step 3 makes more than five existing tests fail.

## Maintenance notes

- Any new list that uses a roving tabindex should compute its tabbable row the
  same way (selected if present, else first).
- `P` is the only single-letter shortcut on a focused row; `j`/`k` are global
  in `App.tsx`. Keep new shortcuts out of those three letters.
- Deferred: parameter rows in `DecodedPayloadView.tsx` (three Tab stops each)
  and arrow-key stepping between Recording rows.
