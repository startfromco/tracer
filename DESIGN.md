---
name: Tracer
description: A Chrome side panel for analytics QA that looks like a native part of Chrome, in Chrome DevTools' own dense toolbar-and-grid language.
colors:
  primary: "#0b57d0"
  primary-dark: "#7cacf8"
  on-primary: "#ffffff"
  on-primary-dark: "#062e6f"
  primary-container: "#d3e3fd"
  primary-container-dark: "#0842a0"
  secondary-container: "#cfe8fc"
  secondary-container-dark: "#1c3f66"
  on-secondary-container: "#1f1f1f"
  on-secondary-container-dark: "#e8eaed"
  destructive: "#d93025"
  destructive-dark: "#f28b82"
  on-destructive: "#ffffff"
  on-destructive-dark: "#601410"
  record: "#d93025"
  record-dark: "#f28b82"
  surface: "#ffffff"
  surface-dark: "#202124"
  surface-container: "#f1f3f4"
  surface-container-dark: "#292a2d"
  surface-container-high: "#e8eaed"
  surface-container-high-dark: "#35363a"
  border: "#dadce0"
  border-dark: "#3c4043"
  outline: "#80868b"
  outline-dark: "#9aa0a6"
  text: "#1f1f1f"
  text-dark: "#e8eaed"
  text-muted: "#5f6368"
  text-muted-dark: "#9aa0a6"
  code-string: "#c41a16"
  code-string-dark: "#f29766"
  code-number: "#1c00cf"
  code-number-dark: "#9980ff"
typography:
  title:
    fontFamily: "Menlo, Consolas, 'Lucida Console', 'DejaVu Sans Mono', monospace"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.25
  brand:
    fontFamily: "system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  dialog-title:
    fontFamily: "system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
  view-title:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  section:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    fontFeature: "'tnum'"
  mono:
    fontFamily: "Menlo, Consolas, 'Lucida Console', 'DejaVu Sans Mono', monospace"
    fontSize: "12px"
    fontWeight: 400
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
  button-filled:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    height: "24px"
    padding: "0 12px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-destructive}"
    rounded: "{rounded.none}"
    height: "24px"
  button-outlined:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    borderColor: "{colors.border}"
    rounded: "{rounded.none}"
    height: "24px"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    rounded: "{rounded.none}"
    height: "24px"
    padding: "0 8px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.none}"
    size: "24px"
  button-icon-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.primary}"
  search-field:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    height: "24px"
    padding: "0 8px"
  tab:
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    height: "26px"
    backgroundColor: "{colors.surface-container}"
  tab-active:
    textColor: "{colors.primary}"
    indicator: "2px {colors.primary}, square"
  filter-chip:
    backgroundColor: "transparent"
    borderColor: "transparent"
    rounded: "{rounded.none}"
    height: "20px"
    padding: "0 8px"
  filter-chip-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
  assist-chip:
    borderColor: "{colors.border}"
    typography: "{typography.mono}"
    rounded: "{rounded.none}"
    height: "20px"
  list-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    height: "24px"
  list-row-hover:
    backgroundColor: "{colors.surface-container}"
  list-row-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
  rail:
    backgroundColor: "{colors.surface-container}"
    width: "32px"
  switch:
    backgroundColor: "{colors.surface-container-high}"
    borderColor: "{colors.outline}"
    rounded: "{rounded.none}"
    size: "36px x 20px"
  tooltip:
    backgroundColor: "{colors.text}"
    textColor: "{colors.surface}"
    rounded: "{rounded.none}"
    padding: "4px 8px"
  dialog:
    backgroundColor: "{colors.surface}"
    borderColor: "{colors.border}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    padding: "16px"
    shadow: "shadow-xl"
  toast:
    rounded: "{rounded.none}"
---

# Design System: Tracer

<!-- impeccable:design-map -->
Name: Tracer
Colors: primary: primary #0b57d0; primary: primary-container #d3e3fd; secondary: secondary-container #c2e7ff; error: destructive #b3261e; neutral: surface #ffffff; neutral: surface-container #f0f4f9; neutral: surface-container-high #e9eef6; neutral: text #1f1f1f (+ dark values in the frontmatter)
Fonts: Chrome DevTools stacks. UI: system-ui (brand, titles, body, labels); mono: Menlo / Consolas / DejaVu Sans Mono (request title, every wire value)
Spacing: xs 4px, sm 8px, md 12px, lg 16px
Radius: none. Every corner is square (0px), dots and switches included
North Star: "Native Chrome" (Chrome DevTools)
Rules:
- The Native Rule. Tracer should look like a DevTools panel Chrome shipped: DevTools' greys and selection blue, 26px grey toolbars and tab strips, 24px controls, dense grid rows, the platform's system fonts, nothing bundled.
- The Tonal Rule. Depth comes from tonal surfaces (surface, container, container-high) and hairlines, as in DevTools, not from shadows. The dialog sheet's shadow-xl and its 45% black backdrop (`.dialog-scrim`) are the only exceptions. `scripts/design-rules.test.ts` fails the build on stray shadows, blur, gradients, raw hex colours and any `rounded-*` class.
- The Selection Is Secondary Rule. Selection, chosen chips and pressed icon buttons take the secondary container (light blue fill, dark-blue text), never a side bar or an ink fill.
- The One Filled Button Rule. A view has at most one filled primary button.
- The State Layer Rule. Hover is an 8% tint of the content colour and press is 12%; rows hover to surface-container.
- The Wire Is Mono Rule. Values that came from the network or the page are set in the system mono stack; text the tool wrote is set in the system UI stack.
- The Time Column Rule. History rows keep the time in one fixed 58px mono column before the name; the name stays first in the DOM.
- The Square Rule. Nothing is rounded. Shape comes from tonal fills and hairlines, never from corners.
- The 12px Floor Rule. No text goes below 12px.
- The Dot Separator Rule. Join metadata into one line with " · ".
Don't:
- Don't add a shadow outside the dialog sheet, or blur, gradients or raw hex colours.
- Don't round a corner, not even a status dot.
- Don't mark selection or state with a one-sided bar.
- Don't put more than one filled button in a view.
- Don't set text below 12px, or bundle a web font.
- Don't add decorative colour; colour carries state (selection, live, error) and JSON syntax.
- Don't open new pages, tabs or windows for content that belongs in the main pane (ADR-0005).
Do:
- Do keep every corner square: buttons, fields, rows, chips, cards, dialogs, toasts, dots and switches.
- Do set section headings in 12px medium text colour, as DevTools titles its Headers sections, with no rule beneath.
- Do separate key and value rows with outline-variant hairlines and drop the last one.
- Do put the scope and count in placeholders and headings ("Search 9 recordings…", "Response headers 6").
- Do use `tabular-nums` for times and counts.
- Do explain empty or limited data in one plain sentence, under a muted 32px stroke icon.
Full: .impeccable/design-full.md (read a section when you need its detail)
