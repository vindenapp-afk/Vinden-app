---
name: Checkbox
kind: atom
figmaNode: "837:25737"
code: src/atoms/Checkbox.tsx
variants: [surface, soft]
sizes: [1, 2, 3]
atoms: [Box, Icon]
---

# Checkbox

Single check control. Pure control — no built-in label; compose with `Text` for
labelled rows. Practical subset: `classic` variant (inner-shadow gradient) is
deferred; `surface`/`soft` cover the common cases.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| checked | boolean | false | |
| indeterminate | boolean | false | takes priority over `checked` visually |
| onValueChange | (checked: boolean) => void | — | |
| size | 1·2·3 | 2 | box 14/16/20px |
| variant | surface·soft | surface | |
| disabled | boolean | false | |
| accessibilityLabel | string | — | **required** |

## Tokens
| state | bg | border | icon |
|-------|----|--------|------|
| unchecked | `neutral.surface.bg` | `border` | — |
| checked (surface) | `accent.solid.bg` | `accent.solid.border` | check, white |
| checked (soft) | `accent.soft.bg` | `accent.soft.border` (transparent) | check, `accent.soft.fg` |
| indeterminate | same as checked | same | `minus` icon instead of check |

radius: size1→`1`, size2/3→`2`. Touch target padded to ≥44pt.

## States
default · pressed (`opacity.pressed`) · disabled.

## Accessibility
`accessibilityRole="checkbox"`, `accessibilityState.checked` is `'mixed'` when indeterminate.
