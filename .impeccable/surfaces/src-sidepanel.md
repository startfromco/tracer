---
version: 1
slug: "src-sidepanel"
primary_target: "src/sidepanel"
related_targets: []
---

# Side panel

Scope: the whole Tracer side panel (`src/sidepanel`). Mode: Operate.

Audience and job: tag implementers, QA testers and front-end developers with the panel docked beside a live site, reading what a page sent and stepping through it by keyboard. Constraints: layout, features, copy, labels and keyboard paths are unchanged; the panel works from narrow overlay widths to docked widths (break at 560px), in light and dark.

## Direction contract

THESIS: Tracer reads like a printed departure sheet: time leads every row in a fixed column, so history is the order things fired. It refuses the grey DevTools clone where every row, chip and heading carries the same weight.

OWN-WORLD: Neutral greys (white ground, grey rail and header band, hairline rules), ink near-black, one blue accent used only for selection, live state and the single primary action. Exceptions confirmed by the user on 2026-12-04: JSON syntax colours (blue keys, green strings, purple numbers) stay as reading aids, and dialogs sit over a 45% black backdrop. Albert Sans for interface text, Spline Sans Mono for every wire value. Square corners, no shadows. Signature: 2px ink rules under Page Visits and section headings; hairlines between rows.

STORY: The user sees what fired and when, picks a request, and reads its parameters in aligned key and value columns, without hunting for where things start.

FIRST VIEWPORT: 40px grey rail; sidebar with a grey header band (Tracer, 17px bold), ink-underlined tabs, search, chips, then 32px rows set as time (mono, tabular) · name · Vendor; selected row tinted blue with a blue leading edge, blue time and bold name. Main pane: request name at 22px mono bold, muted summary line, metadata, tabs, then parameters with a fixed key column: the default Table view is one flat, sortable table under a single 2px rule (sorting is an existing feature, so it stays flat), and the List view groups them into sections under 2px rules.

FORM: Quiet Timetable. seed: none (pinned) "i like Timetable but use settle colors like neutral greys one blue accent and keep the layout"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
