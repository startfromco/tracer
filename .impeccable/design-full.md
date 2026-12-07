---
name: Tracer
description: A Chrome side panel for analytics QA that looks like a native part of Chrome, in Chrome DevTools' own dense toolbar-and-grid language.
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
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.25
  brand:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  dialog-title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 500
  view-title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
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

## Overview

Tracer is a Chrome side panel for analytics QA. It sits beside a live site, so it borrows Chrome DevTools' language (grey toolbars and tab strips, dense data grids, the blue row selection) and reads as part of the browser rather than a guest in it. Mode: Operate. Ambition shows as precision: DevTools' tokens and state layers applied to every atom, with every corner square, with the system font stack so the panel matches Chrome on each OS.

## Colors

Light and dark sets from Chrome's M3 palette; the `.dark` class swaps them. `prefers-contrast: more` raises muted text to full text and hairlines to the outline colour.

- **Surface** (#ffffff / #131314): the sidebar and main pane.
- **Surface container** (#f0f4f9 / #1e1f20): the rail, row hover, code and payload blocks, inline notices.
- **Surface container high** (#e9eef6 / #282a2c): search fields, inputs, switch tracks, dialog sheets.
- **Primary** (#0b57d0 / #a8c7fa): the one filled button, text buttons, active tab, section headings, focus ring, the capture lamp.
- **Primary container** (#d3e3fd / #0842a0): find matches and text selection.
- **Secondary container** (#cfe8fc / #1c3f66) with on-secondary (#1f1f1f / #e8eaed): selected rows, chosen chips, pressed icon buttons (their icon in primary), the Pending Restore notice.
- **Destructive / record** (#b3261e / #f2b8b5): destructive buttons, errors, the record dot and live icon.
- **Border** (outline-variant #c4c7c5 / #444746): hairlines and chip outlines. **Outline** (#747775 / #8e918f): outlined buttons and switch borders.
- **Code string / number** (#146c2e, #8e4ec6 / #6dd58c, #c9a4f5): JSON syntax colours, reading aids only.

All text pairs meet WCAG AA: text-muted on container-high is above 7:1, primary on surface above 6:1.

## Typography

System UI stack (`system-ui, -apple-system, "Segoe UI", Roboto`) for interface text; system mono stack (`ui-monospace, SFMono-Regular, Menlo, Consolas`) for wire values (keys, values, URLs, paths, hosts, methods, times). Body 12px/1.4. Labels 12px/500. Section headings 12px/500 in the text colour. Brand 13px/500. View titles 12px/500 in a 26px toolbar. Dialog titles 14px/500. The request title is 14px/500, mono when it is a wire name. Nothing below 12px; times and counts use `tabular-nums`.

## Layout

A 48px tonal rail (sidebar toggle at top; Console, Match patterns, Settings and theme at the bottom), a resizable sidebar, and the main pane (12px padding, 16px at the sides from 560px). Below 560px the sidebar overlays the main pane right of the rail and closes on selection. Rows are inset 8px from the sidebar edges.

## Elevation & Depth

Tonal, not shadowed. The rail and hovered rows sit on surface-container; fields on container-high. The dialog sheet is the one raised surface: container-high, shadow-xl, over the 45% black `.dialog-scrim`. Toasts use Sonner's default shadow with square corners.

## Shapes

None. Every corner is square: buttons, fields, rows, chips, switches, cards, dialogs, tooltips, toasts, and the lamp and record dots. No `rounded-*` class ships; `scripts/design-rules.test.ts` enforces it.

## Components

- **Buttons**: filled primary, filled destructive, outlined (outline border, primary text), text (primary text, 8% primary hover), all 24px and square; icon buttons are 24px squares with an 8%/12% state layer and the secondary container with a primary icon when pressed.
- **Search field**: 24px square field on the base surface in a hairline, leading 14px search icon, ringed with primary on focus; in the sidebar it sits on a grey filter strip.
- **Tabs**: 26px, sized to their label, on a grey strip with a hairline beneath; the active tab is primary text over a square 2px primary indicator. The Request Details strip runs full bleed across the main pane.
- **Filter chips**: 20px DevTools filter buttons, borderless; chosen ones take the secondary container.
- **History rows**: 24px full-bleed rows: time (58px mono column, muted), name, Vendor; hover to surface-container; selected rows take the secondary container. Day labels sit on a grey band between hairlines. Page Visit headers are square hover targets with the path in mono medium.
- **Recording rows**: Square two-line rows: time, host (mono medium) over length and counts.
- **Parameter table / list**: header row in muted medium labels; rows split by hairlines, the last one dropped; JSON values in square container blocks.
- **Switch**: 36×20 square track with outline border and a square thumb; checked fills primary with an on-primary thumb.
- **Dialog**: container-high sheet, square corners, 24px padding, shadow-xl, 20px title.
- **Tooltip**: inverse surface, square corners.
- **Empty state**: 48px secondary-container icon disc, medium title, one plain sentence, then the action.

## Do's and Don'ts

See the rules in DESIGN.md's map; they are the binding summary.
