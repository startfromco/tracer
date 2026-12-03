# The background is the only IndexedDB writer

Only the background writes to IndexedDB. Panels read it directly, and ask the background to change it through port commands; the background then broadcasts the ids that changed, never the data. Several panels can be open at once and the background already owns capture, so one writer removes write races and keeps every panel consistent, at the cost of a command round-trip for simple actions such as saving a Manual Paste.

The code is split into `domain`, `storage`, `page`, `background` and `sidepanel`, with imports allowed in one direction only (`background` and `sidepanel` may use `domain` and `storage`, never each other), enforced by a lint rule. Settings are the exception to the single-writer rule: they live in `chrome.storage.local`, the panel writes them directly, and other contexts react to its change event.

Decided in issue #7.
