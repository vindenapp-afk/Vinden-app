---
name: TextArea
kind: atom
figmaNode: "905:46932"
code: src/atoms/TextArea.tsx
variants: [surface, soft]
sizes: [1, 2, 3]
atoms: [Box, Text]
---

# TextArea

Multi-line input. Same token model as TextField, taller and `multiline`.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| label | string | — | |
| helperText | string | — | |
| errorText | string | — | |
| size | 1·2·3 | 2 | min-heights 48/64/80 |
| variant | surface·soft | surface | |
| editable | boolean | true | |
| ...TextInputProps (minus `multiline`) | | | |

## Tokens
Same as TextField: base from `controlColors.neutral[variant]`, focus →
`accent.solid.bg`, error → `danger`. radius `2`. `textAlignVertical="top"`.

## States
default · focus · error · disabled.

## Accessibility
`accessibilityLabel` = label.
