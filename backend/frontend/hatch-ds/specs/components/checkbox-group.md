---
name: CheckboxGroup
kind: component
figmaNode: "1391:12671"
code: src/components/CheckboxGroup.tsx
atoms:
  - checkbox   # → specs/atoms/checkbox.md
  - text       # → specs/atoms/text.md
sizes: [1, 2, 3]
variants: [surface, soft]
---

# CheckboxGroup

A set of independently-toggleable `Checkbox` options with labels. Tokens
confirmed from Figma.

## Anatomy
`gap=3` column of rows; each row `flexDirection=row`, `alignItems=center`,
`gap=2`: `Checkbox` + `Text variant=body`.

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label }[] | — |
| value | string[] | — |
| onChange | (value: string[]) => void | — |
| size | 1·2·3 | 2 |
| variant | surface·soft | surface |
| disabled | boolean | false |

## Accessibility
Each row's `Checkbox` carries `accessibilityRole="checkbox"` with `accessibilityLabel` = the option label.
