---
name: Popover
kind: component
figmaNode: "872:104214"
code: src/components/Popover.tsx
atoms:
  - box   # → specs/atoms/box.md
sizes: [1, 2, 3, 4]
---

# Popover

Floating panel of arbitrary content, triggered by pressing the `trigger`
element. Positioning/backdrop via the internal `_FloatingPanel` helper.

## Props
| prop | type | default |
|------|------|---------|
| trigger | ReactElement | — |
| children | ReactNode | — |
| visible | boolean | — (controlled) |
| onOpenChange | (visible: boolean) => void | — |
| size | 1·2·3·4 | 2 |
| insetContent | boolean | false |

## Tokens
`surface` bg, `border` (1), radius by size `3/4/5/6`, padding by size
`3/4/6/7` (0 when `insetContent`), max-width 320, `shadows.md`.

## Accessibility
Backdrop press or `onOpenChange(false)` dismisses.
