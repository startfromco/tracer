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

# Design System: Tracer

<!-- impeccable:design-map -->
Name: Tracer
Colors: primary: primary #2457d6; primary: primary-tint #e7eefc; error: destructive #c5221f; neutral: surface #ffffff; neutral: surface-sunken #f1f2f4; neutral: text #1b1f24 (+3 more in the sidecar)
Fonts: Spline Sans Mono (title, mono, mono-time); Albert Sans (brand, view-title, section, body, label)
Spacing: xs 4px, sm 8px, md 12px, lg 16px
Radius: none 0px
North Star: "Quiet Timetable"
Rules:
- The Blue Means State Rule. Blue appears only for selection, a live or on state, the focus ring, links and the single primary action in view.
- The One Filled Button Rule. A view has at most one filled blue button.
- The Ink Press Rule. A pressed icon button or chosen chip is filled with ink, never with blue.
- The Time Leads Rule. Every list row starts with its time in one fixed mono column; the name stays first in the DOM.
- The Wire Is Mono Rule. If the value came from the network or the page, set it in Spline Sans Mono; if the tool wrote it, set it in Albert Sans.
- The 12px Floor Rule. No text goes below 12px.
- The Dot Separator Rule. Join metadata into one line with " · ".
- The Two Rules Rule. A 2px ink rule sits under Page Visit headers and section headings; a 1px hairline sits between rows.
- The Opaque Rule. No shadows, radius, blur, gradients or translucent fills; `scripts/design-rules.test.ts` fails the build on those classes. One exception: the dialog backdrop (`.dialog-scrim`) is 45% black, so the panel stays in view behind a dialog.
Don't:
- Don't use any border radius, shadow, gradient, blur or translucent fill, except the 45% black dialog backdrop.
- Don't use blue for decoration, headings or a pressed state.
- Don't put more than one filled button in a view.
- Don't set text below 12px.
- Don't add a second accent colour, illustrations or decorative colour.
- Don't open new pages, tabs or windows for content that belongs in the main pane (ADR-0005).
Do:
- Do keep every corner at 0px; the record dot is the one round shape.
- Do lead list rows and Console entries with the time in mono, semibold, tabular numbers.
- Do set every wire value (keys, values, URLs, paths, patterns, hosts, methods, headers) in Spline Sans Mono, and interface text in Albert Sans.
- Do put a 2px ink rule under section headings and a hairline under each row.
- Do put the scope and count in placeholders and headings ("Search 9 recordings…", "Response headers 6").
- Do join metadata with " · " and use `tabular-nums` for times and counts.
- Do mark selection with the blue tint, a 3px blue leading edge, blue time and a bold name.
- Do explain empty or limited data in one plain sentence.
Full: .impeccable/design-full.md (read a section when you need its detail)
