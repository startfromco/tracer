---
name: Tracer
description: A Chrome side panel for analytics QA that looks and behaves like part of Chrome.
colors:
  primary: "#1a73e8"
  primary-dark: "#8ab4f8"
  primary-tint: "#e8f0fe"
  primary-tint-dark: "#28354a"
  destructive: "#d93025"
  destructive-dark: "#f28b82"
  record: "#d93025"
  record-dark: "#f28b55"
  surface: "#ffffff"
  surface-dark: "#202124"
  surface-sunken: "#f1f3f4"
  surface-sunken-dark: "#292a2d"
  border: "#dadce0"
  border-dark: "#3c4043"
  text: "#202124"
  text-dark: "#e8eaed"
  text-muted: "#5f6368"
  text-muted-dark: "#9aa0a6"
  code-string: "#188038"
  code-string-dark: "#81c995"
  code-number: "#a142f4"
  code-number-dark: "#d7aefb"
typography:
  title-mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.3
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  section:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.35
    fontFeature: "'tnum'"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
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
    padding: "4px 10px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 8px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 10px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "4px 10px"
  button-record:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    height: "28px"
  input-search:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    height: "28px"
  tab:
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "32px"
  tab-active:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary}"
  badge-vendor:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 4px"
  badge-api:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 4px"
  badge-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 4px"
  chip-mono:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.mono}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  list-item-selected:
    backgroundColor: "{colors.primary-tint}"
  table-header:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    height: "28px"
  table-row-pinned:
    backgroundColor: "{colors.primary-tint}"
---

<!-- Tokens mirror src/sidepanel/index.css (light :root, dark .dark); hex values are Chrome's own light and dark palette. -->

# Design System: Tracer

## Overview

**Creative North Star: "Chrome, Extended"**

Tracer should look like a part of Chrome, as if DevTools gained a docked side panel, not like a third-party product. Chrome's own UI supplies everything: system fonts, Google Blue, flat opaque surfaces, hairline dividers, and Chrome's solid focus ring. There is no brand colour of its own, no illustration, no gradients and no decoration. Apart from the small square mark and the "Tracer by devvrat" header line, all of its identity comes from precision.

The panel is dense and made for scanning, because the user reads it beside a live site, often at narrow widths. Two typefaces split the work. Sans is for the interface: labels, metadata, help text. Mono is for wire data: keys, values, URLs, paths, patterns, methods, hosts. A user should be able to tell at a glance which text the tool wrote and which text the network sent.

Colour marks state, nothing else: the active tab, the selected row, pinned keys, vendor badges, the one primary action. The rest is greyscale.

**Key Characteristics:**
- Every corner is square, every surface is opaque and nothing has a shadow.
- Sans is for the interface and mono is for anything that came off the wire.
- Layout: a 32px rail, a resizable list sidebar, and one main pane that shows one thing at a time.
- Rows are dense, one or two lines each. Hairlines divide regions and the rows of data tables; they never box something a pane, tint or header already bounds.
- Light and dark themes follow Chrome's own palette.

## Colors

The palette is greyscale plus one Google Blue. Red appears only for errors, destructive actions and the record dot.

### Primary
- **Google Blue** (light `primary`, dark `primary-dark`) is used for the active tab label and underline, the active rail icon, the text of the Record journey button, the Upload button fill, the "on" state of switches, pin icons on pinned rows, and the author link.
- **Blue Wash** (`primary-tint` / `primary-tint-dark`) is a quiet background for selection: the selected history row, pinned payload rows, the active tab and filter chip, vendor badges and the status code chip.

### Neutral
- **Panel White / Chrome Charcoal** (`surface` / `surface-dark`) is the base canvas of both panes.
- **Toolbar Grey** (`surface-sunken` / `surface-sunken-dark`) is used for search inputs, table header rows, method and transport chips, and nested setting groups such as the Focus Mode allowlist.
- **Hairline** (`border` / `border-dark`) is used for the rail and sidebar/main splits, tab-strip baselines, data-table and log row dividers, the edge under each history group, and the outline of anything that floats (tooltips, dialogs).
- **Ink** (`text` / `text-dark`) is used for titles, keys, values and list titles.
- **Secondary Ink** (`text-muted` / `text-muted-dark`) is used for metadata lines, timestamps, counts, help text, placeholders and inactive tabs.

### Semantic
- **Signal Red** (`destructive`, `record`) marks the record dot, the red dot on the rail Console icon when there are errors, error counts and destructive confirmations. In dark mode the record dot shifts to a warmer orange-red (`record-dark`).

### Code
- **Code Green** (`code-string` / `code-string-dark`) and **Code Purple** (`code-number` / `code-number-dark`) colour strings and numbers, booleans and `null` in highlighted JSON. Keys use Google Blue (SOURCE.md §8.6), the one exception to the Blue Means State Rule.

### Named Rules
**The Blue Means State Rule.** Blue appears only where something is active, selected, pinned, on, or the single primary action in view. Blue on decoration or a heading is a bug.

**The One Filled Button Rule.** A view has at most one filled blue button (Upload under Apps is the example). Every other action is an outline, ghost or icon button, or a text link. A destructive action (Stop recording, a confirmed Clear) may be filled red instead.

## Typography

**UI Font:** the system sans (`system-ui`, which is SF on macOS and Segoe UI on Windows).
**Data Font:** the system mono (`ui-monospace`, SF Mono / Menlo / Consolas).

**Character:** the same fonts Chrome itself uses. Neither font is a statement. Which one a piece of text uses tells the user what kind of text it is.

### Hierarchy
- **Title Mono** (700, 18px): the main-pane title when it is wire data, such as the decoded event or page name ("Retail-Platform-Home").
- **Title** (600, 16px): titles of app views: "Console", "Match patterns", "Settings".
- **Section** (600, 13px): card and section headings ("Recording", "Request headers", "Custom 5", "Apps 1"), day headers in the history ("Today", "Nov 19, 2026"), and setting names.
- **Body** (400, 13px): list item titles, help text, empty-state copy, setting descriptions.
- **Label** (400, 12px, tabular numbers): metadata lines ("Adobe Analytics · 88 parameters · 11:43:37 AM · localhost"), tabs, badges, counts, timestamps. Never smaller than 12px.
- **Mono** (400, 12px): keys, values, URLs, Page Paths, Match Patterns, hosts, HTTP methods, header names and values.

### Named Rules
**The Wire Is Mono Rule.** If the value came from the network or the page (a key, value, URL, path, pattern, host, method or header), set it in mono. If the tool wrote it (a label, metadata, help, a count), set it in sans. A key's human description sits below the key, in sans, muted ("pageName" over "Page Name").

**The 12px Floor Rule.** No text goes below 12px. Get density from tight line height and row padding, not from smaller type.

**The Dot Separator Rule.** Join metadata into one line with " · " (for example "1m 8s · 118 requests · 22 snapshots"). Don't stack metadata into extra rows.

## Layout

Everything lives in one surface, the side panel, divided into three columns:

1. **Rail** (32px, fixed, left edge). A collapse chevron at the top. At the bottom, from top to bottom: Console (terminal icon), Match patterns (funnel), Settings (sliders), Theme (moon/sun). Icons are muted, and the active one is blue.
2. **Sidebar** (default 256px, resizable from 200 to 640px). It starts with a brand header ("■ Tracer by devvrat" and a pin toggle), then the Requests / Recordings tabs, then a search input with icon actions, then filter chips, then a scrolling list grouped by day.
3. **Main pane** (fills the rest). It shows one thing at a time: Request Details, Console, Match patterns or Settings. App views open with a back chevron and a title, with the view's metadata or action aligned right.

Below 560px the sidebar turns into a full-width overlay to the right of the rail, and main-pane padding drops from 12px to 8px.

Rhythm: a 4px base unit, 8px between related controls, 12px main-pane padding, and 16px between sections. Lists are flat rows; history and recording rows are separated by space and their hover/selection tint, with one hairline closing each group. Group rows (Page Visits) indent the requests under them by about 12px.

## Elevation & Depth

The system is flat. There are no shadows, translucency or `backdrop-filter` anywhere. Depth comes from tone instead: Toolbar Grey marks sunken areas (inputs, table headers, nested groups), and 1px Hairlines mark split panes and data rows. Content is never framed inside a pane that already frames it. Only the tooltip floats, and it is an opaque box with a hairline border and no shadow.

### Named Rules
**The Opaque Rule.** Every surface is solid. If something needs to stand out, give it a tint or a border, never a shadow or blur.

## Shapes

Every corner is square, with a radius of 0. That covers buttons, inputs, chips, badges, cards, tables, switches (a square track and a square knob), checkboxes, the record dot's neighbours, the brand mark, status dots and toasts. The one round shape is the record dot itself. Borders are always 1px Hairline. Active tabs use a 2px Google Blue underline across the full width of the tab.

## Components

### Buttons
- **Primary:** filled Google Blue, white label text, an optional 14px leading icon ("Upload"), square. Use at most one per view.
- **Outline:** a 1px Hairline outline with Ink text, for a secondary action beside or under the primary one ("Paste payload", "Jump to latest").
- **Destructive:** filled Signal Red, white label text, square. Only for actions that end or erase something: "Stop recording", and the confirm step of Clear history.
- **Ghost:** no background, muted label, optional leading icon ("Sample", "Cancel"). The text turns to Ink on hover.
- **Icon button:** a 16px Lucide-style stroke icon (copy, trash, export, pin, list/table view) in a square hit area of about 24px, muted at rest. Icon-only buttons always carry an `aria-label`.
- **Record journey:** the full-width Outline button with a red dot followed by a blue label. While blocked it stays focusable at half opacity so its tooltip can say why.

### Tabs
- Tabs share the full width equally (Requests / Recordings; Payload / Headers / Response). The label is 12px and centred.
- **Active:** blue label, 2px blue underline, Blue Wash background. **Inactive:** muted label on no background.

### Filter chips
- Plain text segments on one line ("All · Adobe · API"; "Errors 0 · Warnings 0 · Info 0 · Log 0"), with an optional leading level icon and a count.
- **Active:** Blue Wash background and blue text. **Inactive:** Ink text and no background.

### Inputs / Search
- A Toolbar Grey fill with no visible border at rest, square, about 28px tall, with a leading magnifier icon.
- The placeholder states the scope and the count: "Search 32 requests…", "Filter 69 patterns…", "Filter by key or value…". Pattern entry uses a mono placeholder ("e.g. api.example.com/track") with a trailing "+".
- **Focus:** Chrome's solid focus ring.

### Badges
- **Vendor** ("Adobe", "GA4"): Blue Wash fill, blue 12px text, square, aligned right on the row.
- **API:** muted text. On dark it gets a 1px outline.
- **Mono chips** (POST, xhr, matched "b/ss"): Toolbar Grey fill, mono text.
- **Status** (200): Blue Wash chip followed by the plain status text ("OK").
- **Failed:** a filled Signal Red badge, for a request that never got a response.

### History list
- **Day header:** Section style ("Today", "Yesterday", "Nov 19, 2026").
- **Page Visit row:** a chevron, then the mono Page Path in bold ("/product-selector"), then a muted metadata line ("11:36:07 AM · localhost · 1 analytics · 1 API").
- **Request row:** indented. The title (Body) is truncated with an ellipsis. Under it sits the method icon and time in Label style, and the badge goes right. On hover a pin icon appears. A **selected** row gets the Blue Wash fill.
- **Recording row:** a muted time column on the left ("02:21 PM"), then the mono host, then a metadata line ("38s · 44 requests · 8 snapshots").
- **Tooltip:** an opaque box showing the full title, the method and the wrapped mono URL.

### Payload table (signature component)
- The header row is Toolbar Grey with a sortable "Key ⇅" column and a "Value" column.
- The table has no outline. Rows are about 28px tall and separated by Hairlines. The key is in mono, with its human description optionally below in muted sans. The value is in mono, wraps, and is never truncated.
- **Pinned rows** float to the top on a Blue Wash fill with a blue pin icon on the right. Unpinned rows show the pin icon only on hover or focus.
- The toolbar holds a filter input and a list/table view toggle (the active view is tinted), followed by copy-all.

### Headers / key-value table
- A list with no outline, Hairlines between rows, and a mono name and value in each row. Each row's copy icon shows on hover or focus (always on touch), as in the Payload table.
- Every section has a heading, then a count ("Response headers 6"), then one muted line explaining the limits ("Page-visible headers only…"). When a section is empty it says why in a plain sentence, not a generic "No data".

### Cards & settings
- **Section:** a Section-style heading with a muted help line under it, set directly in the main pane with no outline. Neutral notices sit on a Toolbar Grey fill; only destructive alerts carry a (red) border.
- **Setting row:** the setting name and its muted description on the left, a square switch on the right. Rows are separated by Hairlines.
- **Nested group** (for example "Keep enabled during Focus Mode"): a Toolbar Grey block listing items, with square checkboxes aligned right.
- **Collapsible app/group:** a chevron, a bold name and a muted count on the right, with an app-level switch. Patterns inside are a mono list.

### Empty states
- Centred in the pane: a 20px stroke icon, a bold line ("No console messages yet") and muted lines saying what will show up here and when. When there's a way out, one Primary button and at most one Outline button sit under the copy ("Open Match patterns", "Paste payload"). No illustrations.

## Do's and Don'ts

### Do:
- **Do** keep every corner at 0px and every surface opaque. Use Toolbar Grey and Hairlines for depth.
- **Do** set every wire value (keys, values, URLs, paths, patterns, hosts, methods, headers) in mono, and interface text in the system sans.
- **Do** put the scope and count in placeholders and headings ("Search 9 recordings…", "Custom 5", "74 active").
- **Do** join metadata with " · " and use `tabular-nums` for times and counts.
- **Do** keep blue for state and the single primary action. Use Blue Wash for selection and pinning.
- **Do** explain empty or limited data in one plain sentence ("The body wasn't text, or the page couldn't read it").
- **Do** match Chrome in dark mode: charcoal surfaces, light-blue primary, outlined badges.

### Don't:
- **Don't** use any border radius, shadow, gradient, blur or translucency (SOURCE.md §3.3; binding per PRODUCT.md).
- **Don't** add a brand palette, illustrations or decorative colour. Tracer should look like part of Chrome.
- **Don't** set text below 12px, or truncate payload values.
- **Don't** open new pages, tabs, windows or modals for content that belongs in the main pane (ADR-0005).
- **Don't** put more than one filled button in a view.
