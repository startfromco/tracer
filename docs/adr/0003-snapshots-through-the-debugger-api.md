# Snapshots through the debugger API

Snapshots are taken with `chrome.debugger` and `Page.captureScreenshot`, because it is the only way an extension can capture a full page beyond the viewport. `chrome.tabs.captureVisibleTab` captures only what is on screen, which is not enough evidence for a tagging journey; it stays as a fallback only.

## Consequences

- `debugger` must be a required permission (Manifest V3 forbids it as optional), so every user sees its install warning even if they never record a Snapshot. Snapshots are therefore off by default, and the debugger is attached only while a Recording with Record Snapshots on is running.
- Chrome shows a "started debugging this browser" bar while attached. The bar is browser-wide, so cancelling it ends Snapshots for every active Recording, not only one.
- DevTools or another debugger on the same tab can make Snapshots unavailable; a Recording keeps its requests regardless.

Descends from ADR-0004 in the original Tracer source (`SOURCE.md` §11.3).
