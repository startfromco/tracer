---
name: Tracer
description: A Chrome side panel for analytics QA that reads like a printed timetable, with time leading every row.
colors:
  primary: "#2457d6"
  primary-dark: "#8fb0ff"
  primary-tint: "#e7eefc"
  primary-tint-dark: "#1e2b4d"
  destructive: "#c5221f"
  destructive-dark: "#ff8a80"
  record: "#c5221f"
  record-dark: "#ff8a80"
  surface: "#ffffff"
  surface-dark: "#16181c"
  surface-sunken: "#f1f2f4"
  surface-sunken-dark: "#202329"
  border: "#dde0e4"
  border-dark: "#33373e"
  text: "#1b1f24"
  text-dark: "#e6e8eb"
  text-muted: "#5c636c"
  text-muted-dark: "#9aa1ab"
  code-string: "#18794e"
  code-string-dark: "#7fd1a3"
  code-number: "#8e4ec6"
  code-number-dark: "#c9a4f5"
typography:
  title:
    fontFamily: "'Spline Sans Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
  brand:
    fontFamily: "'Albert Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 700
  view-title:
    fontFamily: "'Albert Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 600
  section:
    fontFamily: "'Albert Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: "'Albert Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "'Albert Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.33
    fontFeature: "'tnum'"
  mono:
    fontFamily: "'Spline Sans Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.33
  mono-time:
    fontFamily: "'Spline Sans Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.33
    fontFeature: "'tnum'"
rounded:
  none: "0px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "28px"
    padding: "0 12px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "28px"
    padding: "0 12px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "28px"
    padding: "0 12px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "28px"
    padding: "0 8px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.none}"
    size: "24px"
  button-icon-pressed:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
  input-search:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    height: "28px"
    padding: "0 8px"
  tab:
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "32px"
  tab-active:
    textColor: "{colors.text}"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "24px"
    padding: "0 8px"
  chip-pressed:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
  chip-mono:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.mono-time}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  badge:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 6px"
  badge-secondary:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
  badge-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.surface}"
  list-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    height: "32px"
  list-row-selected:
    backgroundColor: "{colors.primary-tint}"
  rail:
    backgroundColor: "{colors.surface-sunken}"
    width: "40px"
  sidebar-header:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.brand}"
    padding: "8px 12px"
  tooltip:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 8px"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    padding: "16px"
---

<!-- Tokens mirror src/sidepanel/index.css (light :root, dark .dark). Recorded from the built side panel. -->

# Design System: Tracer

## Overview

**Creative North Star: "Quiet Timetable"**

Tracer reads like a printed departure sheet. Time leads every row in one fixed column, so the history is the order things fired. The palette is neutral greys on a white ground, near-black ink, and one blue accent. The layout is a grey rail, a list sidebar under a grey header band, and one main pane.

Two typefaces split the work. Albert Sans is for the interface: labels, metadata, help text. Spline Sans Mono is for wire data: keys, values, URLs, paths, patterns, methods, hosts, and every time in a list. A user can tell at a glance which text the tool wrote and which text the network sent.

Weight and rules carry the hierarchy, not colour. A 2px ink rule sits under each Page Visit and each section heading, and a hairline sits under each row. Blue is kept for state.

**Key Characteristics:**
- Time leads every list row in a fixed mono column.
- 2px ink rules under Page Visit headers and section headings; 1px hairlines between rows.
- One blue accent, used for selection, live or on state, focus, links and the single primary action.
- Pressed icon buttons and chosen chips are filled with ink.
- Every corner is square and nothing has a shadow.
- Light and dark themes share the same roles; the `.dark` class swaps every token.

## Colors

Neutral greys, near-black ink and one blue. Red appears only for errors, destructive actions and recording.

### Primary
- **Timetable Blue** (`primary` / `primary-dark`) is used for the focus ring, the selected row's leading edge and time, the capture lamp while capturing, the "on" switch, the single filled primary button, text links, the text selection colour, the active find match, and the sidebar resize handle on hover.
- **Blue Tint** (`primary-tint` / `primary-tint-dark`) is the selection background: the selected history row, the chosen export format, a focused recording row and find matches.

### Neutral
- **Sheet** (`surface` / `surface-dark`) is the ground of the sidebar list and the main pane, and the text colour on ink and blue fills.
- **Band Grey** (`surface-sunken` / `surface-sunken-dark`) fills the rail, the sidebar header band, search and filter fields, mono chips, code blocks, neutral notices, the field behind an open dialog, and the hover state of rows and icon buttons.
- **Hairline** (`border` / `border-dark`) is the 1px rule under every row, under tab strips, and between the rail, sidebar and main pane.
- **Ink** (`text` / `text-dark`) is text, the 2px rules, the 3px active-tab rule, the border of the outline button, the default badge and the dialog, tooltips, and the fill of pressed icon buttons and chosen chips.
- **Secondary Ink** (`text-muted` / `text-muted-dark`) is metadata, day labels, counts, placeholders, inactive tabs, resting icon buttons, the Vendor name in a row, the "off" switch track and the capture lamp while not capturing.

### Semantic
- **Stop Red** (`destructive`, and `record` with the same values) marks the record dot, the live-recording icon, the error dot on the rail's Console button, the error badge, destructive buttons and the border of error alerts.

### Code
- **Code Green** (`code-string`) and **Code Purple** (`code-number`) colour strings, and numbers, booleans and `null`, in highlighted JSON. JSON keys use Timetable Blue (SOURCE.md §8.6), the one decorative use of blue.

### Contrast
Under `prefers-contrast: more`, Secondary Ink becomes Ink and Hairline becomes Secondary Ink.

### Named Rules
**The Blue Means State Rule.** Blue appears only for selection, a live or on state, the focus ring, links and the single primary action in view. Blue on decoration or a heading is a bug.

**The One Filled Button Rule.** A view has at most one filled blue button (Upload in Match patterns, the call to action of an empty Request Details, Restore in the Pending Restore banner when the view has no other). Every other action is an outline, ghost or icon button. A destructive action may be filled red instead.

**The Ink Press Rule.** A pressed icon button (`aria-pressed`) or a chosen chip (`aria-checked` or `aria-pressed`) is filled with Ink and its content takes the Sheet colour. Blue is never a pressed state.

## Typography

**Interface Font:** Albert Sans (with system-ui, -apple-system, Segoe UI, Roboto, sans-serif)
**Wire Font:** Spline Sans Mono (with ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)

Both are bundled as variable woff2 files (weights 400 to 700, latin and latin-ext) in `src/sidepanel/fonts/`.

**Character:** a plain grotesque for what the tool says and a wide, even mono for what the wire said. The mono also sets every time, so times align down the list.

### Hierarchy
- **Title** (Spline Sans Mono 700, 22px, line height 1.25): the request name at the top of Request Details. It breaks anywhere and is never truncated. A request with no name ("Pasted payload") uses Albert Sans at the same size and weight.
- **View title** (Albert Sans 600, 18px): "Console", "Match patterns", "Settings".
- **Brand** (Albert Sans 700, 17px): "Tracer" in the sidebar header.
- **Sub-title** (700, 16px): dialog titles in Albert Sans; the host of an open recording in Spline Sans Mono. The empty-state headline is Albert Sans 600 at 16px.
- **Section** (Albert Sans 700, 13px): section headings over a 2px ink rule, each with a muted regular count beside it ("Response headers 6"). A Page Visit path is the same size in Spline Sans Mono 700.
- **Body** (Albert Sans 400, 13px, line height 1.4): row names, help text, setting descriptions. A selected row's name is 700.
- **Label** (Albert Sans 400 or 500, 12px, tabular numbers): metadata lines, tabs, chips, buttons, badges, counts, day labels (700, muted).
- **Mono** (Spline Sans Mono 400, 12px): keys, values, URLs, patterns, hosts.
- **Mono time** (Spline Sans Mono 600, 12px, tabular numbers): the time that leads a row, and the method and transport chips.

### Named Rules
**The Wire Is Mono Rule.** If the value came from the network or the page (a key, value, URL, path, pattern, host, method or header), set it in Spline Sans Mono. If the tool wrote it (a label, metadata, help, a count), set it in Albert Sans. A key's human description sits under the key in Albert Sans, muted.

**The 12px Floor Rule.** No text goes below 12px. The scale is 12, 13, 16, 17, 18 and 22px.

**The Dot Separator Rule.** Join metadata into one line with " · " ("Adobe · 88 parameters · 11:43:37 AM · localhost"). Don't stack metadata into extra rows.

## Layout

One surface, the side panel, in three columns:

1. **Rail** (40px, fixed, Band Grey, hairline on its right). The sidebar toggle sits at the top. Console, Match patterns, Settings and Theme sit at the bottom. Each is a 28px icon button; the button of the open view is ink-filled.
2. **Sidebar** (256px by default, resizable from 200px to 640px). A Band Grey header band (capture lamp, "Tracer by devvrat", icon actions), then the Requests / Recordings tabs, then a search field and filter chips with 12px side padding, then the list.
3. **Main pane** (fills the rest). It shows one thing at a time: Request Details, a Snapshot, Console, Match patterns or Settings. Padding is 12px, and 12px top and bottom with 16px at the sides from 560px up.

Below 560px the sidebar is a full-width opaque overlay to the right of the rail, and Escape closes it. From 560px up it docks beside the main pane with a hairline, and a 4px resize handle appears when it is pinned open.

**The list row.** A history or timeline row is 32px tall with a hairline under it and a 3px leading edge that is transparent until selected. Its contents sit 8px apart: time, name, Vendor. The time is a fixed-width mono column and comes first visually through CSS `order: -1`; the name is first in the DOM so a screen reader hears it first. The name truncates with an ellipsis. Rows in a recording timeline show the offset from the start of the recording in place of the clock time.

**Parameters.** The parameter table is a container. Under 20rem of container width each parameter stacks, key over value, and the Value column header is hidden. From 20rem up it is two columns: keys take 2/5 and values 3/5. Header rows and raw key and value rows keep the same fixed 2/5 key column at every width, with 12px between key and value.

Rhythm: a 4px base. 4px between chips and between adjacent buttons, 8px between related controls, 12px between a header and its content and as the pane padding, 16px between sections of the payload, 24px between header sections. Rows have 6px above and below their text.

### Named Rules
**The Time Leads Rule.** Every list row starts with its time in one fixed mono column, semibold with tabular numbers. In history and timeline rows the name is first in the DOM and the time is moved with CSS order; recording rows and Console entries have the time first in the DOM too.

**The Two Rules Rule.** A 2px ink rule sits under Page Visit headers, section headings, the parameter table header and the Pending Restore banner. A 1px hairline sits under each row. In the sidebar both run the full width, edge to edge; the text is inset 12px. Nothing else draws a line, except the outline button, the default badge, the dialog and error alerts.

## Elevation & Depth

The system is flat and opaque. There are no shadows, no blur, no gradients and no translucent fills except the dialog backdrop; toasts have their shadow removed. Depth comes from tone and rules: Band Grey for the rail, header band, fields and code blocks, hairlines for splits. Things that float are told apart by ink: the tooltip is an ink-filled box, and a dialog is a Sheet-coloured box with a 2px ink border.

All three dialogs (Paste, Export, Sample) sit over `.dialog-scrim`, a 45% black backdrop (`color-mix` of black with transparent, so it dims in both themes), so the panel stays in view behind the dialog. It is the only see-through surface. The stylesheet contains no `rgba()`, `opacity` or `backdrop-filter`. Disabled controls and hidden row actions use opacity utilities, which is the one use of opacity.

### Named Rules
**The Opaque Rule.** No shadows, radius, blur, gradients or translucent fills. If something must stand out, give it a tint, an ink fill or a rule. `scripts/design-rules.test.ts` enforces this: it fails on any `shadow`, `rounded`, `blur`, `backdrop-*`, `bg-gradient-*` or `bg-*/N` class in `src`. The one exception is the dialog backdrop, `.dialog-scrim` in `index.css`.

## Shapes

Every corner is square: the `--radius` token is 0 and every Tailwind radius step points at it. That covers buttons, fields, chips, badges, switches (a square track and a square knob), the capture lamp, dialogs, tooltips and toasts. The one round shape is the 8px record dot in the Record journey button.

Line weights are fixed: 1px hairlines, 2px ink rules and dialog borders, a 2px focus ring, and 3px for the active-tab rule and the selected row's leading edge.

## Components

### Buttons
All buttons are 12px Albert Sans 500, with 16px icons and a colour transition.
- **Primary:** 28px tall, filled Timetable Blue, Sheet-coloured label, 12px side padding. At most one per view.
- **Destructive:** the same shape filled Stop Red ("Clear", stopping a recording).
- **Outline:** 28px tall with a 1px Ink border; Band Grey on hover. The Record journey button is a full-width outline button with a round red dot and an Ink label; while blocked it stays focusable and is dimmed.
- **Ghost:** 28px tall, no background, muted label that turns to Ink on hover ("Cancel", "Sample", "Retry").
- **Icon:** a 24px square (28px in the rail) holding a 16px Lucide stroke icon, muted at rest, Band Grey with an Ink icon on hover. **Pressed** (`aria-pressed`): Ink fill with a Sheet-coloured icon. Every icon button has an `aria-label` and a tooltip.
- **Focus:** a 2px Timetable Blue outline, inset by 2px, on every focusable element.

### Tabs
- Tabs share the width equally (Requests / Recordings; Payload / Headers / Response). 32px tall, 12px, weight 500, muted, over a hairline.
- **Active:** Ink label at weight 700 over a 3px Ink rule. No fill and no blue.
- The Recordings tab shows a small red live icon while this tab is recording.

### Chips
- **Filter chip:** 24px tall, 8px side padding, 12px weight 500, no border; Band Grey on hover. Used for the request kinds, console levels (with a count) and the Hits of a request (in mono).
- **Chosen:** Ink fill, Sheet-coloured text.
- **Mono chip:** a static Band Grey box in Spline Sans Mono 600 for the method, resource type and matched pattern.

### Badges
12px, weight 500, tabular numbers, 6px side padding, square. Default is a 1px Ink outline with Ink text and no fill (a 2xx status code, a Console repeat count, "Visible area only"); secondary is Band Grey with Ink text (a console level, a 3xx status); destructive is Stop Red with Sheet-coloured text (an error, a 4xx or 5xx status, "Failed"). No badge is blue. The Vendor in a list row is not a badge: it is plain muted 12px text at the right end of the row.

### Inputs / Search
- A 28px Band Grey field with no border, a 16px leading magnifier and 8px side padding. The placeholder states the scope and count ("Search 32 requests…"). A match count ("3 of 32") sits at the right while searching.
- **Focus:** the 2px blue ring, drawn on the field.
- Pattern entry is the same field in mono with a trailing add button. The caret is blue. The paste textarea is a Band Grey mono block.

### Sidebar header
A Band Grey band over a hairline. An 8px square capture lamp (blue while capturing, muted grey when not) with its status in a tooltip, "Tracer" at 17px bold followed by a muted 12px "by devvrat" link, then icon buttons for Paste payload, Clear history and Pin sidebar. "Not capturing" adds one muted line with a blue underlined link. Clear history confirms inline in the band with Cancel and a red Clear button.

### History list (signature component)
- **Day label:** 12px, weight 700, muted ("Today", "Pinned").
- **Page Visit header:** the mono path at 13px bold, a muted 12px line under it ("11:36:07 AM · localhost · 1 analytics · 1 API"), a chevron at the right, and a 2px ink rule beneath. It collapses its rows.
- **Request row:** the list row described in Layout. A pasted request shows a muted "Pasted" in place of the time. An in-flight request shows a spinner. A Pin icon button appears over the right end on hover or focus (always on touch); a pinned row keeps it visible and ink-filled.
- **Selected:** Blue Tint fill, a 3px blue leading edge, blue time and a bold name.
- **Snapshot row** (in a timeline): the same row with "Snapshot" as the name and a camera icon.
- **Tooltip:** the full name, the method and the wrapped URL, on an ink box.

### Recordings list
Days are section headings over a 2px ink rule, sticky while scrolling. Each recording is a row with a hairline beneath. The rules and hairlines run the full width of the sidebar; controls, headings and rows are inset 12px. A row is a mono semibold 24-hour time, 8px, then the mono host with a muted line under it ("38s · 44 requests · 8 snapshots"). Hover is Band Grey and focus is Blue Tint. A live recording has a red icon before its host.

### Request Details header
The 22px mono bold request name, then one muted 12px summary line joined with " · ". Previous and Next icon buttons sit at the right when the sidebar is not docked. Under it, a metadata line: a mono chip for the method, the truncated mono URL, and a copy button. Under 35rem the resource type and matched pattern chips fold behind a "More request info" button.

### Parameters (signature component)
- Sections are stacked 16px apart, each under a section heading with its count and a 2px ink rule. Plumbing sections are collapsed behind a chevron and set in muted text.
- A parameter is a row with a hairline beneath: the key in regular mono, the value in mono, clamped to three lines with the full value in a tooltip, and the key's description in muted Albert Sans. Pin and copy icon buttons appear at the right on hover or focus; a pinned key keeps its ink-filled Pin.
- The table view has a 12px bold "Key" (sortable) and "Value" header over a 2px ink rule, and switches from stacked to two columns at 20rem.
- Headers and raw key and value pairs use the same row: a fixed 2/5 regular mono key column with 12px to its right, the value beside it, a copy button on hover.
- Raw text and JSON sit in a Band Grey mono block with a copy button in its corner.

### Settings and app lists
- **Setting row:** the name at weight 600 with a muted description, and a switch at the right; a hairline above each row.
- **Switch:** a square 28 by 16px track, muted grey when off and blue when on, with a square 12px Sheet-coloured knob that slides.
- **App or group:** a chevron, a semibold name, a muted count, then the switch at the right edge, and a mono list of patterns inside, indented 20px. An App's delete button appears on hover before its switch, so the switch keeps the edge.
- **Notice:** a Band Grey block for neutral notes; an error alert has a 1px red border and red text.

### Dialogs and tooltips
- **Dialog:** a Sheet-coloured box with a 2px Ink border and 16px padding, a 16px bold title, and its actions right-aligned (ghost Cancel, then the one primary button). Every dialog sits over an opaque Band Grey field.
- **Tooltip:** an Ink box with Sheet-coloured 12px text, 8px by 4px padding, 4px from its trigger.
- **Toast:** bottom right, square, no shadow.

### Console
A search field, level chips with counts, then entries divided by hairlines. Each entry leads with its time in the mono semibold tabular column, then the level badge, then the source location in muted mono at the right. The message is in mono, clamped to two lines until expanded. The copy button is placed over the top right corner on hover or focus.

### Find bar
A sticky bar at the top of Request Details: a search field and previous, next and close icon buttons over a hairline. Matches are tinted blue and the active match is solid blue with Sheet-coloured text.

### Empty states
Centred in the pane: a 24px muted stroke icon, a 16px semibold line, and muted lines of at most 18rem saying what will show up and when. When there is a way out, one primary button and at most one outline button sit under the copy. No illustrations.

### Motion
Buttons transition colour; the switch knob slides; the in-flight spinner turns. Under `prefers-reduced-motion` only opacity and colour transitions remain, and the spinner and knob hold still.

## Do's and Don'ts

### Do:
- **Do** keep every corner at 0px; the record dot is the one round shape.
- **Do** lead list rows and Console entries with the time in mono, semibold, tabular numbers.
- **Do** set every wire value (keys, values, URLs, paths, patterns, hosts, methods, headers) in Spline Sans Mono, and interface text in Albert Sans.
- **Do** put a 2px ink rule under section headings and a hairline under each row.
- **Do** put the scope and count in placeholders and headings ("Search 9 recordings…", "Response headers 6").
- **Do** join metadata with " · " and use `tabular-nums` for times and counts.
- **Do** mark selection with the blue tint, a 3px blue leading edge, blue time and a bold name.
- **Do** explain empty or limited data in one plain sentence.

### Don't:
- **Don't** use any border radius, shadow, gradient, blur or translucent fill, except the 45% black dialog backdrop.
- **Don't** use blue for decoration, headings or a pressed state.
- **Don't** put more than one filled button in a view.
- **Don't** set text below 12px.
- **Don't** add a second accent colour, illustrations or decorative colour.
- **Don't** open new pages, tabs or windows for content that belongs in the main pane (ADR-0005).
