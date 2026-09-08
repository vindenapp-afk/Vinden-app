---
name: Radio
kind: atom
figmaNode: "851:29635"
code: src/atoms/Radio.tsx
variants: [surface, soft]
sizes: [1, 2, 3]
atoms: [Box]
---

# Radio

Single circular selection control. Pure control — a parent (`RadioGroup`)
manages exclusivity across a set. Practical subset: `classic` variant
deferred. Tokens confirmed from Figma (re-extracted).

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| selected | boolean | false | |
| onSelect | () => void | — | |
| size | 1·2·3 | 2 | box 14/16/20px |
| variant | surface·soft | surface | |
| disabled | boolean | false | |
| accessibilityLabel | string | — | **required** |

## Tokens
Ring + dot model (not a filled circle): outer border `accent.solid.bg` when
selected else `border`; outer bg is `accent.soft.bg` for the soft variant when
selected, else `surface`; inner dot always `accent.solid.bg`, sized 50% of the box.

radius `full`. Touch target padded to ≥44pt.

## States
default · pressed (`opacity.pressed`) · disabled.

## Accessibility
`accessibilityRole="radio"`, `accessibilityState.checked` reflects `selected`.
