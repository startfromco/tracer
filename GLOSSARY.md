# Tracer

Tracer is a browser side panel for analytics QA: it watches one tab's network traffic, captures the requests a user cares about, and decodes analytics payloads into readable events.

## Capture

**Monitored Tab**:
A browser tab whose Tracer side panel is currently open; the only kind of tab Tracer observes.
_Avoid_: Active tab, watched tab

**Match Pattern**:
A plain-text substring; any request whose URL contains an active Match Pattern is captured.
_Avoid_: Filter, rule, matcher

**Custom Pattern**:
A Match Pattern the user typed in directly; always active until removed.

**App**:
A named, uploaded collection of Pattern Groups; the only level that can be switched on or off.
_Avoid_: Project, profile

**Pattern Group**:
A named set of Match Patterns inside an App, for organisation only.

**Capture Channel**:
How a request was observed: by the browser's network layer, or by the page-level hook that sees request and response bodies.

**Captured Request**:
One observed request that matched an active Match Pattern, or one Manual Paste.
_Avoid_: Log, entry, hit (when meaning the whole request)

**In-flight Request**:
A Captured Request that has been sent but not yet completed; never kept in history.
_Avoid_: Pending request

**Manual Paste**:
A Captured Request created by the user pasting a payload rather than by observing traffic.

**Sent Time**:
The moment a request was sent, used to order everything in time.
_Avoid_: Saved time, created time

## Decoding

**Vendor**:
The analytics dictionary used to decode a Payload: GA4, Adobe Analytics, or unknown.
_Avoid_: Provider, tool

**Analytics Request**:
A Captured Request whose Vendor is recognised.

**API Call**:
A Captured Request whose Vendor is unknown; shown raw.

**Payload**:
The normalised data a Captured Request carried: its query string or its decoded body.
_Avoid_: Body (when meaning the normalised form)

**Hit**:
One `key=value&…` string representing a single analytics event; a batched request can carry several.
_Avoid_: Beacon, ping

**Event**:
The decoded form of a Hit: an event name plus its ordered, categorised parameters.

**Parameter Category**:
How a Vendor classifies a parameter: Common Parameter, Event Parameter, User Property, or Unrecognized.

**Pinned Key**:
A parameter name the user pinned so it floats to the top of every future Payload.

## Journeys

**Route**:
A top-level page URL without its fragment, except where the fragment is a hash route.

**Page Path**:
A Route without its query string; the label of a Page Visit.

**Page Visit**:
One continuous stay of a tab on a Page Path; reloads and query-only changes stay in the same Page Visit.
_Avoid_: Page view, session

**Recording**:
A user-started, user-stopped journey on one Monitored Tab, grouping its Captured Requests and Snapshots.
_Avoid_: Session, trace

**Snapshot**:
A full-page image of the Monitored Tab taken during a Recording at its start and on each new Route.
_Avoid_: Screenshot

**Focus Mode**:
An optional Recording setting that turns off the user's other extensions and blocks site notifications while any Recording runs.

**Pending Restore**:
The extensions Focus Mode turned off that are still off after the last Recording ended, waiting for the user to turn them back on or leave them off.

**Export**:
An offline file produced from a Recording: Timeline, Analytics Comparison, or Analytics Data.

## Console

**Console Entry**:
One console message, uncaught exception, or unhandled rejection observed on the Monitored Tab; kept only while the panel is open.
