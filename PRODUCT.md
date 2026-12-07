# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

A Chrome extension (Manifest V3). All of its UI is one tab-scoped Chrome Side Panel (`chrome.sidePanel`).

## Users

The audience is mixed, with no single primary user (confirmed):

- **Analytics implementers:** agency or in-house tag engineers who check that GA4 and Adobe tags fire correctly while clicking through a site.
- **QA testers:** people who check analytics against a tracking spec and export evidence (Recordings, comparisons) for sign-off.
- **Front-end developers:** people debugging their own tracking and API calls during development.

All three use it in the same way: the panel sits beside the live site, and they read decoded payloads while they keep using the page.

## Product Purpose

Tracer is a browser side panel for analytics QA. It watches one tab's network traffic, captures the requests that match user-defined Match Patterns, and decodes analytics payloads (GA4/UA, Adobe Analytics) into readable Events. Any other matched traffic is shown raw. Success means a user can confirm what a page sent, and prove it, without leaving the page or opening DevTools.

## Positioning

It ships publicly on the Chrome Web Store (confirmed), so it competes with tools like Omnibug, Adobe Experience Platform Debugger and GA DebugView.

The points below come from the spec (`SOURCE.md` §1). The user has not yet confirmed which of them is the lead claim:

- It is tab-scoped with no overhead: it observes only tabs whose panel is open, and stops when the panel closes.
- It captures through two channels (`webRequest` plus a page hook), so it sees fetch, XHR and `sendBeacon` bodies, real headers and response bodies.
- One panel handles live capture, decoding, history, journey Recordings with Snapshots, and offline Exports.

## Operating Context

- The panel is docked next to the site being tested, often at narrow widths. The layout changes at 560px: below it the sidebar becomes an overlay, above it the sidebar docks beside the main pane.
- Users step through captured requests with the keyboard (`SOURCE.md` §17), compare parameters, and pin keys they check repeatedly.
- Recordings and Exports (Timeline, Analytics Comparison, Analytics Data) are sign-off evidence that gets shared outside the tool.
- Payloads can be pasted in manually, with no live traffic.

## Capabilities and Constraints

- The full feature inventory is in `SOURCE.md`, transcribed from the v0.22.0 spec photos in `.requirements/`. Domain terms are in `GLOSSARY.md`, and they are binding vocabulary for UI copy.
- **Single surface (ADR-0005):** everything renders in the side panel's main pane. There are no options pages, extra HTML entry points, new tabs or new windows.
- A fresh install has no Match Patterns, so it captures nothing until the user adds some.
- History lives in local IndexedDB. In-flight requests and Console Entries are kept in memory only.
- The stack already in the repo is React 19, Vite + CRXJS, Effect, Biome and TypeScript 7. The spec also names Tailwind v4, Radix/shadcn, Lucide, Sonner and `idb`, none of which are installed yet.
- Open decision: the spec's storage keys use the old name `tag-payload-inspector`, but the product is Tracer.

## Brand Commitments

- The name is **Tracer**.
- **The Native Chrome visual system** (confirmed 2026-12-07; it replaces Quiet Timetable). The panel follows Chrome DevTools' own look (restyled from Material 3 side panels on 2026-12-07): system UI and system mono fonts, grey toolbars and tab strips, dense 24px rows and data grids with hairlines, no shadows, every corner square (no border radius anywhere, confirmed 2026-12-07), a secondary-container tint for selection, and one Google-blue primary for live state and the single filled action, plus a semantic destructive red. Time still leads every list row in a fixed mono column. The minimum text size is 12px, and counts and timestamps use `tabular-nums`. The panel has light and dark themes. Toasts sit bottom-right with square corners.

## Evidence on Hand

- Spec photos are in `.requirements/` (IMG_0041–0059) and transcribed in `SOURCE.md`.
- There are no testimonials, user counts, reviews or press. Future work must not invent them for the Web Store listing.

## Product Principles

1. **The page comes first.** Tracer sits beside the site and never takes the user away from it.
2. **Wire truth, made readable.** Show what was actually sent, decoded and categorised, and never hide or rewrite the raw value.
3. **Zero overhead.** Capture only what the user asked for, only while the panel is open.
4. **Usable by every audience.** An implementer reading parameters, a tester building evidence and a developer debugging calls all get there without a mode switch.
5. **Evidence you can hand off.** Recordings and Exports work offline and need no explanation.

## Accessibility & Inclusion

From the spec (`SOURCE.md` §3.3):

- Every icon-only button has an `aria-label`. Toggles use `aria-pressed`, `aria-expanded` or `role="switch"`.
- Focus uses a solid 2px ring in the accent blue.
- The panel respects `prefers-reduced-motion`: no layout or transform transitions, and animations fall back to plain fades.
- The panel respects `prefers-contrast: more`.
- Every keyboard path in §17 is required, including the resizable sidebar's separator controls.
