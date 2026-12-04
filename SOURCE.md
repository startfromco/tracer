# SOURCE — Tracer feature inventory

Transcribed from the 19 photos in `.requirements/` (`IMG_0041`–`IMG_0059`), which show *"Tracer — Feature Specification & Requirements Document"* (v0.22.0). Section numbers (§) match the source document so every line is traceable. Nothing here is a decision; it is what the source says. Items I could not read cleanly, and mismatches with the current repo, are listed at the end.

**Product:** Chrome extension (Manifest V3) for analytics QA, tag auditing and network payload inspection. Primary surface is a **tab-scoped Chrome Side Panel** (`chrome.sidePanel`). It intercepts requests that match user-configured URL substrings, decodes GA4/UA and Adobe Analytics payloads with per-vendor dictionaries, and shows all other matched traffic in a raw/JSON/key-value viewer.

---

## §1 Overview — headline capabilities

- Tab-scoped, zero-overhead capture: runs only for tabs with an open panel; closing the panel stops interception and unregisters content scripts when no tabs are monitored.
- Dual-channel capture: `chrome.webRequest` + MAIN/ISOLATED content scripts → `fetch`, `XMLHttpRequest`, Blob-backed `sendBeacon` bodies, real request/response headers (incl. `Cookie`/`Set-Cookie`), text response bodies.
- Real-time in-flight visibility (spinner, replaced in place on completion).
- Analytics payload decoding: vendor detection, URL decoding, JSON pretty-print, parameter categorisation, reading-order sections, batched multi-hit switching, persistent pinned keys, list/table views.
- Manual payload decoding: paste query string / full URL / batched body / JSON with no live traffic.
- Local IndexedDB history grouped by calendar date and Page Visit, with search, vendor/kind filter, entry pinning, keyboard stepping.
- Journey Recordings: user-started/stopped per tab, optional full-page Snapshots (`chrome.debugger`), optional Focus Mode, three offline export formats.
- Read-only Console viewer: `console.*`, uncaught exceptions, unhandled rejections for the monitored tab.

## §2 Domain glossary (the ubiquitous language)

| Term | Meaning |
|---|---|
| Captured Request | One observed request (any HTTP method) matching an active Match Pattern, or a manual paste. Has normalised Payload, parsed Events, Sent Time, URL, method, Vendor, derived label, Request Headers, Response. |
| Capture Channel | `webRequest` (service worker alone) or `pageHook` (joined with MAIN-world hook for fetch/XHR/sendBeacon bodies and fetch/XHR response bodies). |
| In-flight Request | Sent but not complete. Memory only (never IndexedDB). Spinner. Replaced in place under the same `id` on completion. |
| Vendor | `"ga"` (GA4/UA), `"adobe"` (Adobe Analytics), `"unknown"` (shown as API Call in raw view). |
| Analytics Request | Captured Request with recognised Vendor; badge `GA4` / `Adobe`. |
| API Call | Captured Request with Vendor `"unknown"`; badge `API`. |
| Match Pattern | User-configured, trimmed, non-empty plain substring. Case-sensitive `url.includes`. No wildcards/regex. |
| App | Named collection of Pattern Groups imported via JSON (`appName`). Only level with an on/off capture switch. |
| Pattern Group | Named set of Match Patterns in an App (unique name within App). |
| Payload | Normalised query string (GET/HEAD) or decoded body (non-GET/manual). Non-JSON with query + body → query prefixed onto each newline-separated body line. |
| Hit | One `&`-separated `key=value` string = one analytics event. Batched GA4 POST may carry several newline-separated Hits. |
| Event | Parsed Hit: event name + ordered decoded params (Common Parameter, Event Parameter, User Property, Unrecognized). |
| Sent Time | Epoch ms when request was *sent* (not saved). Orders History, Recording timelines, Page Visit items. |
| Route | Top-level page URL minus `#fragment`, except hash-routed apps (`#/…`, `#!/…`) where the fragment is part of it. |
| Page Path | Route without query string (pathname + hash-route path), used to label a Page Visit. |
| Page Visit | One continuous stay of a tab on a Page Path. Query-only changes and reloads stay in the same visit. Manual pastes group as `Pasted`. |
| Recording | User-started/stopped journey on one monitored tab, grouping matched Captured Requests and optional Snapshots. |
| Snapshot | Full-size PNG of the entire page at Recording Start and on every new Route when Record Snapshots is on. Falls back to visible area when blocked by another extension's frame. |
| Focus Mode | Optional Recording setting: disables other user-installed extensions (excl. allowlisted and policy-installed) and blocks website notifications while any Recording runs; restores when the last stops. |
| Pinned Key | A normalised `displayKey` pinned by the user to float to the top of all future payloads. |

## §3 Core architecture & UX

**§3.1 Single-surface rule (ADR-0005)**
- Everything (Request details, Match patterns, Settings, Console, Snapshot previews) renders in the side panel main pane.
- Never define `options_ui` / `options_page` / extra HTML entry points; never call `chrome.tabs.create`, `chrome.windows.create`, `chrome.runtime.openOptionsPage`, `window.open`.
- Allowed exits: user-initiated file downloads (sample pattern JSON, HTML/JSON exports); author credit link (`devvrat` → `https://devvrat.cc`, `target="_blank" rel="noopener noreferrer"`) in sidebar header.
- Back navigation: every secondary main-pane view (Console, Match patterns, Settings, Snapshot) shows a top-left ghost `ChevronLeft` button (`size-7`, tooltip "Back to request details").

**§3.2 Layout & navigation chrome**
- Sticky left vertical rail (`w-8`, 32px). Top: sidebar expand/collapse toggle (tooltips "Hide captured requests" / "Show captured requests"). Bottom: Console (`Terminal`, red square dot when `errorCount > 0` and Console not open; tooltip "Console" / "Console · N error(s)"), Match patterns (`Filter`, `aria-pressed`), Settings (`Settings2`, `aria-pressed`), Theme toggle (`Sun`/`Moon`).
- Responsive breakpoint 560px.
  - Wide (≥560): sidebar docks beside main pane, can be pinned open, user-resizable 200–640px, default 256px, reserving 272px for rail + main pane. Main padding 12px.
  - Narrow (<560): sidebar is a full-width overlay (`left-8`) covering the main pane. Pinning suppressed, pin button hidden. Selecting an entry, opening a Snapshot, pasting a payload, or opening Match patterns/Settings/Console closes the overlay. Main padding 8px.

**§3.3 Native-Chrome visual design system**
- Square geometry: all radii 0 (`--radius: 0`); square status indicators (`size-2`); opaque surfaces (no translucency / `backdrop-filter`).
- Colour: semantic CSS tokens (`src/index.css`), light + dark, single Google-Blue `primary`, semantic `destructive` red, syntax tokens `--code-string`, `--code-number`.
- Typography: system sans UI font (`font-sans`), mono (`font-mono`) for all wire/machine values, min text size 12px (`text-xs`), `tabular-nums` for counts/timestamps.
- Accessibility & motion: icon-only buttons have `aria-label`; toggles use `aria-pressed` / `aria-expanded` / `role="switch"`; Chrome's solid focus ring; respects `prefers-reduced-motion` (no layout/transform transitions, animations degrade to plain fades) and `prefers-contrast: more`; Sonner toasts at `bottom-right` with square corners.

## §4 Permissions, security & privacy

**§4.1 Manifest permissions**

| Permission | Type | Purpose |
|---|---|---|
| `webRequest` | Required | All methods, URLs, form/raw bodies, real request headers (`extraHeaders`), response status/headers on monitored tabs. |
| `host_permissions: ["<all_urls>"]` | Required | Lets `webRequest` and `scripting` operate on any site. |
| `scripting` | Required | Dynamically register/inject `page-hook.ts` (MAIN) and `bridge.ts` (ISOLATED) only while ≥1 panel is open. |
| `storage` | Required | Match Patterns, Recording settings, Focus Mode recovery (`storage.local`); Page Visit history (`storage.session`). |
| `sidePanel` | Required | Hosts the tab-scoped inspector UI. |
| `tabs` | Required | `tabs.get` for originating URLs, start/stop monitoring messages, `tabs.captureVisibleTab` fallback. |
| `debugger` | Required | `Page.captureScreenshot` full-page Snapshots (MV3 forbids it as optional). Attached only when a Recording starts with Record Snapshots on. |
| `management` | Optional | Requested on demand for Focus Mode; lists/disables/re-enables extensions. |
| `contentSettings` | Optional | Requested on demand for Focus Mode; blocks/restores website notifications (`<all_urls>`). |

**§4.2 Security boundaries**
- `bridge.ts` opens a private `MessageChannel` with `page-hook.ts` only on confirmed monitored tabs; ignores re-init once connected.
- Untrusted page data validated and size-bounded by `bridge.ts` before relaying: `hookId ≤ 64` chars, request body ≤ 256 KB, response body ≤ 100 KB, HTTP status 100–599, `statusText ≤ 1024`, console text ≤ 32 KB (clipped to 16 KB in `page-hook.ts`), max 20 console args, `sourceUrl ≤ 8 KB`. Route URLs and console `pageUrl` read from `location.href` in the ISOLATED world, not MAIN-world strings.
- Sender verification: background command listeners (`START_RECORDING`, `STOP_RECORDING`, `LIST_IN_FLIGHT`, console list/clear, port connections) verify `isExtensionPageSender(sender)` (same extension ID, not a content-script page).
- Local-only data: requests, headers (incl. `Cookie`/`Set-Cookie`), responses, Snapshots stored only in IndexedDB + `chrome.storage`. No telemetry or external network calls.
- Offline HTML export CSP: strict `<meta>` CSP (`default-src 'none'; img-src data:; style-src 'unsafe-inline'` for Timeline; `default-src 'none'; style-src 'unsafe-inline'` for Analytics Comparison), zero `<script>` tags, HTML-escape every interpolated value.

## §5 Tab-scoped monitoring & capture pipeline

**§5.1 Side panel lifecycle**
1. `onInstalled` / `onStartup`: panel disabled globally (`openPanelOnActionClick: false`, `enabled: false`).
2. Toolbar icon click synchronously enables + opens the panel for that tab, URL `index.html?tabId=<tabId>`.
3. On load, panel opens long-lived `chrome.runtime.connect` port `tracer:monitor:<tabId>` (`tab-monitor.ts`), sends `"ping"` keepalive every 20 s (below the 30 s MV3 idle timeout). Auto-reconnects if the service worker restarts.
4. While `monitoredTabs.size > 0`: attach `webRequest` listeners (`onBeforeRequest`, `onSendHeaders`, `onCompleted`, `onErrorOccurred`); dynamically register `page-hook` (MAIN, `document_start`, `allFrames`, `persistAcrossSessions:false`) and `bridge` (ISOLATED, same options) via `scripting.registerContentScripts`; retroactively inject into already-open documents via `scripting.executeScript` (silently failing on `chrome://` / Web Store); wake dormant bridges with `TAB_MONITORING_STARTED`.
5. On panel close (port disconnect): remove tab from `monitoredTabs`, send `TAB_MONITORING_STOPPED`, clear ephemeral console buffer, auto-stop any active Recording (releasing Focus Mode if no other tab is recording). At `monitoredTabs.size === 0` remove all `webRequest` listeners and dynamic content scripts.

**§5.2 Dual-channel capture**
- Channel 1 — `chrome.webRequest` (service worker): every HTTP method + resource type; `requestBody.formData` (as URL-encoded string) and `requestBody.raw` (UTF-8, capped 256 KB); request headers via `onSendHeaders` (`extraHeaders`, incl. `Cookie`); `statusCode`, `statusLine`, response headers via `onCompleted` (`extraHeaders`, incl. `Set-Cookie`), or error string via `onErrorOccurred`.
- Channel 2 — `page-hook.ts` (MAIN) + `bridge.ts` (ISOLATED): dormant until `bridge.ts` opens a `MessagePort` and supplies active Match Patterns (kept live via `matchPatterns.onChange`); unmatched requests never serialised or posted. Patches:
  - `navigator.sendBeacon(url, data)` (always POST, `via:"sendBeacon"`).
  - `window.fetch(input, init)`: clones `Request` body if needed, clones `Response` to read text body (skipped for `opaque` or non-text types), status/headers (`via:"fetch"`).
  - `XMLHttpRequest.prototype.{open,setRequestHeader,send}`: tracks method/URL/headers; reads text/JSON response body + headers on `loadend` when `status !== 0` (`via:"xhr"`).
  - Request body serialisation (`bodyToText`): string, `URLSearchParams`, `FormData` (files as `"[file]"`), `Blob`, `ArrayBuffer`, `ArrayBufferView`, `Document` (XMLSerializer), JSON fallback; `ReadableStream` left unconsumed.
  - Response body only for text-like content types (`!contentType || /json|javascript|^text\//i`), capped 100 KB (`bodyTruncated:true`).
  - Global symbol guard `Symbol.for("tag-payload-inspector.page-hook")` against double-patching; everything wrapped in try/catch so page requests never break.

**§5.3 Request correlation (`request-correlator.ts`, ADR-0002)**
- Joins `webRequest` + `pageHook` observations into one `ObservedRequest`. Match key `<tabId> <UPPERCASE_METHOD> <URL without #fragment>`; match to oldest unmatched exchange with same key; redirect hops reusing a `requestId` keep the original exchange.
- `sentAt` = earliest timestamp across channels.
- Body precedence (non-GET/HEAD): non-empty `pageHook` over `webRequest` (webRequest can't read Blob `sendBeacon`; GET/HEAD body always `undefined`).
- Header/response precedence: prefer `webRequest` headers/status/response headers; fall back to `pageHook` headers tagged `headersSource: "pageHook"` / `requestHeadersSource: "pageHook"`. Response body always from `pageHook`.
- Completion: release once `webRequest` settled AND any expected `pageHook` body arrived; 2,000 ms grace after `webRequest` settles; 10,000 ms hard timeout → `response.error = "No response observed before the capture timed out"`; 500 concurrent exchanges cap (oldest flushed early).

**§5.4 In-flight requests (ADR-0007)**
- Correlator calls `inFlight(observed)` with a stable UUID `id` as soon as either channel sees the request (and again on join). `capture-ingress.ts` checks active patterns, queueing per-request observations in arrival order so in-flight and completion never race.
- Matching in-flight requests: in-memory map in background (`inFlightRequests`), broadcast to all open panels, sent to newly opened panels via `LIST_IN_FLIGHT`.
- UI: animated spinner (`InFlightIndicator`), replaced in place under the same `id` on completion + persistence.
- Expiry: dropped if abandoned (pattern no longer matches or save fails) or not complete in 15,000 ms (`inFlightExpiryMs`). Never written to IndexedDB, excluded from all exports.

**§5.5 Payload normalisation (`captured-request.ts`)**
- JSON body (valid object/array via `parseJsonDocument`): kept intact (`raw = body.trim()`), never decoded by a vendor dictionary.
- Query + body merge: non-JSON with query and ≥1 newline-separated body lines → query prefixed to each line (`<query>&<line>`), for GA4 batches.
- Query-only requests use `url.search` without leading `?`.
- Empty payload: captured requests with no query and no body are still saved/displayed (empty manual pastes return `null`).

## §6 Match Patterns configuration
Reached via Match patterns rail button (`Filter`) or empty-state "Not capturing" links.

**§6.1 Matching semantics**: plain substring `url.includes(pattern)` (case-sensitive); no wildcards/regex; **no defaults** (fresh install captures nothing); first matching active pattern stored on the request as `matchedPattern`; active patterns de-duplicated across Custom patterns and enabled Apps (a pattern in a disabled App and in Custom/enabled App stays active).

**§6.2 Custom patterns**: added one at a time via input (`placeholder="e.g. api.example.com/track"`, Enter or `+`); auto-trimmed; blank/duplicate ignored; active until removed via hover/focus-revealed delete (`Trash2`).

**§6.3 Uploaded Apps & Pattern Groups**
- File picker accepting `.json,application/json`. "Sample" opens `SampleFormatDialog` (all validation rules) with Download sample (`tracer-match-patterns.sample.json`).
- `parsePatternUpload` rules: max 100 KB (102,400 bytes UTF-8); plain JSON only; root = single App object or non-empty array of Apps; App requires `appName` (non-blank, unique in file) and `matchers` (non-empty array of Pattern Groups); Pattern Group requires `name` (non-blank, unique within App) and `matchers` (non-empty array of non-blank strings, de-duplicated in group); unknown keys rejected; all-or-nothing, errors listed with exact JSON paths in inline `role="alert"` box.
- Replacing existing Apps: same-`appName` upload shows inline banner "Replace <names>? Each App's on/off state is kept." (Cancel / Replace); replace in place preserving `enabled`; new Apps start enabled.
- Managing Apps: header shows total active pattern count (`N active`); each App row is a collapsible item with name, pattern count, on/off `Switch`, hover-revealed delete (swaps inline to Cancel + destructive Delete); disabled Apps muted name and groups at `opacity-50`; in-App search when >8 patterns (`FILTER_THRESHOLD = 8`) filtering by group name (keeping all patterns in matching groups) or pattern substring, with `visible of total`; groups start open when App has ≤12 patterns, collapsed when >12 (`COLLAPSE_GROUPS_THRESHOLD = 12`), force-open while filtering.
- Storage: `chrome.storage.local` key `matchPatternConfig` (ADR-0003). Legacy migration: flat string array from `chrome.storage.sync` key `matchPatterns` → `custom` on first load, then legacy key removed.

## §7 Analytics vendor detection & payload decoding
Detection runs in registry order `VENDORS = [gaVendor, adobeVendor]`.

**§7.1 GA4 / Universal Analytics** (`id:"ga"`, display "GA4", short "GA4")
- Detection: URL pathname contains `/g/collect`, `/mp/collect`, `/r/collect`, or `/j/collect` (any host, incl. first-party server-side GTM proxies); OR contains a bare `/collect` on a Google host (`google-analytics.com`, `analytics.google.com`), since other tools (e.g. Microsoft Clarity) also post to `/collect`; OR first hit payload has `v=2` or `v=1` AND `tid` matching `/^(G|UA|GT)-/i`.
- Classification: **Common** — 38 curated keys with friendly labels (`v, tid, gtm, _p, cid, uid, sid, sct, seg, _s, dl, dt, dr, ul, sr, vp, en, cu, _et, _fv, _nsi, _ss, ir, tt, gclid, dbg, uaa, uab, uafvl, uam, uamb, uap, uapv, uaw, gcs, gcd, npa, dma, dma_cps`) ⚠ list as read has 39 tokens vs "38" stated; **Event Param** — `ep.` (string) / `epn.` (number), prefix stripped in `displayKey`; **User Property** — `up.` / `upn.`, prefix stripped; **Unrecognized** — everything else as-is.
- Event name = value of `en` (or "Unknown event").
- Reading order (`GA4_PARAM_SECTIONS`): 1 Event (`en`, `cu`, product item keys `/^pr\d+$/`, all event-params); 2 User properties; 3 Unrecognized; 4 Common (plumbing:true — collapsed by default in List view, muted in Table view).

**§7.2 Adobe Analytics** (`id:"adobe"`, display "Adobe Analytics", short "Adobe")
- Detection: hostname is/ends with `.omtrdc.net` or `.2o7.net`; OR pathname contains `/b/ss/`; OR first hit contains `AQB` OR both `pageName` and `ns` (first-party CNAME endpoints).
- Classification: **Common** — 43 curated keys (`AQB, AQE, ndh, ce, ns, rsid, cl, g, pageURL, pageName, pageType, server, ch, c, cc, t, s, bw, bh, j, v, k, mid, aid, vid, vidn, events, purchaseID, products, pe, pev1, pev2, pev3, xact, vmk, vvp, pf, fid, mcorgid, aamlh, aamb, lrt, sdid, ts, r`); **Event Param** — `c1–c999` → `prop1–prop999`; `l1–l999` → `list1–list999`; **User Property** — `v1–v999` → `eVar1–eVar999`; `h1–h99` → `hier1–hier99`; **Unrecognized** — as-is.
- Event name: `pageName`, else first comma-delimited entry of `events`, else `pev1`, else "Unknown event".
- Reading order (`ADOBE_PARAM_SECTIONS`): 1 Event (`pageName, pe, pev1, pev2, pev3, events, products, purchaseID, xact, cc, ch, pageType, server`, + all event-params `prop*`, `list*`); 2 User properties (`eVar*`, `hier*`); 3 Unrecognized; 4 Common (plumbing:true).

**§7.3 Value decoding & type detection (`hit.ts`)**: `safeDecode` (`%XX` decode, `+` → space, falls back to raw on malformed encoding); `detectValueType`: boolean (`"true"`/`"false"`), number (finite numeric strings), json (`{…}`/`[…]` that parses → 2-space `prettyValue`).

**§7.4 Manual-paste key-based fallback (`detectVendorByKeys`)**: when a paste lacks a recognisable URL or shape marker (`v`+`tid` or `AQB`), score each Vendor on the first hit's distinct keys; a Vendor qualifies if its dictionary recognises ≥2 distinct keys AND ≥ half of the hit's distinct keys (`known >= 2 && known*2 >= keys.size`); highest count wins; ties → registry order (GA4 primary per ADR-0001); non-qualifying text stays `"unknown"` and renders raw.

## §8 Request Details inspector (primary Card in main pane)

- **§8.1 Empty states:** no active patterns → "Tracer isn't capturing" with Open Match patterns (primary) + Paste payload (outline). Active patterns → "Waiting for a request" with Paste payload (primary).
- **§8.2 Heading & stepping:** title = first event name in mono (or `<firstEvent> +<N>` for batches, tooltip lists all event names); unrecognised URL requests show URL pathname; manual pastes with no URL/event show "Pasted payload" in sans-serif. Summary line `<Vendor or "API call"> · <N hits · M parameters | M parameters> · <Local time or "Pasted"> · <Page hostname>`. Previous (`K`) / Next (`J`) buttons in card header whenever the sidebar isn't docked beside the details (`!(isWide && isSidebarOpen)`), disabled at list boundaries.
- **§8.3 Metadata bar (captured requests only):** single line with method badge, truncated URL (focusable, full-URL tooltip), Copy URL. ≥35rem: `resourceType` outline badge + `matched "<pattern>"` secondary badge below. <35rem: badges + scrollable full-URL block fold behind a "More request info" chevron toggle (`aria-expanded`).
- **§8.4 Detail tabs:** manual pastes show Payload only (no tabs/metadata bar). Captured requests show DevTools-style underline tabs Payload / Headers / Response. Smart default (`defaultDetailSection`): unrecognised GET (API call) → Response; everything else → Payload; resets to the new request's default when selection changes.
- **§8.5 Decoded Analytics Payload view (`ParsedResult`)**
  - Batched Hits Switcher chips (`1. page_view`, `2. scroll`, …) when `events.length > 1`; resets to index 0 on request switch.
  - Toolbar: parameter filter input (case-insensitive substring over `key`, `displayKey`, `decodedValue`, `prettyValue`, dictionary `label`); view mode toggle List (`card`) / Table (`table`, default), persisted in `localStorage` `tag-payload-inspector:view-mode`; Copy All as JSON (2-space object keyed by `displayKey`, JSON-typed values embedded as real objects/arrays — `paramsToJson`).
  - Parameter pinning (`usePinnedKeys`): pin button pins `displayKey.toLowerCase()` in `localStorage` `tag-payload-inspector:pinned-keys`; pinned params float to a tinted Pinned section (List) or top highlighted rows (Table) across all future payloads.
  - List view (`ParamsCards`): dense rows grouped by Vendor `paramSections`; JSON values in scrollable `bg-muted <pre>`; plumbing (Common) sections start collapsed with count, expansion persisted per Vendor (`<vendorId>:<sectionId>`) in `localStorage` `tag-payload-inspector:expanded-sections`, force-open while a filter is active; hover/focus reveals Pin and Copy value buttons (always visible on touch; Pin stays visible when pinned).
  - Table view (`ParamsTable`): container-query responsive (`@container/params`): two-column `table-fixed` (40% Key+Label / 60% Value) at ≥35rem, Value stacked beneath Key+Label below 35rem; clicking Key header cycles `none` (vendor reading order) → `asc` → `desc` → `none`, pinned rows always on top; plumbing rows in `text-muted-foreground`; values clamp to 3 lines with focusable/hoverable full-value portal tooltip (dismiss `Esc`); hover/focus reveals floating Pin and Copy over the row's right edge.
- **§8.6 Raw Payload view (`RawPayloadView`)** — for `vendor === "unknown"` and JSON payloads: empty → "No payload was sent with this request."; valid JSON → `JsonCode` block (2-space pretty-print, syntax highlight: keys `text-primary`, strings `text-code-string`, numbers/booleans/null `text-code-number`) + Copy; key=value string (`raw.includes("=")`, not JSON) → "Parameters" header with Copy raw payload + `KeyValueList` (per-row Copy); anything else → raw `JsonCode` preformatted block + Copy.
- **§8.7 Headers tab:** Request headers (with count) and Response headers (with count) as `KeyValueList`; includes real browser headers (`Cookie`, `Set-Cookie`, …) from `webRequest extraHeaders`; `pageHook` fallback shows notice "Page-visible headers only; browser-managed and CORS-hidden headers are unavailable."; while in flight, Response headers show spinner + "Waiting for response…".
- **§8.8 Response tab (`ResponseView`):** in-flight → spinner + "Waiting for response…"; no response recorded → contextual message distinguishing beacons (`sendBeacon`/`ping`) from navigated-away requests; failed/timed out → destructive `Failed` badge + monospace error; completed → status badge (`default` 2xx, `secondary` 3xx, `destructive` 4xx/5xx) + HTTP reason phrase parsed from `statusLine`; body in `JsonCode` (fills available height) with Copy; truncated → "Truncated to the first 100 KB."; empty string → "Empty body."; `undefined` → resource-type-specific explanation (beacon, image pixel, non-text/no-cors fetch/XHR, other).

## §9 Manual payload paste
- Opened via Paste payload (`ClipboardPaste`) button in sidebar toolbar or empty state (`PayloadDialog`).
- Accepted inputs: bare query string (single or multi-line batched hits); full `http(s)://` hit URL (extracts query, preserves URL for vendor detection); full URL on line 1 followed by POST body lines (combines URL query with every body line, matching DevTools copy format); raw JSON or arbitrary text.
- Live preview (`PasteStatus`, `useDeferredValue` + `buildCapturedRequest`): announces "<Vendor> · N hit(s)", "JSON body, so it will be shown raw.", or "Not a GA4 or Adobe Analytics hit, so it will be shown raw."
- Submit: Decode button or Cmd+Enter (macOS) / Ctrl+Enter (Win/Linux). Saves to IndexedDB with `source:"manual"`, `method:"MANUAL"`, selects the new entry, closes/resets dialog.
- Errors: storage failures keep dialog open with `InlineError` + Retry.

## §10 Page visits & history sidebar

**§10.1 Page visit tracking (`page-tracker.ts`)**
- Background SW tracks top-level `navigate`, `load`, `pushState`, `popstate`, `hashchange` per tab.
- Keeps up to 200 landings per tab in `chrome.storage.session` (`page-tracker`) to survive SW restarts.
- Groups consecutive landings with same `origin + Page Path` (query changes/reloads) under the same `visitId`; returning to an earlier Page Path after another page starts a new Page Visit.
- Attributes every Captured Request (incl. iframe requests) and Snapshot to the top-level Page Visit active at its Sent Time / landing time.

**§10.2 Sidebar header & tabs**
- Capture lamp: square `size-2` indicator (`bg-primary` when active patterns exist, muted otherwise), focusable with tooltip "Capturing · last <event> at <HH:MM:SS>" / "Capturing · waiting for a matching request" / "Not capturing".
- Brand title "Tracer by devvrat".
- Pin/Unpin Sidebar button (wide mode only), persisted in `localStorage` `tag-payload-inspector:sidebar-pinned`; collapsing a pinned sidebar unpins it.
- "Not capturing" inline notice with quick link to Match patterns whenever no active patterns exist.
- Tabs: Requests and Recordings (red `Radio` icon on Recordings tab while a Recording is active on this tab).

**§10.3 Requests tab**
- All Captured Requests with `recordingId === undefined`, newest Sent Time first.
- Search bar across `label`, `requestTitle`, `url`, `method`, `matchedPattern`, `tabUrl`, `page.url`, Vendor `displayName`, all `events[].name`, Page Visit `path`/`hostname`; shows `visible of total` while filtering; `ArrowDown` in the field moves focus to the selected (or first) row.
- Actions: Paste payload; Clear history (disabled when empty) with inline confirm "Remove N request(s) from history? This can't be undone." — deletes only requests not in any Recording, broadcasts kept IDs to other panels, clears entry pins.
- Vendor/Kind filter chips (All, GA4, Adobe, API) appear automatically when more than one kind exists.
- Pinned section: hover-revealed pin icon floats entries to a Pinned section on top (`localStorage` `tag-payload-inspector:pinned-entries`).
- Date & Page Visit grouping: Today, Yesterday, then formatted calendar date; within each day, collapsible `PageVisitSection`s (open by default) showing Page Path (mono), start time, hostname, counts (`N analytics · M API`); each row shows title, auto-captured `Radio` icon (or `InFlightIndicator` spinner), time with seconds, `KindBadge`; hovering 400 ms (or `:focus-visible` immediately) opens a portal tooltip with full title, HTTP method, full URL; dismissed on `Esc`, scroll, or pointer leave.

**§10.4 Resizable sidebar (`RequestListLayer`)**: wide docked mode only; right-edge drag handle (`role="separator"`, `aria-orientation="vertical"`); range 200–640px (also clamped to `viewportWidth − 272px`), default 256px; persisted in `localStorage` `tag-payload-inspector:sidebar-width`; double-click or `Enter` resets to 256px; keyboard `ArrowLeft/Right` ±16px, `Shift+Arrow` ±32px, `Home` min, `End` max.

## §11 Recordings, Snapshots & Focus Mode

**§11.1 Recording lifecycle (`recorder.ts`)**
- Scope: at most one active Recording per monitored tab.
- Blocked pages: no URL, non-`http:`/`https:` protocols (`chrome://`, `file://`, `about:`, …), Chrome Web Store (`chromewebstore.google.com`, `chrome.google.com/webstore*`) — Start button disabled with explanatory tooltip.
- Naming: `<hostname> – <D Mon YYYY, HH:MM>` (e.g. `shop.example.com – 30 Oct 2026, 14:05`) from the tab's top-level URL at Start; never renamed.
- Request attribution: any matched Captured Request from the tab with `startedAt <= sentAt <= stoppedAt` is tagged `recordingId` (including requests sent just before Stop that complete afterwards).
- Auto-stop & crash recovery: closing the panel or the tab stops the Recording; if the MV3 SW restarts mid-Recording, `recordingsReady` resumes any open Recording whose tab still exists and waits 15,000 ms (`PANEL_RECONNECT_GRACE_MS`) for its panel to reconnect before stopping; Recordings whose tab is gone get `stoppedAt = workerStartedAt`.
- Deleting: disabled while active ("Stop recording before deleting it"); inline confirm (Cancel / destructive Delete); permanently deletes the Recording + all its Snapshots + all its Captured Requests from IndexedDB (`deleteRecording` in `src/lib/db.ts`).

**§11.2 Recordings tab UI (`RecordingsPanel`, `RecordButton`)**
- Record control: idle = "Record journey" (red dot) with tooltip explaining what will be saved per current Record Snapshots / Focus Mode settings; active = destructive "Stop recording" with live 1 s elapsed timer (`MM:SS`) and live captured-request count; start/stop failures show `InlineError` with Retry and Dismiss.
- Recording list: searchable (`filterRecordings`) across hostname, formatted start date, Snapshot URLs, and any of the Recording's Captured Requests; grouped by day (Today, Yesterday, dates) with sticky day headers; each row shows start time (`HH:MM`), active `Radio` icon, hostname, duration (or "Recording…"), request count, snapshot count.
- Recording timeline: opens on click (or automatically on Start); header has "All recordings" back button, hostname, start timestamp & duration, Export as HTML button, Delete recording button; amber/muted warning if Snapshots became unavailable mid-recording, explaining `snapshotsUnavailableCause` (user cancelled infobar, DevTools/another debugger attached, restricted page, Chrome error) and confirming requests are still recorded; all Captured Requests and Snapshots interleaved chronologically (oldest first) in collapsible `PageVisitSection`s with relative offsets (`+00:12.3`, `+1:02:03.4`).

**§11.3 Page Snapshots (ADR-0004)**
- Opt-in; off by default; controlled by Record Snapshots in Settings (read at Recording Start).
- Mechanism: attach `chrome.debugger` (protocol 1.3), `Page.captureScreenshot` (`format:"png"`, `quality:100`, `fromSurface:true`, `captureBeyondViewport:true`), PNG dimensions read from IHDR header.
- Triggering: at Recording Start and on every top-level `load` or Route-changing `pushState`/`popstate`/`hashchange` (within 60,000 ms clock-skew tolerance). `SnapshotScheduler` waits for 0 in-flight network requests for 500 ms (`quietMs`), capped at 5,000 ms max wait (`maxWaitMs`, e.g. long-polling pages); a newer Route replaces any pending shot.
- Resilience: retry attach with delays `[250, 500, 750]` ms when Chrome transiently refuses (e.g. password-manager overlay); on `chrome.debugger.onDetach`, `reason === "canceled_by_user"` disables Snapshots for the rest of the Recording, otherwise wait 500 ms (`REATTACH_DELAY_MS`) and re-attach (renderer swaps/navigations); visible-area fallback via `chrome.tabs.captureVisibleTab` (tab must be active) when another extension's frame blocks full-page capture (`chrome-extension://` URL of a different extension), tagging the Snapshot `visibleAreaOnly: true`.
- In-panel Snapshot viewer (`SnapshotView`): full-width PNG in main pane; back button, relative offset, Recording name, "Visible area only" badge (with tooltip), truncated URL with tooltip, Copy URL; handles loading, missing (deleted Recording), and load-error (Retry) states; revokes blob object URLs on unmount.

**§11.4 Focus Mode (ADR-0006)**
- Opt-in; off by default; toggled in Settings.
- Turning it on requests optional `management` + `contentSettings` via `chrome.permissions.request`; if denied shows inline alert and leaves Focus Mode off.
- Exclusions: when enabled, Settings lists all currently-enabled, disableable user extensions (alphabetical) with checkboxes under "Keep enabled during Focus Mode" (`focusModeExcludedExtensionIds`).
- Behaviour during Recording: engages on first Recording start, stays engaged across overlapping Recordings, releases when the last stops; blocks website notifications globally (`chrome.contentSettings.notifications.set({ primaryPattern:"<all_urls>", setting:"block" })`); disables every enabled `type === "extension"` with `mayDisable === true` except Tracer and user-excluded IDs (policy-installed `mayDisable === false` untouched).
- Crash safety: persist `FocusModeState` (`disabledExtensionIds`, `notificationsBlocked`) to `chrome.storage.local` (`focusMode`) *before* each change; on SW/browser restart `syncFocusMode()` restores anything left behind if no Recording survived.
- Feedback: on Recording Start a Sonner toast summarises how many extensions were turned off and whether notifications were blocked (or `toast.warning` listing problems).

## §12 Recording exports
Opened via Export (`Download`) button on a Recording timeline (`ExportDialog`). In-flight Requests excluded from all exports.

- **§12.1 Filenames:** `tracer-<sanitized-host>-<YYYY-MM-DD>-<HHMM>.html` (Timeline); `…-analytics.html` (Analytics Comparison); `…-analytics.json` (Analytics Data).
- **§12.2 Timeline export (offline HTML):** self-contained single file, zero JS, strict CSP, light/dark (`prefers-color-scheme`) + high-contrast styles matching the extension. Contents: recording header (hostname, start time, duration, request count, snapshot count, export timestamp, credential-redaction notice); all Captured Requests + Snapshots in `<details open>` Page Visit sections; Snapshots embedded as `data:image/png;base64,…` (with "Visible area only" badge where applicable); each Request is a `<details>` with offset, kind badge, method, label, status badge, metadata (URL, Matched pattern, Observed via, Page, Sent), and expandable Payload (open by default, honouring pinned keys and Vendor reading order), Headers, Response. **Credential redaction** ("Include credentials" switch, off by default): when off, any Request/Response header whose name matches `/cookie|auth|token|api[-_]?key|secret|csrf|xsrf|session/i` has value replaced with `[hidden]`.
- **§12.3 Analytics Comparison export — Adobe only (offline HTML):** self-contained, zero JS (filters/toggles are pure CSS via hidden radio/checkbox inputs), strict CSP. Compares all Adobe hits in the Recording side by side in chronological columns (empty-state card if no Adobe hits; explicitly notes GA comparison not yet supported). Per-report-suite diffing: report suite(s) from `/b/ss/<rsid[,rsid]>/` or `rsid` param (lower-cased, sorted); each hit compared to previous hit of the same suite (first hit per suite or unknown suite = `Baseline`). Cell states: `Baseline`, `Same`, `+ Added`, `~ Changed` (struck-through `was: <previous>`, truncated 40 chars with full hover tooltip), `− Removed` (`Not sent` + `was:`), `Not sent` (`—`). Smart value comparison: decoded strings compare literally; valid JSON compares ignoring object-key order while preserving array order and types; values >80 chars or multi-line collapse into expandable `<details>`. Row organisation: pinned keys (from `localStorage`) on top with a `Pinned` tag, visible under every category filter; remaining rows alphabetical by `displayKey` with sidebar radio filters All / eVar (`v<N>`) / prop (`c<N>`) / Others (each with row count); collapsible Hit details row at top (Event name, Suite, Host if multiple) highlighting changes from previous column; column headers show `#N`, Page Path (with `New page` badge on page transitions), timestamp, offset, batch position (`hit X of Y`), diff tally (`vs #M · +A ~C −R`).
- **§12.4 Analytics Data export (JSON, ADR-0008):** pretty-printed JSON (`format:"tracer.analytics"`, `version:1`) with every GA4 + Adobe Event grouped by Page Visit. Top-level: `format, version, exportedAt` (ISO-8601), `recording {hostname, startedAt, stoppedAt, durationMs}`, `pages[]`. Page: `path|null, url|null, host|null, firstEventAt` (ISO-8601), `events[]`. Event: `name, vendor ("ga"|"adobe"), timestamp` (ISO-8601), `offsetMs, pagePath`, optional `batch {index,size}` (when `events.length > 1`), `properties`. GA4 groups: `params` (common), `eventParams`, `userProperties`, `other`. Adobe groups: `eVars` (`v<N>`), `props` (`c<N>`), `other`. Values starting `{`/`[` that parse as JSON are emitted as parsed objects/arrays; numeric/boolean strings (`"001"`, `"true"`) stay strings; repeated keys emit arrays; colliding `displayKey`s disambiguate with raw wire keys.

## §13 Read-only Console view (`ConsolePage.tsx`, rail Terminal button)

**§13.1 Capture scope & serialisation (`page-hook.ts` + `bridge.ts`)**
- Captures across all frames of the monitored tab while the panel is open: `console.error` → level `error`/source `console`; `console.warn` → `warn`; `console.info` → `info`; `console.log` & `console.debug` → `log`; `window "error"` → level `error`, source `exception` (badged **Uncaught**); `window "unhandledrejection"` → level `error`, source `rejection` (badged **Rejection**).
- Serialisation: handles `null`, `undefined`, primitives, `BigInt` (`123n`), `Symbol`, `Function` (`[Function: name]`), `Error` (name: message + stack), DOM `Element` (`<tag#id>`), objects (2-space JSON with `[Circular]` detection).
- Re-entrancy guard (`inConsoleHook`) prevents infinite loops if serialisation triggers console calls.
- Bounds: each serialised string clipped at 16 KB in `page-hook.ts` (32 KB bridge limit); max 20 arguments per call.
- Stack-frame parsing: extract top non-extension frame (`sourceUrl`, `lineNumber`, `columnNumber`) from `Error.stack` or `ErrorEvent`.

**§13.2 Ephemeral background buffer (`console-buffer.ts`, `console-entries.ts`)**: in memory per `tabId` in the SW (never IndexedDB); survives page navigations within the tab; cleared on user Clear or panel disconnect; max 500 entries (`MAX_CONSOLE_ENTRIES`), oldest dropped, `truncated:true` + truncation notice; consecutive duplicates (same `level, source, message, stack, sourceUrl, lineNumber, columnNumber, pageUrl`) collapse into one entry with `×N` badge and updated `lastTimestamp`.

**§13.3 Console UI**
- Default filter opens on Errors only. Level filter chips (Errors, Warnings, Info, Log) each with live count. Text search (case-insensitive over `message`, `stack`, `sourceUrl`, `pageUrl`, `args[]`) with `visible of total`.
- "Navigated to <pagePath>" divider with timestamp whenever `pageUrl` changes between visible entries.
- Row: level badge, optional Uncaught/Rejection badge, optional `×N`, timestamp with seconds, short `filename:line` (full URL tooltip), 2-line clamped message. Rows with stack traces, multiple args, source URLs, newlines, or messages >120 chars expand inline (individual argument blocks, full source location, stack trace). Hover/focus reveals Copy formatting the entry (`[LEVEL] ISO-timestamp (×N)`, message, arguments, source, page URL, stack) for bug reports.
- Auto-scroll pinned to bottom within 24px; if the user scrolls up and new matching entries arrive, show "Jump to latest (N new)".
- Blocked-tab notice banner when the active tab can't be observed (`chrome://` or no `tabId`).

## §14 Settings & theme

- **§14.1 Settings page (`SettingsPage.tsx`, rail Settings2):** Recording card ("Changes apply to Recordings you start afterwards."): Record Snapshots switch (default false); Focus Mode switch (default false; requests optional `management` + `contentSettings` on enable; reveals the "Keep enabled during Focus Mode" per-extension checkbox list).
- **§14.2 Theme toggle (`ThemeProvider`, `ThemeToggle`):** cycles Light/Dark via rail button (Moon/Sun); initial value from `localStorage` `tag-payload-inspector:theme`, fallback `matchMedia("(prefers-color-scheme: dark)")`; toggles `.dark` class on `document.documentElement`.

## §15 In-panel Find & Filter
> Source note: the Find subsystem (`src/features/find/`: `FindProvider`, `FindBar`, `dom-highlighter.ts`, `find-filter.ts`) is implemented, unit/integration tested, and consumed by `JsonCode`, `KeyValueList`, `ParsedResult`, `ParamsCards`, `ParamsTable`, **but `FindProvider` and `FindBar` are not mounted in `src/App.tsx` / `src/main.tsx`**, so `useFind()` returns the inert default context at runtime.

When mounted:
- Activation: Cmd+F / Ctrl+F opens `FindBar`, focuses/selects its input; Esc closes it (unless a modal dialog is open) and restores previous focus.
- Highlighting & stepping: case-insensitive literal text highlighting via `<mark data-find-match>` (DOM tree walker with lossless Text-node restoration + MutationObserver re-sync; React-rendered marks in `JsonCode`), shows `N of M` / `0 matches`, Enter next / Shift+Enter previous, scrolls active match into view.
- Filter mode ("Filter matches" toggle): `JsonCode` prunes JSON to matching branches (full subtree kept when a key matches) or filters plain text to matching lines; `KeyValueList` filters rows by key or value; `ParamsCards` / `ParamsTable` intersect the Find query with the local parameter filter.

## §16 Persistence & storage inventory

- **§16.1 IndexedDB** `tag-payload-inspector`, schema v4 (`src/lib/db.ts`, shared by SW and all panels; `versionchange` auto-release so upgrades never block): `captured-requests` (keyPath `id`, index `by-createdAt` on `createdAt`) — all completed CapturedRequests (auto + manual); `recordings` (keyPath `id`) — Recording metadata; `snapshots` (keyPath `id`, index `by-recordingId` on `recordingId`) — StoredSnapshot incl. raw PNG Blobs.
- **§16.2 `chrome.storage.local`:** `matchPatternConfig` `{custom: PatternConfig[], apps: AppConfig[]}` (ADR-0003); `recordingSettings` `{snapshots, focusMode, focusModeExcludedExtensionIds?}`; `focusMode` active `FocusModeState` (crash recovery; removed when released).
- **§16.3 `chrome.storage.session`:** `page-tracker` — array of up to 200 `PageTrackerLanding` per tab `{tabId, url, at, visitId}`.
- **§16.4 `chrome.storage.sync` (legacy, read-only migration):** `matchPatterns` flat string array → `matchPatternConfig.custom`, then deleted.
- **§16.5 `localStorage` (panel UI prefs):**

| Key | Default | Purpose |
|---|---|---|
| `tag-payload-inspector:theme` | system pref | light/dark |
| `tag-payload-inspector:view-mode` | `"table"` | param view `"table"`/`"card"` |
| `tag-payload-inspector:pinned-keys` | `[]` | pinned param `displayKey`s |
| `tag-payload-inspector:expanded-sections` | `[]` | expanded plumbing sections (`<vendorId>:<sectionId>`) |
| `tag-payload-inspector:pinned-entries` | `[]` | pinned Captured Request IDs |
| `tag-payload-inspector:sidebar-pinned` | `false` | docked sidebar stays pinned |
| `tag-payload-inspector:sidebar-width` | `256` | docked sidebar width (200–640) |

## §17 Keyboard shortcuts

| Context | Shortcut | Action |
|---|---|---|
| Request Details / anywhere outside text fields & dialogs | `j` | Next request in current list order |
| same | `k` | Previous request |
| Focused request item in sidebar | `ArrowDown` / `ArrowUp` | Next / previous request, move focus with selection |
| Sidebar search field (Requests or Recordings) | `ArrowDown` | Move focus into list (selected or first) |
| Narrow-mode sidebar overlay | `Escape` | Close overlay (if search empty), focus back to rail toggle |
| Docked sidebar resize handle | `ArrowLeft` / `ArrowRight` | ±16px |
| same | `Shift+ArrowLeft` / `Shift+ArrowRight` | ±32px |
| same | `Home` / `End` | min (200px) / max (viewport-clamped) |
| same | `Enter` (or double-click) | Reset to 256px |
| Paste Payload dialog | `Cmd+Enter` / `Ctrl+Enter` | Submit and decode |
| Custom Match Pattern input | `Enter` | Add pattern |
| Sidebar / Table value hover tooltip | `Escape` | Dismiss tooltip |
| Find Bar *(when mounted)* | `Cmd/Ctrl+F` | Open Find bar |
| Find Bar *(when mounted)* | `Enter` / `Shift+Enter` | Next / previous match |
| Find Bar *(when mounted)* | `Escape` | Close Find bar |

## §18 Build, packaging & quality (as stated in source)
- Node.js `>= 26.0.0` (enforced via `engines` + `.npmrc engine-strict=true`).
- Stack: Vite 8, React 19, TypeScript 6, Tailwind CSS v4, Radix UI / shadcn-derived primitives, Lucide icons, Sonner toasts, `idb` 8, `@crxjs/vite-plugin` 3.
- `src/content/page-hook.ts` and `src/content/bridge.ts` configured as `standaloneFiles` in `@crxjs/vite-plugin` so they execute synchronously at `document_start` without an async dynamic-import wrapper.
- Quality gates: `npm run check` = Prettier (`format:check`) + ESLint strict type-aware, zero warnings (`lint`) + `tsc --noEmit` + Vitest (`test`).
- Packaging: `npm run build` (`dist/`), `npm run package:zip` (`.artifacts/tracer-<version>.zip`), `npm run package:crx` (locally signed `.crx`).

## Referenced ADRs (named in the source, bodies not included)
ADR-0001 (GA4 primary in vendor tie-break) · ADR-0002 (request correlator) · ADR-0003 (match-pattern config storage) · ADR-0004 (page snapshots) · ADR-0005 (single-surface side panel) · ADR-0006 (Focus Mode) · ADR-0007 (in-flight requests) · ADR-0008 (analytics data JSON export)

---

## Notes on the source itself

**Read with low confidence** (photos were angled/glare):
- §7.1 GA4 Common key list: stated "38" but ~39 tokens legible; a few (`uafvl`, `_nsi`, `_ss`) may be misread.
- §12.3: one line near the page boundary ("Hit details … highlighting changes") partially cut off.
- §13.1 value-serialisation bullet is split across two photos; reconstructed from both.

**Mismatch between the source and this repo (`package.json` today)** — needs a decision, not assumed:
- Source says ESLint + Prettier + Vitest, Node ≥ 26, TypeScript 6. Repo has Biome + `node --test` + TypeScript ^7 and lefthook.
- Source says Tailwind v4 + Radix/shadcn + Lucide + Sonner + `idb`; none are installed yet.
- Source is v0.22.0 of an existing product; repo is `0.1.0` scaffold with a single `src/sidepanel/App`.
- Source storage keys use the old product name `tag-payload-inspector` (IndexedDB name, `localStorage` prefix, global symbol) while the product is "Tracer".

**Internal inconsistencies in the source:**
- §15 Find is built but unmounted — dead feature at runtime, and §17 lists its shortcuts "when mounted".
- §12.3 GA comparison explicitly unsupported (Adobe only).
- §3.2 says "Narrow mode … covering the main pane" with `left-8` but §10.2 pin button is "wide mode only" — consistent, noted only because both must be implemented together.
