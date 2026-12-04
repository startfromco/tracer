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

# Design System: Tracer

<!-- impeccable:design-map -->
Name: Tracer
Colors: primary: primary #1a73e8; neutral: surface #ffffff; error: destructive #d93025; primary: primary-tint #e8f0fe; neutral: surface-dark #202124; neutral: surface-sunken #f1f3f4 (+3 more in the sidecar)
Fonts: ui-monospace (title-mono, mono); system-ui (title, section, body, label)
Spacing: xs 4px, sm 8px, md 12px, lg 16px
Radius: none 0px
North Star: "Chrome, Extended"
Rules:
- The Blue Means State Rule. Blue appears only where something is active, selected, pinned, on, or the single primary action in view.
- The One Filled Button Rule. A view has at most one filled blue button (Upload under Apps is the example).
- The Wire Is Mono Rule. If the value came from the network or the page (a key, value, URL, path, pattern, host, method or header), set it in mono.
- The 12px Floor Rule. No text goes below 12px.
- The Dot Separator Rule. Join metadata into one line with " · " (for example "1m 8s · 118 requests · 22 snapshots").
- The Opaque Rule. Every surface is solid.
Don't:
- Don't use any border radius, shadow, gradient, blur or translucency (SOURCE.md §3.3; binding per PRODUCT.md).
- Don't add a brand palette, illustrations or decorative colour.
- Don't set text below 12px, or truncate payload values.
- Don't open new pages, tabs, windows or modals for content that belongs in the main pane (ADR-0005).
- Don't put more than one filled button in a view.
Do:
- Do keep every corner at 0px and every surface opaque.
- Do set every wire value (keys, values, URLs, paths, patterns, hosts, methods, headers) in mono, and interface text in the system sans.
- Do put the scope and count in placeholders and headings ("Search 9 recordings…", "Custom 5", "74 active").
- Do join metadata with " · " and use `tabular-nums` for times and counts.
- Do keep blue for state and the single primary action.
- Do explain empty or limited data in one plain sentence ("The body wasn't text, or the page couldn't read it").
- Do match Chrome in dark mode: charcoal surfaces, light-blue primary, outlined badges.
Full: .impeccable/design-full.md (read a section when you need its detail)
