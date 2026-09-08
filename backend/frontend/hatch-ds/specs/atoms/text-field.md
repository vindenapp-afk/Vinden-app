---
name: TextField
kind: atom
figmaNode: "1157:42120"
code: src/atoms/TextField.tsx
variants: [surface, soft]
sizes: [1, 2, 3]
atoms: [Box, Text]
---

# TextField

Single-line input. Practical subset: `variant` surface/soft (classic + ghost
deferred); `color` always accent-on-focus / danger-on-error (neutral/error
color prop deferred — use `errorText` instead).

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| label | string | — | also the a11y label |
| helperText | string | — | hidden when error present |
| errorText | string | — | switches border to `danger` |
| size | 1·2·3 | 2 | heights 24/32/40 |
| variant | surface·soft | surface | base = `theme.controlColors.neutral[variant]` |
| editable | boolean | true | false → disabled styling |
| ...TextInputProps | | | placeholder, value, onChangeText, etc. |

## Tokens
Base bg/border from the variant engine (`controlColors.neutral.surface` /
`.soft`). Border overrides: focus → `controlColors.accent.solid.bg`; error →
`danger`. radius by size `1/2/3`. Font size by size `12/14/16`.

## States
default · focus (accent border) · error (danger border + message) · disabled.

## Accessibility
`accessibilityLabel` = label.
