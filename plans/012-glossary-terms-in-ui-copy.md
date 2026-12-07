# Plan 012: UI copy capitalises the glossary terms

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/sidepanel`
> Other plans change files in this folder, so differences are expected. Find
> each string below by its text, not its line number. A string that no longer
> exists anywhere is a STOP condition.

## Status

- **Priority**: P3
- **Effort**: S
- **Risk**: LOW (text only; tests that look elements up by these strings must be updated in step)
- **Depends on**: none. Best run last among the UI plans, so it does not
  collide with them.
- **Category**: docs (UI copy)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer has a binding glossary (`GLOSSARY.md`), and its coding standards say:

> **Glossary words, capitalised, in UI copy.** "Snapshot", "Recording", "Page
> Visit", "Route": never "screenshot", never lower-case in labels or messages.

The glossary terms relevant here are **Recording**, **Snapshot**,
**Match Pattern**, **Custom Pattern** and **Hit**. Several labels and messages
in the side panel write them in lower case ("Delete recording",
"Match patterns", "3 snapshots").

**Decision recorded for this plan:** the original spec transcript
(`SOURCE.md`) writes "Match patterns", but `CODING_STANDARDS.md` and
`GLOSSARY.md` are the binding documents, so this plan uses "Match Patterns".
The maintainer was asked which spelling wins and gave no preference, so this
is the advisor's default; if they prefer the spec's spelling, revert only the
"Match Pattern" rows.

## Current state

Every string to change, with its replacement. Line numbers are at commit
`ad8b144` and are hints only.

| File | Current text | New text |
|---|---|---|
| `src/sidepanel/App.tsx` (~255) | `"Couldn't delete the recording"` | `"Couldn't delete the Recording"` |
| `src/sidepanel/App.tsx` (~412) | `<Tooltip label="Match patterns">` | `<Tooltip label="Match Patterns">` |
| `src/sidepanel/App.tsx` (~415) | `aria-label="Match patterns"` | `aria-label="Match Patterns"` |
| `src/sidepanel/App.tsx` (~667) | `Add a Match pattern to start capturing requests on this tab.` | `Add a Match Pattern to start capturing requests on this tab.` |
| `src/sidepanel/App.tsx` (~669) | `Open Match patterns` | `Open Match Patterns` |
| `src/sidepanel/SidebarHeader.tsx` (~110) | `Add a Match pattern` | `Add a Match Pattern` |
| `src/sidepanel/MatchPatternsPage.tsx` (~50) | `title="Match patterns"` | `title="Match Patterns"` |
| `src/sidepanel/MatchPatternsPage.tsx` (~59) | `aria-label="Custom pattern"` | `aria-label="Custom Pattern"` |
| `src/sidepanel/MatchPatternsPage.tsx` (~65) | `aria-label="Add pattern"` | `aria-label="Add Custom Pattern"` |
| `src/sidepanel/MatchPatternsPage.tsx` (~75) | `` aria-label={`Delete pattern ${pattern}`} `` | `` aria-label={`Delete Custom Pattern ${pattern}`} `` |
| `src/sidepanel/RecordingsPanel.tsx` (~106) | `the recording` (in "Couldn't start/stop the recording") | `the Recording` |
| `src/sidepanel/RecordingsPanel.tsx` (~118) | `aria-label="Search recordings"` | `aria-label="Search Recordings"` |
| `src/sidepanel/RecordingsPanel.tsx` (~119) | `` `Search ${recordings.length} recordings…` `` | `` `Search ${recordings.length} Recordings…` `` |
| `src/sidepanel/RecordingsPanel.tsx` (~231) | `plural(snapshots, 'snapshot')` | `plural(snapshots, 'Snapshot')` |
| `src/sidepanel/RecordingTimeline.tsx` (~13) | `for every active recording.` | `for every active Recording.` |
| `src/sidepanel/RecordingTimeline.tsx` (~47) | `All recordings` | `All Recordings` |
| `src/sidepanel/RecordingTimeline.tsx` (~58) | `'Stop recording before deleting it' : 'Delete recording'` | `'Stop the Recording before deleting it' : 'Delete Recording'` |
| `src/sidepanel/RecordingTimeline.tsx` (~62) | `aria-label="Delete recording"` | `aria-label="Delete Recording"` |
| `src/sidepanel/RecordingTimeline.tsx` (~78) | `Delete this recording and everything in it?` | `Delete this Recording and everything in it?` |
| `src/sidepanel/SnapshotView.tsx` (~37) | `its recording was deleted.` | `its Recording was deleted.` |
| `src/sidepanel/PasteDialog.tsx` (~67) | `Query string, hit URL, URL with body lines, or JSON` | `Query string, Hit URL, URL with body lines, or JSON` |

**Leave these alone** (they are not the glossary noun):

- `Stop recording` on the Stop button and `This tab is recording` — "recording"
  is a verb there.
- `Record journey`.
- The word "patterns" on its own ("matches your patterns", "N patterns").
- "request" / "requests" in counts.
- `ResponseView.tsx`: "Beacons don't wait for a response…" and "A beacon's
  response body…" — this means a `sendBeacon` request, not a Hit.
- Code identifiers, comments, test names, and anything outside
  `src/sidepanel`.

Tests find elements by these strings. Files known to contain them:
`src/sidepanel/App.test.tsx`, `App.sidebar.test.tsx`, `App.recordings.test.tsx`,
`App.timeline.test.tsx`, `App.pending-restore.test.tsx`,
`MatchPatternsPage.test.tsx`, `SidebarHeader.test.tsx`, and possibly
`App.snapshots.test.tsx`, `App.settings.test.tsx`, `App.export.test.tsx`.

### Conventions

- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>` on each changed file.
- Change strings only. No refactoring, no restructuring of JSX.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- The seven source files in the table above.
- `src/sidepanel/*.test.tsx` — only to update a string a test uses to find or
  assert on one of the changed labels.

**Out of scope**:
- `src/domain/**` (export file contents, the Recording name format).
- `GLOSSARY.md`, `SOURCE.md`, `DESIGN.md`, `CODING_STANDARDS.md`.
- Rewording any sentence beyond the capitalisation listed.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits. One commit:
  `fix(ui): capitalise Recording, Snapshot, Match Pattern and Hit in copy`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Change the source strings

Apply every row of the table. For each, search for the "Current text" in the
named file and replace it.

**Verify**:

```sh
grep -rnE "the recording|[0-9}] recordings…|All recordings|Delete recording|Search recordings|this recording|its recording|active recording\.|Match pattern[s ]|Match pattern<|Match pattern$|Custom pattern|\"Add pattern\"|Delete pattern |, 'snapshot'\)|hit URL" src/sidepanel --include="*.tsx" | grep -v "\.test\." | grep -vE "^[^:]+:[0-9]+:[[:space:]]*(//|/\*|\*)"
```

→ no output. (The last filter drops code comments, which this plan does not
change. Before Step 1 this command prints 21 lines, one per table row.)

### Step 2: Update the tests that used the old strings

Run `pnpm exec vitest run src/sidepanel`. For each failure, the cause should
be a lookup or assertion on an old label, for example
`getByRole('button', { name: 'Open Match patterns' })`. Update that string to
the new label. Change nothing else in a test.

A quick way to find them all:

```sh
grep -rnE "Match patterns|Match pattern'|Custom pattern|Add pattern|Delete pattern|All recordings|Delete recording|Search recordings|recordings…|the recording|this recording|snapshots?'|[0-9] snapshots?" src/sidepanel --include="*.test.tsx"
```

Review each hit: update it if it refers to a label changed in Step 1; leave it
if it is a test title (`test('…')`) or unrelated text.

**Verify**: `pnpm exec vitest run src/sidepanel` → all pass.

### Step 3: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

No new tests. Existing tests are updated to the new labels, which also proves
each label really changed.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] The Step 1 `grep` prints nothing
- [ ] `grep -rn "Stop recording" src/sidepanel/RecordingsPanel.tsx` → still 1 match (the verb was left alone)
- [ ] `git diff --stat` shows only files under `src/sidepanel`, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- A "Current text" string is not found in its file and not found elsewhere in
  `src/sidepanel` either.
- A test fails in Step 2 for a reason other than an old label (for example a
  layout or role assertion). Report it.
- A changed string also appears in `src/domain` or `src/storage` tests in a way
  that breaks them (for example `src/storage/match-patterns.test.ts`); report
  rather than editing outside `src/sidepanel`.

## Maintenance notes

- New UI copy: check the term against `GLOSSARY.md` and capitalise it.
- If the maintainer decides the spec's "Match patterns" spelling wins after
  all, revert only the Match Pattern / Custom Pattern rows and add that
  exception to `CODING_STANDARDS.md`.
