# Plan 009: Each stored request is detected and decoded once, not on every render

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/domain/vendors.ts src/domain/history-search.ts src/domain/history.ts src/sidepanel/RequestDetails.tsx`
> If any changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding; on a mismatch, treat it
> as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: perf
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome side-panel extension that lists captured network requests
and decodes analytics payloads (GA4, Adobe). To show the list, the panel must
know each request's Vendor and its decoded Events. Today that work is redone
for every request on every render of the root component, three to five times
per request:

- the kind filter chips detect the Vendor of every request;
- the search decodes every request on every keystroke;
- grouping detects the Vendor of every request again for its counts;
- every list row decodes its request again for its title.

The root component re-renders on every Console message from the page, every
in-flight update, every search keystroke and every mouse move while dragging
the sidebar. With a history of a few thousand requests the panel lags, and
the cost grows with the size of the history rather than with what changed.

Stored requests are never mutated, so the result can be cached per request
object.

## Current state

### `src/domain/vendors.ts:1-32`

```ts
import { adobeVendor } from './adobe'
import { type CapturedRequest, isJsonDocument, requestPayload } from './captured-request'
import { ga4Vendor } from './ga4'
import { splitHits } from './hit'
import type { Vendor } from './vendor'

/** Detection runs in this order (SOURCE.md §7). */
export const VENDORS: Vendor[] = [ga4Vendor, adobeVendor]
...
/** The Vendor of a Captured Request; a Manual Paste falls back to its keys (SOURCE.md §7.4). */
export function requestVendor(request: CapturedRequest) {
  const pasted = request.source === 'manual'
  return detectVendor(
    pasted && !request.url ? undefined : request.url,
    requestPayload(request),
    pasted,
  )
}
```

`Vendor` (in `src/domain/vendor.ts`) has `decode(payload: string): DecodedEvent[]`,
`shortName`, `displayName`, `id`. `DecodedEvent` is exported from the same
file.

### The hot callers

`src/domain/history-search.ts:7-22`:

```ts
/** A filter chip's kind: a Vendor's short name, or API for an API Call. */
export const requestKind = (request: CapturedRequest) => requestVendor(request)?.shortName ?? 'API'
...
/** The text a search matches against, lower-cased. */
function searchText(request: CapturedRequest): string {
  const vendor = requestVendor(request)
  const events = vendor?.decode(requestPayload(request)) ?? []
  const page = request.page && new URL(request.page.url)
```

`src/domain/history.ts:70-74` (inside `groupHistory`):

```ts
    if (section.visit && !isSnapshotItem(request)) {
      if (requestVendor(request)) section.visit.analytics++
      else section.visit.api++
    }
```

`src/sidepanel/RequestDetails.tsx:183-190`:

```tsx
/** The request's Payload, Vendor and decoded events, shared by the details card and the sidebar. */
export function describeRequest(request: CapturedRequest) {
  const payload = requestPayload(request)
  const vendor = requestVendor(request)
  const events = vendor?.decode(payload) ?? []
  const named = requestTitle(request, events)
  return { payload, vendor, events, title: named ?? 'Pasted payload', untitled: !named }
}
```

`describeRequest` is called by every list row
(`src/sidepanel/HistorySidebar.tsx:226`), by the sidebar header and by the
details view.

### Callers that must NOT change

`requestVendor` is also used by `src/domain/analytics-export.ts`,
`src/domain/timeline-export.ts` and `src/domain/manual-paste.ts`. Those run
once per export or paste, and `manual-paste.ts` calls it on a request it is
still building. Leave `requestVendor` itself uncached and leave those three
files alone.

### Conventions

- `src/domain/` is pure TypeScript: no `chrome.*`, no imports from other
  `src/` folders.
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- One-line doc comment on each export; one-line "why" comments.
- Glossary words capitalised in comments: "Vendor", "Event", "Captured Request".

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Domain tests | `pnpm exec vitest run src/domain` | all pass |
| Panel tests | `pnpm exec vitest run src/sidepanel` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/domain/vendors.ts`
- `src/domain/vendors.test.ts`
- `src/domain/history-search.ts`
- `src/domain/history.ts` (the one `requestVendor` call quoted above)
- `src/sidepanel/RequestDetails.tsx` (`describeRequest` only)

**Out of scope**:
- `src/domain/analytics-export.ts`, `src/domain/timeline-export.ts`,
  `src/domain/manual-paste.ts`.
- `src/sidepanel/App.tsx` — wrapping its derivations in `useMemo` is a
  separate, later step (its grouping calls `Date.now()` for the "Today"
  label, which a memo would freeze).
- `src/sidepanel/DecodedPayloadView.tsx` — it decodes the one open request.
- List virtualisation.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, e.g. `perf(domain): decode each stored request once`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Check nobody mutates decoded Events

Run:

```sh
grep -rn "events\.\(sort\|reverse\|push\|splice\|pop\|shift\)(" src --include="*.ts" --include="*.tsx" | grep -v "\.test\."
```

**Verify**: no output. (If there is output, see STOP conditions.)

### Step 2: Write the failing test

In `src/domain/vendors.test.ts` add (import `decodeRequest` and the
`CapturedRequest` type):

```ts
const ga: CapturedRequest = {
  id: 'r1',
  tabId: 7,
  method: 'GET',
  url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view',
  query: 'v=2&en=page_view',
  sentAt: 1000,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
}

test('a request is decoded once: the same record gives the same result object', () => {
  const first = decodeRequest(ga)
  expect(first.vendor?.id).toBe('ga')
  expect(first.events[0]?.name).toBe('page_view')
  expect(decodeRequest(ga)).toBe(first)
  // A copy is a different record, decoded on its own.
  expect(decodeRequest({ ...ga })).not.toBe(first)
})

test('an API Call decodes to no Vendor and no Events', () => {
  const api = decodeRequest({ ...ga, url: 'https://example.com/api', query: '' })
  expect(api.vendor).toBeUndefined()
  expect(api.events).toEqual([])
})
```

**Verify**: `pnpm exec vitest run src/domain/vendors.test.ts` → fails to
compile/run because `decodeRequest` does not exist.

### Step 3: Add the cached function

In `src/domain/vendors.ts`, import `DecodedEvent` from `./vendor` and add
below `requestVendor`:

```ts
const decoded = new WeakMap<CapturedRequest, { vendor?: Vendor; events: DecodedEvent[] }>()

/** The request's Vendor and decoded Events, worked out once per record: stored records are never changed, and lists ask on every render. */
export function decodeRequest(request: CapturedRequest) {
  let result = decoded.get(request)
  if (!result) {
    const vendor = requestVendor(request)
    result = { vendor, events: vendor?.decode(requestPayload(request)) ?? [] }
    decoded.set(request, result)
  }
  return result
}
```

**Verify**: `pnpm exec vitest run src/domain/vendors.test.ts` → all pass.

### Step 4: Switch the four hot callers

- `history-search.ts`: `requestKind` becomes
  `decodeRequest(request).vendor?.shortName ?? 'API'`. In `searchText`,
  replace the two lines that compute `vendor` and `events` with
  `const { vendor, events } = decodeRequest(request)`. Fix the imports
  (`requestVendor` and possibly `requestPayload` are no longer used there).
- `history.ts`: `if (requestVendor(request))` becomes
  `if (decodeRequest(request).vendor)`. Fix the import.
- `RequestDetails.tsx`, `describeRequest`:
  ```tsx
  export function describeRequest(request: CapturedRequest) {
    const payload = requestPayload(request)
    const { vendor, events } = decodeRequest(request)
    const named = requestTitle(request, events)
    return { payload, vendor, events, title: named ?? 'Pasted payload', untitled: !named }
  }
  ```
  Fix the import (`requestVendor` → `decodeRequest`; keep `requestVendor`
  imported only if the file still uses it elsewhere).

**Verify**: `pnpm exec vitest run src/domain src/sidepanel` → all pass with no
test file changed other than `vendors.test.ts`.

### Step 5: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

Two new tests in `src/domain/vendors.test.ts` (Step 2). The existing search,
history and panel tests cover that results are unchanged.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "requestVendor" src/domain/history-search.ts src/domain/history.ts` → no matches
- [ ] `grep -n "decodeRequest" src/sidepanel/RequestDetails.tsx` → at least 2 matches (import + use)
- [ ] `grep -n "requestVendor" src/domain/analytics-export.ts src/domain/timeline-export.ts src/domain/manual-paste.ts` → still matches (unchanged files)
- [ ] Only in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code.
- Step 1 prints a line: some code mutates an `events` array, and a shared
  cached array would then be corrupted. Report the line; do not proceed.
- A test fails after Step 4 that passed before. Report it; the likely cause is
  a test that mutates a request object after first use.

## Maintenance notes

- The cache is keyed by object identity. Code that needs a changed request
  must create a new object (the code base already does: `{ ...request, page }`).
  Never mutate a `CapturedRequest` in place.
- In-flight rows are re-created on every render (`{ ...request, inFlight: true }`
  in `App.tsx`) and so always miss the cache. There are only a handful at a
  time; leave it.
- Follow-ups not done here: `useMemo` around the history derivation in
  `App.tsx`; a `Set` for pinned ids; `content-visibility: auto` on Page Visit
  sections.
