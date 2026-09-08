---
name: Button
kind: atom
figmaNode: "1230:17452"
code: src/atoms/Button.tsx
variants: [solid, soft, surface, outline, ghost]
colors: [accent, neutral, error, success, warning]
sizes: [1, 2, 3, 4]
atoms: [Box, Text]
---

# Button

Action control. Mirrors the Hatch (Radix Themes) model: `variant × color × size × state`.
Colors resolve from `theme.controlColors` (the variant engine); the component holds
behaviour + layout only.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| children | string | — | label (required) |
| variant | solid·soft·surface·outline·ghost | solid | |
| color | accent·neutral·error·success·warning | accent | |
| size | 1·2·3·4 | 2 | heights 24/32/40/48 |
| loading | boolean | false | spinner + `busy`, non-interactive |
| disabled | boolean | false | `opacity.disabled` |
| leading | ReactNode | — | leading icon |
| onPress | () => void | — | |

## Tokens (from theme.controlColors)
| variant | bg | fg | border |
|---------|----|----|--------|
| solid | color/9 | white (warning: dark) | color/9 |
| soft | color/3 | color/11 | — |
| surface | surface `#ffffffe5` | color/11 | neutral/6 |
| outline | transparent | color/11 | color/8 |
| ghost | transparent | color/11 | — |

radius `full` (pill) · paddingX by size `2/3/4/5` · font sm→`label`, lg→`bodyStrong`.

## States
default · pressed (`opacity.pressed`) · disabled · loading.

## Accessibility
`accessibilityRole="button"`, label defaults to text, `hitSlop=8`, ≥44pt targets at md+.
