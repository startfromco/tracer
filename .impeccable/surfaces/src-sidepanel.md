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

THESIS: Tracer looks like part of Chrome: a side panel that sits beside the site with the same Material 3 surfaces, shapes and type as Chrome's own reading list and bookmarks panels. Time still leads every row, so history reads as the order things fired. It refuses a bespoke look that fights the browser it lives in.

OWN-WORLD: Chrome's M3 palette: white (or #131314) ground, a surface-container rail, Google blue primary used for the active tab indicator, live state, section labels and the single filled action, and the secondary container (light blue) for selection and pressed toggles. Hover and press are 8% / 12% state layers. Every corner is square, with no border radius anywhere (user, 2026-12-07); the dialog sheet carries the only shadow. JSON syntax colours stay as reading aids, and dialogs sit over a 45% black backdrop. System UI font for interface text, system mono for every wire value.

STORY: The user sees what fired and when, picks a request, and reads its parameters in aligned key and value columns, without hunting for where things start.

FIRST VIEWPORT: 48px tonal rail; sidebar with Tracer and a live dot, tabs with a 3px square primary indicator, a square search field, filter chips, then square rows set as time (mono, tabular) · name · Vendor; the selected row is filled with the secondary container. Main pane: request name in large mono, muted summary line, method chip and URL, tabs, then a filter field and a parameters table with a fixed key column and hairlines between rows.

FORM: Material / Native Chrome. seed: none (pinned) "redesign the UI for native chrome app extension looks"

FINISH: unreviewed and undocumented is unfinished; this build ends with a visual check in light and dark at narrow and wide widths, and DESIGN.md rewritten for the new system.
