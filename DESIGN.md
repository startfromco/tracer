---
name: Tracer
description: A Chrome side panel for analytics QA that looks like a native part of Chrome, in Chrome's own Material 3 side-panel language.
colors:
  primary: "#0b57d0"
  primary-dark: "#a8c7fa"
  on-primary: "#ffffff"
  on-primary-dark: "#062e6f"
  primary-container: "#d3e3fd"
  primary-container-dark: "#0842a0"
  secondary-container: "#c2e7ff"
  secondary-container-dark: "#004a77"
  on-secondary-container: "#001d35"
  on-secondary-container-dark: "#c2e7ff"
  destructive: "#b3261e"
  destructive-dark: "#f2b8b5"
  on-destructive: "#ffffff"
  on-destructive-dark: "#601410"
  record: "#b3261e"
  record-dark: "#f2b8b5"
  surface: "#ffffff"
  surface-dark: "#131314"
  surface-container: "#f0f4f9"
  surface-container-dark: "#1e1f20"
  surface-container-high: "#e9eef6"
  surface-container-high-dark: "#282a2c"
  border: "#c4c7c5"
  border-dark: "#444746"
  outline: "#747775"
  outline-dark: "#8e918f"
  text: "#1f1f1f"
  text-dark: "#e3e3e3"
  text-muted: "#444746"
  text-muted-dark: "#c4c7c5"
  code-string: "#146c2e"
  code-string-dark: "#6dd58c"
  code-number: "#8e4ec6"
  code-number-dark: "#c9a4f5"
typography:
  title:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.25
  brand:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 500
  dialog-title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 400
  view-title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 500
  section:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    fontFeature: "'tnum'"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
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
    height: "36px"
    padding: "0 16px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.on-destructive}"
    rounded: "{rounded.none}"
    height: "36px"
  button-outlined:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    borderColor: "{colors.outline}"
    rounded: "{rounded.none}"
    height: "36px"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    rounded: "{rounded.none}"
    height: "36px"
    padding: "0 12px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.none}"
    size: "32px"
  button-icon-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
  search-field:
    backgroundColor: "{colors.surface-container-high}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    height: "36px"
    padding: "0 12px"
  tab:
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    height: "40px"
  tab-active:
    textColor: "{colors.primary}"
    indicator: "3px {colors.primary}, square"
  filter-chip:
    backgroundColor: "transparent"
    borderColor: "{colors.border}"
    rounded: "{rounded.none}"
    height: "32px"
    padding: "0 12px"
  filter-chip-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
  assist-chip:
    borderColor: "{colors.border}"
    typography: "{typography.mono}"
    rounded: "{rounded.none}"
    height: "26px"
  list-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    height: "36px"
  list-row-hover:
    backgroundColor: "{colors.surface-container}"
  list-row-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
  rail:
    backgroundColor: "{colors.surface-container}"
    width: "48px"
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
    backgroundColor: "{colors.surface-container-high}"
    textColor: "{colors.text}"
    rounded: "{rounded.none}"
    padding: "24px"
    shadow: "shadow-xl"
  toast:
    rounded: "{rounded.none}"
---

# Design System: Tracer

<!-- impeccable:design-map -->
Name: Tracer
Colors: primary: primary #0b57d0; primary: primary-container #d3e3fd; secondary: secondary-container #c2e7ff; error: destructive #b3261e; neutral: surface #ffffff; neutral: surface-container #f0f4f9; neutral: surface-container-high #e9eef6; neutral: text #1f1f1f (+ dark values in the frontmatter)
Fonts: system UI stack (brand, titles, body, labels); system mono stack (request title, every wire value)
Spacing: xs 4px, sm 8px, md 12px, lg 16px
Radius: none. Every corner is square (0px), dots and switches included
North Star: "Native Chrome" (Material 3 side panel)
Rules:
- The Native Rule. Tracer should look like a panel Chrome shipped: Material 3 colour tokens and states, the platform's system fonts, nothing bundled.
- The Tonal Rule. Depth comes from tonal surfaces (surface, container, container-high), not from shadows or rules. The dialog sheet's shadow-xl and its 45% black backdrop (`.dialog-scrim`) are the only exceptions. `scripts/design-rules.test.ts` fails the build on stray shadows, blur, gradients, raw hex colours and any `rounded-*` class.
- The Selection Is Secondary Rule. Selection, chosen chips and pressed icon buttons take the secondary container (light blue fill, dark-blue text), never a side bar or an ink fill.
- The One Filled Button Rule. A view has at most one filled primary button.
- The State Layer Rule. Hover is an 8% tint of the content colour and press is 12%; rows hover to surface-container.
- The Wire Is Mono Rule. Values that came from the network or the page are set in the system mono stack; text the tool wrote is set in the system UI stack.
- The Time Column Rule. History rows keep the time in one fixed 58px mono column before the name; the name stays first in the DOM.
- The Guide Rule. Grouped list rows (under a day, Pinned, a Page Visit) indent 16px behind a 1px `border-border` hairline on their left, like a file tree. It marks nesting, not state.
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
- Do set section headings in 13px medium primary, with no rule beneath.
- Do separate key and value rows with outline-variant hairlines and drop the last one.
- Do put the scope and count in placeholders and headings ("Search 9 recordings…", "Response headers 6").
- Do use `tabular-nums` for times and counts.
- Do explain empty or limited data in one plain sentence, under a tonal icon disc.
Full: .impeccable/design-full.md (read a section when you need its detail)
