# Plan 006: The Timeline Export reads its Snapshots from storage, so none are silently missing

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel/App.tsx src/sidepanel/App.export.test.tsx`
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

Tracer is a Chrome side-panel extension. A Recording can be exported as a
"Timeline" HTML file that embeds its Snapshots (full-page images). Testers
hand this file over as sign-off evidence.

The export takes its Snapshots from a piece of React state that an effect
fills *after* the timeline opens. Until that read finishes the state is an
empty list, and if the read fails the error is only logged and the list stays
empty. An export in either situation writes a file with no Snapshots and
reports success.

## Current state

`src/sidepanel/App.tsx`.

The state and the effect that fills it (`:124-137`):

```tsx
  const [timelineSnapshots, setTimelineSnapshots] = useState<Snapshot[]>([])
  // `snapshots` changes on SNAPSHOT_SAVED and on delete, so the open timeline re-reads its own then.
  useEffect(() => {
    let current = true
    if (!snapshots.some(({ recordingId }) => recordingId === timelineId)) setTimelineSnapshots([])
    else if (timelineId)
      listSnapshots(timelineId).then(
        (read) => current && setTimelineSnapshots(read),
        (err) => console.error('reading the snapshots failed', err),
      )
    ...
```

The export (`:557-572`), inside the `<RecordingTimeline … />` element.
`timeline` is the open Recording:

```tsx
                        onExport={async ({ format, includeCredentials }) => {
                          const input = { recording: timeline, requests: timelineRows ?? [] }
                          const exporters: Record<ExportFormat, () => unknown> = {
                            timeline: () =>
                              exportTimeline({
                                ...input,
                                snapshots: timelineSnapshots.filter(
                                  ({ recordingId }) => recordingId === timeline.id,
                                ),
                                includeCredentials,
                              }),
                            'analytics-data': () => exportAnalyticsData(input),
                            'analytics-comparison': () => exportAnalyticsComparison(input),
                          }
                          await exporters[format]()
                        }}
```

`listSnapshots` is already imported in `App.tsx` from `../storage/db`:

```ts
/** A Recording's Snapshots, oldest first; malformed records are skipped. */
export async function listSnapshots(recordingId: string): Promise<Snapshot[]>
```

The export dialog already handles a rejected `onExport`: it shows
"Couldn't export the Recording." (`src/sidepanel/ExportDialog.tsx`, the
`catch` in `submit`). So a failed read needs no new UI.

Tests live in `src/sidepanel/App.export.test.tsx`. It stubs
`URL.createObjectURL` (line 30) to capture the exported file, and has a test
named `'a Snapshot PNG is embedded as base64 data'` (line 128).

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- Only the background writes IndexedDB, but tests may call `putSnapshot` etc.
  from `../storage/db` to set up data (existing tests do).
- Tests never wait real time.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Export tests | `pnpm exec vitest run src/sidepanel/App.export.test.tsx` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/sidepanel/App.tsx` (only the `timeline:` exporter quoted above)
- `src/sidepanel/App.export.test.tsx`

**Out of scope**:
- The `timelineSnapshots` state and its effect — the sidebar list still uses
  them.
- `src/sidepanel/ExportDialog.tsx`.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, e.g. `fix(export): the Timeline reads its Snapshots from storage`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Write the failing test

In `App.export.test.tsx`, read the test `'a Snapshot PNG is embedded as base64 data'`
to see how a Snapshot is stored and how the exported HTML is read back. Add a
test `'a Snapshot saved without a broadcast is still exported'`: same setup,
but store the Snapshot with `putSnapshot` *after* the timeline is open and do
**not** send a `SNAPSHOT_SAVED` message to the panel. Export the Timeline and
assert the file embeds the image exactly as the existing test asserts.

**Verify**: `pnpm exec vitest run src/sidepanel/App.export.test.tsx` → only the
new test fails.

### Step 2: Read the Snapshots at export time

Change the `timeline` exporter to:

```tsx
                            timeline: async () =>
                              exportTimeline({
                                ...input,
                                // Read here, not from panel state, so an export never misses a Snapshot (a failed read fails the export).
                                snapshots: await listSnapshots(timeline.id),
                                includeCredentials,
                              }),
```

**Verify**: `pnpm exec vitest run src/sidepanel/App.export.test.tsx` → all pass.

### Step 3: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

One new test (Step 1), modelled on `'a Snapshot PNG is embedded as base64 data'`.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "snapshots: await listSnapshots(timeline.id)" src/sidepanel/App.tsx` → 1 match
- [ ] The new test exists and passes
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- The export code quoted above is no longer in `App.tsx` (another plan may
  have moved it into `RecordingTimeline.tsx` or `ExportDialog.tsx`). Report
  where it lives now.
- The new test passes before Step 2. That means the test does not reproduce
  the bug; report the test rather than continuing.

## Maintenance notes

- If export orchestration later moves out of `App.tsx`, keep the rule: an
  Export reads saved records itself and never trusts panel state.
