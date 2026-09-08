---
name: SegmentedControl
kind: component
figmaNode: "1515:71803"
code: src/components/SegmentedControl.tsx
atoms:
  - box    # → specs/atoms/box.md
  - text   # → specs/atoms/text.md
sizes: [1, 2, 3]
---

# SegmentedControl

Exclusive-choice control. Selected segment renders as a white "pill" over a
neutral track with dark text — the indicator is neutral, not accent-colored
(confirmed from Figma tokens: selected text = Neutral/Translucent/12).

## Anatomy
Track: `row`, `borderRadius=3`, `padding=0.5`, `backgroundColor=surfaceHover`.
Each segment: `flex=1`, `minHeight` by size (24/32/40), `borderRadius=2`.
Selected segment: `backgroundColor=surface` + `shadows.sm`.

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label }[] | — |
| value | string | — |
| onChange | (value: string) => void | — |
| size | 1·2·3 | 2 |
| disabled | boolean | false |

## Tokens
Text variant by size: `caption` / `label` / `bodyStrong`. Selected color
`text`, unselected `textMuted`.

## Accessibility
`accessibilityRole="tablist"` on the track, `"tab"` per segment with
`accessibilityState.selected`.
