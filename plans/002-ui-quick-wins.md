# Plan 002: Toasts follow the theme, the Console error dot is announced, Focus Mode can be re-granted, and the sidebar re-clamps on resize

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel/App.tsx src/sidepanel/SettingsPage.tsx src/sidepanel/SidebarResizeHandle.tsx`
> If any of these changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: bug (UI)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome side-panel extension (React 19, Tailwind v4). Four small,
independent UI defects:

1. Toasts are always light. In the dark theme every toast is a bright white
   card.
2. The Console button shows a red dot when the page logged errors, but the dot
   has no text for screen readers.
3. If the user revokes Focus Mode's Chrome permission, the Record button's
   tooltip tells them to fix it "in Settings", but Settings shows the switch
   as on and offers nothing to click.
4. The docked sidebar's width is clamped only while dragging. Narrow the panel
   afterwards and the main pane can shrink to under 100px.

## Current state

### 1. Toaster — `src/sidepanel/App.tsx:634`

```tsx
      <Toaster position="bottom-right" toastOptions={{ style: { borderRadius: 0 } }} />
```

`theme` comes from `const theme = useTheme()` at `App.tsx:102`;
`theme.dark` is a boolean. Sonner's `Toaster` takes
`theme?: 'light' | 'dark' | 'system'` and defaults to `'light'`.

### 2. Console button — `src/sidepanel/App.tsx:398-411`

```tsx
          <Tooltip label={errorCount > 0 ? `Console · ${plural(errorCount, 'error')}` : 'Console'}>
            <Button
              variant="icon"
              aria-label="Console"
              aria-pressed={view === 'console'}
              onClick={toggleConsole}
              className="relative"
            >
              <Terminal />
              {errorCount > 0 && view !== 'console' && (
                <span className="absolute top-1 right-1 size-2 bg-destructive" />
              )}
            </Button>
          </Tooltip>
```

The same file already solves this problem for the Recordings tab
(`App.tsx:483-498`): the control keeps its name and gets
`aria-describedby` pointing at a hidden `<span id="recordings-tab-live" hidden>`.
Copy that pattern. Do NOT change `aria-label="Console"`: about ten tests find
the button by that exact name.

### 3. Settings — `src/sidepanel/SettingsPage.tsx:31-42` and `:60-76`

```tsx
export function SettingsPage({ onBack }: { onBack: () => void }) {
  const settings = useRecordingSettings()
  const [denied, setDenied] = useState(false)
  const setFocusMode = (focusMode: boolean) => {
    setDenied(false)
    if (!focusMode) return void saveRecordingSettings({ focusMode })
    // Requested before any await: Chrome only prompts inside the user gesture.
    void chrome.permissions
      .request(FOCUS_MODE_PERMISSIONS)
      .catch(() => false)
      .then((granted) => (granted ? saveRecordingSettings({ focusMode }) : setDenied(true)))
  }
```

```tsx
        {denied && (
          <p role="alert" className="mt-2 border border-destructive p-3 text-xs">
            Focus Mode needs permission to manage your extensions and site notifications. It stays
            off until you allow it.
          </p>
        )}
```

A hook already exists, `src/sidepanel/usePermission.ts`:

```ts
/** Whether `permissions` are granted, following grants and removals made anywhere in Chrome. */
export function usePermission(permissions: chrome.permissions.Permissions, initial = false) {
```

It re-checks on `chrome.permissions.onAdded` / `onRemoved`, so after a
successful `chrome.permissions.request` it turns true by itself.

### 4. Sidebar width — `src/sidepanel/SidebarResizeHandle.tsx:1-22`

```ts
import { useState } from 'react'

const WIDTH_KEY = 'tracer:sidebar-width'
const MIN = 200
const DEFAULT = 256

/** 640px at most, leaving 272px for the rail and the details (SOURCE.md §3.2). */
const maxWidth = () => Math.max(MIN, Math.min(640, window.innerWidth - 272))
const clamp = (width: number) => Math.min(Math.max(width, MIN), maxWidth())

/** The docked sidebar width, saved in `localStorage` (SOURCE.md §16.5). */
export function useSidebarWidth() {
  const [width, setWidth] = useState(() =>
    clamp(Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT),
  )
  const resize = (next: number) => {
    const clamped = clamp(next)
    localStorage.setItem(WIDTH_KEY, String(clamped))
    setWidth(clamped)
  }
  return [width, resize] as const
}
```

### Conventions

- Two-space indent, single quotes, no semicolons. Run
  `pnpm exec biome check --write <file>` on each file you touch.
- UI copy uses the glossary words capitalised: "Focus Mode", "Recording",
  "Console Entry".
- Design rules enforced by a test (`scripts/design-rules.test.ts`): no
  `rounded-*`, no shadows, no raw hex colours in class names. Use the existing
  `Button` from `./ui/button` (variants: `primary`, `destructive`, `outline`,
  `ghost`, `icon`). A view has at most one filled (`primary`) button, so the
  new button below is `outline`.
- Tests: `@testing-library/react`, find things by role and name, never wait
  real time.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| One test file | `pnpm exec vitest run src/sidepanel/App.test.tsx` | all pass |
| Typecheck | `pnpm typecheck` | exit 0 |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/App.tsx` (only the two spots quoted above)
- `src/sidepanel/SettingsPage.tsx`
- `src/sidepanel/SidebarResizeHandle.tsx`
- `src/sidepanel/App.test.tsx`, `src/sidepanel/App.console.test.tsx`,
  `src/sidepanel/App.settings.test.tsx`, `src/sidepanel/App.sidebar.test.tsx`
  (add tests)

**Out of scope**:
- `src/sidepanel/index.css` and any colour token.
- Styling toasts with the panel's own colour tokens — deferred; this plan only
  makes them follow light/dark.
- The drag behaviour of the resize handle.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, no PR, no push unless your operator says so.
- Conventional Commits are enforced by a hook. One commit per step, e.g.
  `fix(ui): toasts follow the panel theme`.
- A post-commit hook bumps `package.json`'s version and amends the commit.
  Expected; leave it.

## Steps

### Step 1: Toasts follow the theme

In `App.tsx:634` add `theme={theme.dark ? 'dark' : 'light'}` to `<Toaster>`.

Test, in `src/sidepanel/App.test.tsx` next to the existing theme tests
(`toast` and `act` are already imported there):

```tsx
test('toasts follow the dark theme', async () => {
  localStorage.setItem('tracer:theme', 'dark')
  render(<App tabId={3} />)
  act(() => void toast('hello'))
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-sonner-toaster]')?.getAttribute('data-sonner-theme'),
    ).toBe('dark'),
  )
})
```

**Verify**: `pnpm exec vitest run src/sidepanel/App.test.tsx` → all pass.

### Step 2: The Console error dot has a description

In `App.tsx`, on the Console `<Button>` add:

```tsx
              aria-describedby={errorCount > 0 ? 'console-errors' : undefined}
```

and directly after the closing `</Tooltip>` of the Console button add:

```tsx
          <span id="console-errors" hidden>
            {plural(errorCount, 'error')}
          </span>
```

Test, in `src/sidepanel/App.console.test.tsx`: find an existing test there
that makes the error dot appear (search the file for `error`), copy its setup,
and assert
`screen.getByRole('button', { name: 'Console' }).getAttribute('aria-describedby')`
is `'console-errors'` and
`document.getElementById('console-errors')?.textContent` is `'1 error'` (or
the count your setup produces).

**Verify**: `pnpm exec vitest run src/sidepanel/App.console.test.tsx` → all pass.

### Step 3: Settings offers to grant Focus Mode's permission again

In `SettingsPage.tsx`:

- import `usePermission` from `./usePermission` and `Button` from `./ui/button`.
- In `SettingsPage`, add
  `const permitted = usePermission(FOCUS_MODE_PERMISSIONS, true)`
  (initial `true` so the notice does not flash before the first check).
- Just above the existing `{denied && (…)}` block add:

```tsx
        {settings?.focusMode && !permitted && (
          <div role="alert" className="mt-2 flex items-center gap-2 border border-destructive p-3">
            <p className="flex-1">
              Focus Mode is on but Chrome no longer allows it, so it won't engage.
            </p>
            <Button
              variant="outline"
              // Requested inside the click: Chrome only prompts in a user gesture.
              onClick={() => void chrome.permissions.request(FOCUS_MODE_PERMISSIONS).catch(() => false)}
            >
              Grant permission
            </Button>
          </div>
        )}
```

Tests, in `src/sidepanel/App.settings.test.tsx`. That file's fake Chrome is
`fake`; `fake.chrome.permissions.contains` and `.request` are `vi.fn`s that
resolve `true` by default, and `fake.chrome.permissions.onAdded` is a fake
event with `.dispatch(...)`. Look at the existing test
`'denying the permissions explains why and leaves Focus Mode off'` for how the
file opens Settings and stubs permissions. Add:

1. Focus Mode stored on (`recordingSettings: { focusMode: true }` in
   `chrome.storage.local`, the same way the existing tests store settings) and
   `contains` resolving `false` → Settings shows a button named
   "Grant permission".
2. Clicking it calls `chrome.permissions.request` with
   `{ permissions: ['management', 'contentSettings'] }`.
3. With `contains` resolving `true`, there is no "Grant permission" button
   (`screen.queryByRole('button', { name: 'Grant permission' })` is `null`
   after the Settings view has rendered).

**Verify**: `pnpm exec vitest run src/sidepanel/App.settings.test.tsx` → all pass.

### Step 4: The sidebar width follows panel resizes

In `SidebarResizeHandle.tsx`, change `useSidebarWidth` so it re-renders on a
window `resize` and returns the clamped width (the stored value is left alone,
so widening the panel again restores the user's width):

```ts
import { useEffect, useState } from 'react'
...
export function useSidebarWidth() {
  const [width, setWidth] = useState(() => Number(localStorage.getItem(WIDTH_KEY)) || DEFAULT)
  // The limit depends on the panel width, so a resize re-clamps what is shown.
  const [, rerender] = useState(0)
  useEffect(() => {
    const onResize = () => rerender((n) => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const resize = (next: number) => {
    const clamped = clamp(next)
    localStorage.setItem(WIDTH_KEY, String(clamped))
    setWidth(clamped)
  }
  return [clamp(width), resize] as const
}
```

Test, in `src/sidepanel/App.sidebar.test.tsx`. Find the existing test that
drags the handle (search for `mouseDown(handle()`), and reuse its setup for a
wide, docked sidebar. Add a test: set `localStorage` key
`tracer:sidebar-width` to `'500'` and `window.innerWidth = 1200` before
rendering wide; assert the `complementary` (aside) element's `style.width` is
`'500px'`; then `window.innerWidth = 620`,
`act(() => void window.dispatchEvent(new Event('resize')))`, and assert it is
`'348px'` (620 − 272). Restore `window.innerWidth` to its original value at the
end of the test.

**Verify**: `pnpm exec vitest run src/sidepanel/App.sidebar.test.tsx` → all pass.

### Step 5: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

One or more new tests per step, listed in each step. Structural pattern: the
neighbouring tests in each named file.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "theme={theme.dark" src/sidepanel/App.tsx` → 1 match
- [ ] `grep -n "console-errors" src/sidepanel/App.tsx` → 2 matches
- [ ] `grep -n "Grant permission" src/sidepanel/SettingsPage.tsx` → 1 match
- [ ] `grep -n "addEventListener('resize'" src/sidepanel/SidebarResizeHandle.tsx` → 1 match
- [ ] Only in-scope files changed (`git status`), plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code.
- `[data-sonner-toaster]` does not exist in the DOM after a toast in the test
  (Sonner's markup differs from what this plan assumes). Report what the DOM
  shows.
- An existing test fails after a step and the fix is not a one-line
  adjustment to that test's expectation.

## Maintenance notes

- Sonner's dark theme uses its own near-black, not the panel's
  `--surface-container-high`. Pointing toasts at the panel tokens is a
  follow-up, not done here.
- If Focus Mode ever gains a third permission, the notice needs no change: it
  reads `FOCUS_MODE_PERMISSIONS`.
