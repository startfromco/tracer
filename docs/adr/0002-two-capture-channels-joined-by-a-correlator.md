# Two capture channels joined by a correlator

Tracer observes each request twice: through `chrome.webRequest` in the background, and through a page-hook that patches `sendBeacon`, `fetch` and `XMLHttpRequest` in the page. A correlator joins the two observations into one Captured Request. `webRequest` alone would be far simpler, but it cannot read Blob bodies sent by `sendBeacon` (how most analytics Hits travel) and never sees response bodies. The page-hook alone cannot see browser-managed headers such as `Cookie` and `Set-Cookie`, or requests the page did not make through those three APIs.

## Consequences

- Every request needs matching, precedence and timeout rules (`SOURCE.md` §5.3), and those rules are the most delicate logic in the extension.
- Tracer injects script into the monitored page, so the page-hook must never throw, log or change a request, and everything it reports is untrusted and size-checked before the background accepts it.

Descends from ADR-0002 in the original Tracer source.
