---
name: Switch
kind: atom
figmaNode: "874:112258"
code: src/atoms/Switch.tsx
variants: []
sizes: [1, 2, 3]
atoms: []
---

# Switch

On/off toggle with an animated thumb. Practical subset: track colors only
(surface/soft/classic variant distinction deferred — always renders the
solid-accent-on track look).

## Props
| prop | type | default |
|------|------|---------|
| checked | boolean | false |
| onValueChange | (checked: boolean) => void | — |
| size | 1·2·3 | 2 |
| disabled | boolean | false |
| accessibilityLabel | string | — (**required**) |

## Tokens
Dimensions: size1 28×20, size2 35×20, size3 42×24. Track `border` (off) →
`accent.solid.bg` (on), animated via `motion.duration.fast`. Thumb `bg`
(page background) with `shadows.sm`. radius `full`.

## States
off · on · disabled (`opacity.disabled`).

## Accessibility
`accessibilityRole="switch"`, `accessibilityState.checked`.
