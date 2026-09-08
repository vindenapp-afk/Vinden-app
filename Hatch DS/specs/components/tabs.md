---
name: Tabs
kind: component
figmaNode: "1138:64757"
code: src/components/Tabs.tsx
atoms:
  - box    # → specs/atoms/box.md
  - text   # → specs/atoms/text.md
sizes: [1, 2]
---

# Tabs

Horizontal tab bar with an underline indicator. Confirmed distinct from
`SegmentedControl`: the active tab's **text** is accent-colored (Figma:
Product/Solid/10,12), not just darkened neutral — SegmentedControl's
indicator is a neutral pill instead.

## Anatomy
`row`, `borderBottomWidth=1` `borderColor=border` (base track). Each tab:
`minHeight` by size (32/40), `paddingHorizontal=3`, `borderBottomWidth=2`
(accent when selected, transparent otherwise).

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label }[] | — |
| value | string | — |
| onChange | (value: string) => void | — |
| size | 1·2 | 2 |
| disabled | boolean | false |

## Tokens
Text variant by size `caption`/`label`. Selected color `accentText`, else `textMuted`.

## Accessibility
`accessibilityRole="tablist"` on the container, `"tab"` per item with `accessibilityState.selected`.
