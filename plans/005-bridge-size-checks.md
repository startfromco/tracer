# Plan 005: The bridge caps every field the page reports, and the background rejects unparseable URLs

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat ad8b144..HEAD -- src/domain/page-messages.ts src/domain/page-messages.test.ts`
> If either changed since this plan was written, compare the "Current state"
> excerpts against the live code before proceeding; on a mismatch, treat it
> as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: security (hardening; decision drift)
- **Planned at**: commit `ad8b144`, 2026-12-07

## Why this matters

Tracer is a Chrome extension that injects a "page-hook" script into the
monitored web page. The hook reports each request it sees to a "bridge"
content script, which relays it to the background service worker. The
project's decision record ADR-0002 says: "everything it [the page-hook]
reports is untrusted and size-checked before the background accepts it."

The code has drifted from that. The size check caps the bodies and a few
strings, but not `url`, `method`, the request headers or the response
headers. A hostile or broken page can therefore push arbitrarily large values
into the worker's memory and into IndexedDB. Separately, the background's
type guard accepts any string as `url`, and later code calls `new URL(url)`,
which throws inside the worker for a string that is not a URL.

## Current state

One file holds both checks: `src/domain/page-messages.ts`.

The message shape (`:23-35`):

```ts
export interface PageRequestObserved {
  type: 'PAGE_REQUEST_OBSERVED'
  hookId: string
  via: PageHookApi
  method: string
  url: string
  requestHeaders: Record<string, string>
  requestBody?: string
  sentAt: number
  sourceUrl: string
  response?: PageResponse
}
```

`PageResponse` (`:14-21`) has `status`, `statusText`,
`headers: Record<string, string>`, optional `body`, `bodyTruncated`.

The size check the bridge applies (`:78-96`):

```ts
const KB = 1024
export const RESPONSE_BODY_LIMIT = 100 * KB
export const REQUEST_BODY_LIMIT = 256 * KB

/** The §4.2 size limits the bridge applies before relaying. */
export function withinBridgeLimits(message: PageRequestObserved): boolean {
  const { hookId, requestBody, sourceUrl, response } = message
  return (
    maxLength(hookId, 64) &&
    (requestBody === undefined || maxLength(requestBody, REQUEST_BODY_LIMIT)) &&
    maxLength(sourceUrl, 8 * KB) &&
    (response === undefined ||
      (Number.isInteger(response.status) &&
        response.status >= 100 &&
        response.status <= 599 &&
        maxLength(response.statusText, KB) &&
        (response.body === undefined || maxLength(response.body, RESPONSE_BODY_LIMIT))))
  )
}
```

The helper (`:112`):

```ts
const maxLength = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
```

The background's type guard (`:130-147`):

```ts
/** Background guard on bridge messages; unknown keys are an error (#5). */
export function isPageRequestObserved(value: unknown): value is PageRequestObserved {
  if (!isRecord(value) || !onlyKeys(value, REQUEST_KEYS)) return false
  const { type, hookId, via, method, url, requestHeaders, requestBody, sentAt, sourceUrl } = value
  return (
    type === 'PAGE_REQUEST_OBSERVED' &&
    typeof hookId === 'string' &&
    CHANNELS.has(via as string) &&
    typeof method === 'string' &&
    typeof url === 'string' &&
    isStringRecord(requestHeaders) &&
    ...
```

Callers (do not change them): `src/page/start-bridge.ts:80` calls
`withinBridgeLimits`; `src/background/background.ts:478` calls
`isPageRequestObserved`.

Why the URL is always absolute: the page-hook resolves it before reporting
(`src/page/install-page-hook.ts:67`:
`const absolute = new URL(String(url), page.location.href).href`), so
requiring a parseable URL rejects nothing legitimate.

The test file `src/domain/page-messages.test.ts` has a factory at the top:

```ts
const observed = (overrides: Partial<PageRequestObserved> = {}): PageRequestObserved => ({
  type: 'PAGE_REQUEST_OBSERVED',
  hookId: 'h1',
  via: 'fetch',
  method: 'POST',
  url: 'https://a.com/g/collect',
  requestHeaders: { 'content-type': 'text/plain' },
  ...
```

### Conventions

- `src/domain/` is pure TypeScript: no `chrome.*`, no imports from other
  `src/` folders (a lint rule enforces the imports).
- Two-space indent, single quotes, no semicolons; run
  `pnpm exec biome check --write <file>`.
- Guards are hand-written; do not add a schema library.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| This file's tests | `pnpm exec vitest run src/domain/page-messages.test.ts` | all pass |
| Everything | `pnpm verify` | exit 0 |

## Scope

**In scope**:
- `src/domain/page-messages.ts`
- `src/domain/page-messages.test.ts`

**Out of scope**:
- `src/page/**` and `src/background/**` — callers stay as they are.
- `withinConsoleLimits` and `isConsoleObserved` in the same file.
- `src/domain/correlator.ts` — once the guard rejects unparseable URLs, its
  `new URL(url)` can no longer throw on page input.

## Git workflow

- Commit on the branch you were started on; this repo commits straight to
  `main` until its MVP. No branch, PR or push unless your operator says so.
- Conventional Commits, e.g. `fix(page): cap the URL, method and headers a page reports`.
- A post-commit hook bumps `package.json`'s version and amends. Expected.

## Steps

### Step 1: Write the failing tests

In `src/domain/page-messages.test.ts` add tests using the `observed()` factory:

1. `withinBridgeLimits` rejects a `url` longer than 8 KB:
   `observed({ url: `https://a.com/${'x'.repeat(8 * 1024)}` })` → `false`.
2. It rejects a `method` longer than 32 characters:
   `observed({ method: 'X'.repeat(33) })` → `false`.
3. It rejects more than 200 request headers (build an object with 201 keys).
4. It rejects a request header whose name plus value is longer than 8 KB.
5. It rejects response headers over the same two limits (use
   `observed({ response: { ...response, headers: … } })`; `response` is a
   constant at the top of the test file).
6. It still accepts `observed()` unchanged.
7. `isPageRequestObserved(observed({ url: 'not a url' }))` → `false`.
8. `isPageRequestObserved(observed())` → still `true`.

**Verify**: `pnpm exec vitest run src/domain/page-messages.test.ts` → tests 1–5
and 7 fail; 6 and 8 pass.

### Step 2: Add the caps

In `page-messages.ts`:

```ts
const MAX_HEADERS = 200

/** At most 200 headers, each name and value together within 8 KB. */
const headersWithinLimits = (headers: Record<string, string>) => {
  const entries = Object.entries(headers)
  return (
    entries.length <= MAX_HEADERS &&
    entries.every(([name, value]) => name.length + String(value).length <= 8 * KB)
  )
}
```

and extend `withinBridgeLimits`: destructure `url`, `method`, `requestHeaders`
too, and add to the `&&` chain:

```ts
    maxLength(url, 8 * KB) &&
    maxLength(method, 32) &&
    headersWithinLimits(requestHeaders) &&
```

and inside the `response` branch add `headersWithinLimits(response.headers) &&`.

The bridge runs this before the background's type guard, so `requestHeaders`
or `response.headers` might not be an object. Make `headersWithinLimits`
return `false` for anything that is not a plain object: start it with
`if (typeof headers !== 'object' || headers === null) return false`.

In `isPageRequestObserved`, replace `typeof url === 'string' &&` with
`typeof url === 'string' && URL.canParse(url) &&`.

**Verify**: `pnpm exec vitest run src/domain/page-messages.test.ts` → all pass.

### Step 3: Full gate

**Verify**: `pnpm verify` → exit 0.

## Test plan

The eight cases in Step 1, in `src/domain/page-messages.test.ts`, modelled on
the tests already in that file.

## Done criteria

- [ ] `pnpm verify` exits 0
- [ ] `grep -n "URL.canParse(url)" src/domain/page-messages.ts` → 1 match
- [ ] `grep -n "headersWithinLimits" src/domain/page-messages.ts` → 3 matches
- [ ] Only the two in-scope files changed, plus the hook's `package.json` bump and `plans/README.md`
- [ ] `plans/README.md` status row updated

## STOP conditions

- An excerpt in "Current state" does not match the live code.
- After Step 2, a test outside `page-messages.test.ts` fails (for example in
  `src/page/start-bridge.test.ts` or `src/background/background.test.ts`)
  because a fixture uses a non-URL string or oversized headers. Report the
  test and fixture; do not loosen the new checks.
- TypeScript reports that `URL.canParse` does not exist. Report it; do not add
  a polyfill.

## Maintenance notes

- A new field on `PageRequestObserved` needs a cap in `withinBridgeLimits` in
  the same commit; ADR-0002 requires it.
- The limits (8 KB URL, 32-character method, 200 headers) are generous on
  purpose; an over-limit request is dropped by the bridge, and the background
  still records it from `chrome.webRequest` without the page-only details.
