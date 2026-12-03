# Everything lives in the side panel

Tracer has one surface: the tab-scoped side panel. Request Details, Match patterns, Settings, the Console and Snapshot previews all render in its main pane, and the extension never defines an options page or a second HTML entry point, and never calls `chrome.tabs.create`, `chrome.windows.create`, `chrome.runtime.openOptionsPage` or `window.open`. A QA tool that opens tabs or windows disturbs the page under test and loses its tie to the Monitored Tab, so we accept a cramped panel in exchange.

The only exits are user-initiated file downloads (the sample pattern file and Exports), the author credit link, and the `chrome://extensions` link in the Pending Restore banner, which exists because that page is the only place a user can finish what Chrome refused to do.

Descends from ADR-0005 in the original Tracer source (`SOURCE.md` §3.1).
