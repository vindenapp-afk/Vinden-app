---
name: RadioGroup
kind: component
figmaNode: "854:31508"
code: src/components/RadioGroup.tsx
atoms:
  - radio   # → specs/atoms/radio.md
  - text    # → specs/atoms/text.md
sizes: [1, 2, 3]
variants: [surface, soft]
---

# RadioGroup

A set of mutually-exclusive `Radio` options with labels. Tokens confirmed
from Figma (group wrapper node, distinct from the individual `Radio` item).

## Anatomy
`gap=3` column of rows; each row `flexDirection=row`, `alignItems=center`,
`gap=2`: `Radio` + `Text variant=body`.

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label }[] | — |
| value | string | — |
| onChange | (value: string) => void | — |
| size | 1·2·3 | 2 |
| variant | surface·soft | surface |
| disabled | boolean | false |

## Accessibility
Each row's `Radio` carries `accessibilityRole="radio"` with `accessibilityLabel` = the option label.
