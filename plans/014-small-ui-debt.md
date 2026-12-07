# Plan 014: Small UI debt — hit targets, a missing focus ring, a native checkbox, truncated names, and one weak delete confirm

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel`
> Other plans change files in this folder. Find each snippet below by its
> text. A snippet that no longer exists is a STOP condition for that step
> only: skip the step, note it in your report, and continue.

## Status

- **Priority**: P3
- **Effort**: S
- **Risk**: LOW (class names and attributes; one small markup change)
- **Depends on**: none
- **Category**: tech-debt (UI)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome side-panel extension with a written design system
(`DESIGN.md`: every corner square, a solid 2px focus ring in the primary
colour, tonal surfaces) and an accessibility brief. Six small places fall
short of it. Each is a few characters to fix; together they are the
difference between "mostly consistent" and "consistent".

## Current state

### A. Controls smaller than 24px

`src/sidepanel/ConsolePage.tsx` (~164-172), the expand button is 16px:

```tsx
          <Button
            variant="icon"
            className="size-4"
            aria-label="Details"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
```

and its placeholder for rows that cannot expand (~174):

```tsx
          <span className="size-4 shrink-0" />
```

`src/sidepanel/UploadedApps.tsx`, the Pattern Group toggle (~20px tall):

```tsx
        className="flex w-full items-center gap-1 py-0.5 text-left text-xs"
```

`src/sidepanel/DecodedPayloadView.tsx` (~202-205), the Key sort button (~17px):

```tsx
                className="inline-flex items-center gap-1 [&_svg]:size-3"
```

### B. A field with no focus ring

`src/sidepanel/UploadedApps.tsx`, the per-App filter. The input has
`outline-none` and its wrapper has no ring:

```tsx
            <div className="my-1 flex items-center gap-2 bg-field">
              <input
                type="search"
                aria-label={`Filter ${app.appName} patterns`}
```

Every other field in the panel gets its ring from the wrapper, e.g.
`src/sidepanel/MatchPatternsPage.tsx`:
`focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring`.

### C. A native, rounded checkbox

`src/sidepanel/SettingsPage.tsx` (~131-133):

```tsx
          <input
            type="checkbox"
            className="shrink-0"
```

Chrome draws it with rounded corners and its own blue. The panel's switch
(`SWITCH` in `src/sidepanel/ui/cn.ts`) is a square track:
`border-2 border-outline bg-field data-[state=checked]:border-primary data-[state=checked]:bg-primary`.

### D. Truncated names with no way to read them in full

Each of these has the Tailwind class `truncate` and no `title`:

- `src/sidepanel/HistorySidebar.tsx` (~157):
  `<span className="block truncate font-mono font-medium">{visit.path}</span>`
- `src/sidepanel/RecordingsPanel.tsx` (~227):
  `<span className="truncate font-mono font-medium">{recordingHost(recording)}</span>`
- `src/sidepanel/RecordingTimeline.tsx` (~49):
  `<h2 className="mt-1 truncate font-mono text-base font-medium">`
- `src/sidepanel/UploadedApps.tsx`:
  `<span className={cn('truncate font-semibold', !app.enabled && 'text-muted-foreground')}>`
- `src/sidepanel/SettingsPage.tsx` (~130):
  `<span className="flex-1 truncate">{ext.name}</span>`

### E. Hover-only actions built three ways

The shared class in `src/sidepanel/ui/cn.ts`:

```ts
// Hover or focus reveals a row action; touch devices have no hover, so it always shows there.
export const REVEAL =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'
```

Three places hand-write a version without the touch rule:

- `src/sidepanel/MatchPatternsPage.tsx` (~76):
  `className="opacity-0 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"`
- `src/sidepanel/UploadedApps.tsx` (the Delete App button):
  `className="absolute top-1 right-10 bg-background opacity-0 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"`
- `src/sidepanel/ConsolePage.tsx` (~191):
  `<span className="absolute top-1 right-0 bg-background opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">`

### F. Delete App confirms more weakly than its siblings

`src/sidepanel/UploadedApps.tsx`:

```tsx
        {confirming ? (
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button className="text-destructive hover:text-destructive" onClick={remove}>
              Delete
            </Button>
          </>
        ) : (
```

The pattern used for Clear history (`src/sidepanel/SidebarHeader.tsx`) and
Delete Recording (`src/sidepanel/RecordingTimeline.tsx`):

```tsx
        <div role="alert" className="mt-2 flex flex-col gap-2 bg-muted p-3">
          <p>Delete this recording and everything in it? This can't be undone.</p>
          <div className="flex justify-end gap-1">
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="destructive" onClick={…}>Delete</Button>
          </div>
        </div>
```

### G. A dead lint suppression

`src/sidepanel/SnapshotView.tsx` (~60). `pnpm lint` warns
"Suppression comment has no effect" for:

```tsx
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users reach the explanation. */}
            <Badge tabIndex={0} className="shrink-0">
```

### Conventions

- Tailwind v4 utility classes. A test (`scripts/design-rules.test.ts`) fails
  the build on any `rounded-*`, shadow, blur, gradient or raw hex colour.
- Use `cn(...)` from `./ui/cn` to join classes.
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- Glossary words capitalised in copy: "App", "Match Pattern".

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Lint | `pnpm lint` | exit 0, "Found 0 warnings" or no warning line |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/ConsolePage.tsx`, `UploadedApps.tsx`, `DecodedPayloadView.tsx`,
  `SettingsPage.tsx`, `HistorySidebar.tsx`, `RecordingsPanel.tsx`,
  `RecordingTimeline.tsx`, `MatchPatternsPage.tsx`, `SnapshotView.tsx`
- `src/sidepanel/UploadedApps.test.tsx` (one new test, and label updates if a
  test looks up the old Delete button)

**Out of scope**:
- `src/sidepanel/SidebarResizeHandle.tsx` — its 4px width and mouse-only drag
  are a known gap; changing to pointer events breaks its drag test and is
  deferred.
- `src/sidepanel/index.css`, `src/sidepanel/ui/cn.ts`, `DESIGN.md`.
- Replacing `title` attributes with the Radix `Tooltip` component.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, one commit per step, e.g.
  `fix(ui): 24px targets for the Console, sort and Pattern Group toggles`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1 (A): 24px targets

- `ConsolePage.tsx`: change the expand button's `className="size-4"` to
  `className="-m-1 size-6"` (24px target; the negative margin keeps the row
  layout). Leave the `size-4` placeholder span as it is.
- `UploadedApps.tsx`: in the Pattern Group toggle, `py-0.5` → `min-h-6 py-0.5`.
- `DecodedPayloadView.tsx`: in the Key sort button, add `min-h-6` to the class
  list.

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

### Step 2 (B): Focus ring on the App filter

`UploadedApps.tsx`: change the wrapper to

```tsx
            <div className="my-1 flex items-center gap-2 bg-field focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring">
```

**Verify**: `grep -c "bg-field focus-within:outline-2" src/sidepanel/UploadedApps.tsx` → 1.

### Step 3 (C): A square checkbox in the panel's colours

`SettingsPage.tsx`: change the checkbox's class to

```tsx
            className="size-4 shrink-0 appearance-none border-2 border-outline bg-field checked:border-primary checked:bg-primary"
```

It stays an `<input type="checkbox">`, so its role, label and tests are
unchanged.

**Verify**: `pnpm exec vitest run src/sidepanel/App.settings.test.tsx` → all pass.

### Step 4 (D): Full text on hover for truncated names

Add a `title` with the same value the element shows:

- `HistorySidebar.tsx`: `title={visit.path}` on the path span.
- `RecordingsPanel.tsx`: `title={recordingHost(recording)}` on the host span.
- `RecordingTimeline.tsx`: `title={recordingHost(recording)}` on the `<h2>`.
- `UploadedApps.tsx`: `title={app.appName}` on the App name span.
- `SettingsPage.tsx`: `title={ext.name}` on the extension name span.

Above the first one (in `HistorySidebar.tsx`) add this comment, on its own
line:

```tsx
          {/* shortcut: a native title shows the full path on hover only; use Tooltip with a focusable element if keyboard users need it. */}
```

**Verify**: `grep -c "title={" src/sidepanel/HistorySidebar.tsx src/sidepanel/RecordingsPanel.tsx src/sidepanel/RecordingTimeline.tsx src/sidepanel/SettingsPage.tsx` → each file at least 1. `pnpm exec vitest run src/sidepanel` → all pass.

### Step 5 (E): One reveal class

Import `REVEAL` from `./ui/cn` where needed, and:

- `MatchPatternsPage.tsx`: `className={cn(REVEAL, 'hover:text-destructive focus-visible:opacity-100')}`
  (import `cn` too).
- `UploadedApps.tsx` Delete App button:
  `className={cn('absolute top-1 right-10 bg-background hover:text-destructive focus-visible:opacity-100', REVEAL)}`
- `ConsolePage.tsx`: `<span className={cn('absolute top-1 right-0 bg-background', REVEAL)}>`

`REVEAL` needs an ancestor with the class `group`. All three already have one
(`<li className="group …">`, `<section … className="group …">`,
`<li className="group …">`); confirm by reading up from each element.

**Verify**: `grep -rn "opacity-0" src/sidepanel --include="*.tsx" | grep -v "\.test\." ` → no output (the only `opacity-0` left is inside `REVEAL` in `ui/cn.ts`).

### Step 6 (F): Delete App asks a question

In `UploadedApps.tsx`, the component that renders one App has `confirming`,
`setConfirming`, `remove`, `app` and `total` (the App's pattern count) in
scope.

1. In the header row, when `confirming` is true render nothing in place of the
   two buttons (replace `confirming ? (<>…</>) : (<Button …trash… />)` with
   `!confirming && (<Button …trash… />)`).
2. Directly after the header row's closing `</div>` (before `{open && (`), add:

```tsx
      {confirming && (
        <div role="alert" className="mt-2 flex flex-col gap-2 bg-muted p-3">
          <p>
            Delete App {app.appName} and its {total} {total === 1 ? 'pattern' : 'patterns'}? This
            can't be undone.
          </p>
          <div className="flex justify-end gap-1">
            {/* Focus lands on the safe choice; the trash button that had it is gone. */}
            <Button autoFocus onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove}>
              Delete
            </Button>
          </div>
        </div>
      )}
```

Test, in `src/sidepanel/UploadedApps.test.tsx`: find the existing test that
deletes an App (search for `Delete App`). Add a test that clicks the
"Delete App …" button and asserts
`screen.getByRole('alert').textContent` contains the App's name and
"can't be undone", and that the App is still listed until "Delete" is
clicked. If the existing delete test breaks, it will be because it looked up
the "Delete" button by a class or position; update the lookup to
`getByRole('button', { name: 'Delete' })`.

If Biome reports `noAutofocus`, add on the line above the Cancel button:
`{/* biome-ignore lint/a11y/noAutofocus: the confirm replaces the focused trash button, so focus must move somewhere. */}`

**Verify**: `pnpm exec vitest run src/sidepanel/UploadedApps.test.tsx` → all pass.

### Step 7 (G): Remove the dead suppression

`SnapshotView.tsx`: delete the one comment line quoted in section G. Do not
delete the similar comment a few lines above it (on the `<p tabIndex={0}`),
which is still needed.

**Verify**: `pnpm lint` → exit 0 and no "Suppression comment has no effect"
warning.

### Step 8: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

One new test (Step 6). Everything else is class names and attributes, checked
by the `grep` commands in each step and by the existing tests staying green.
Layout at real widths is not machine-checked here; see Maintenance notes.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `pnpm lint 2>&1 | grep -c "Suppression comment has no effect"` → 0
- [ ] `grep -rn "opacity-0" src/sidepanel --include="*.tsx" | grep -v "\.test\."` → no output
- [ ] `grep -n "appearance-none" src/sidepanel/SettingsPage.tsx` → 1 match
- [ ] `grep -n "Delete App {app.appName} and its" src/sidepanel/UploadedApps.tsx` → 1 match
- [ ] `pnpm exec vitest run scripts/design-rules.test.ts` → passes
- [ ] Only in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated, listing any skipped step

## STOP conditions

- A step's snippet is missing: skip that step and report it (do not hunt for
  a "similar" element).
- Step 5's `grep` still shows `opacity-0` somewhere not listed in section E.
  Report the line; do not convert it without checking it has a `group`
  ancestor.
- Step 6: the variables `total` or `remove` are not in scope where this plan
  says. Report the component's actual variable names.

## Maintenance notes

- A human should look at these in the real panel once, light and dark, at
  about 360px wide: the Console row with the larger expand button, the square
  checkbox (checked state is a filled square with no tick), and the Delete App
  confirm. Tests cannot see layout.
- If the tick-less checkbox reads poorly, switch that list to the Radix
  `Switch` already used on the same page (`SettingSwitch`).
- Deferred: pointer-event dragging and a wider hit area for the sidebar resize
  handle; Radix tooltips instead of `title`.
