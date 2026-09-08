---
name: Card
kind: component
figmaNode: "827:6883"
code: src/components/Card.tsx
atoms:
  - box   # → specs/atoms/box.md
sizes: [1, 2, 3, 4, 5]
variants: [surface, classic, ghost]
---

# Card

Generic surface container. Tokens confirmed from Figma (re-extracted after an
earlier rate-limit).

## Props
| prop | type | default |
|------|------|---------|
| children | ReactNode | — |
| size | 1·2·3·4·5 | 1 |
| variant | surface·classic·ghost | surface |
| insetContent | boolean | false — removes padding for edge-to-edge content |
| interactive | boolean | false — wraps in Pressable, adds pressed opacity |
| onPress | () => void | — (only used when `interactive`) |

## Tokens (confirmed)
| size | padding | radius |
|------|---------|--------|
| 1 | `3` (12) | `4` (8) |
| 2 | `4` (16) | `4` (8) |
| 3 | `6` (24) | `5` (12) |
| 4 | `7` (32) | `5` (12) |
| 5 | `8` (40) | `6` (16) |

background: `panelDefault` (confirmed `#ffffffcc`, a distinct translucent
white from the generic `surface`/engine colors — Figma's `Panel/default`
token) for `surface`/`classic`; transparent for `ghost`. Border: semantic
`border`. `classic` adds `shadows.sm` (single-layer RN approximation of
Figma's 5-layer `shadow-2` stack — RN doesn't support multi-layer shadows).

## States
default · pressed (`opacity.pressed`, only when `interactive`).

## Accessibility
`accessibilityRole="button"` only when `interactive`; provide `accessibilityLabel` in that case.
