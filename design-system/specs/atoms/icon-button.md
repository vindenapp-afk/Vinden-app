---
name: IconButton
kind: atom
figmaNode: "889:141070"
code: src/atoms/IconButton.tsx
variants: [solid, soft, surface, outline, ghost]
colors: [accent, neutral, error, success, warning]
sizes: [1, 2, 3, 4]
atoms: [Box, Text, Icon]
---

# IconButton

Square icon action. Mirrors the Hatch (Radix Themes) model. Defaults to a
ghost/neutral tappable icon. Use for any icon-only action — never attach press
handlers to a bare `Icon`.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| name | IconName | — | required |
| accessibilityLabel | string | — | **required** (icon-only must announce) |
| onPress | () => void | — | |
| variant | solid·soft·surface·outline·ghost | ghost | |
| color | accent·neutral·error·success·warning | neutral | |
| size | 1·2·3·4 | 2 | square 24/32/40/48 |
| count | number | — | optional trailing count (app pattern) |
| disabled | boolean | false | |

## Tokens
Colors from `theme.controlColors[color][variant]`. radius by size `1/2/2/3`.
Icon tinted with the variant `fg`. Touch target clamped to ≥44pt.

## States
default · pressed (`opacity.pressed`) · disabled.

## Accessibility
`accessibilityRole="button"`, label required, `hitSlop=8`, ≥44pt target.
