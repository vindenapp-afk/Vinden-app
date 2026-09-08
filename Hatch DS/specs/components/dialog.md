---
name: Dialog
kind: component
figmaNode: "865:80083"
code: src/components/Dialog.tsx
atoms:
  - box   # → specs/atoms/box.md
sizes: [1, 2, 3, 4]
---

# Dialog

Centered modal panel. Tokens confirmed from Figma (re-extracted after an
earlier rate-limit).

## Props
| prop | type | default |
|------|------|---------|
| visible | boolean | — |
| onRequestClose | () => void | — |
| size | 1·2·3·4 | 3 |
| insetContent | boolean | false |
| children | ReactNode | — |
| accessibilityLabel | string | — |

## Tokens
width by size `332/432/432/482` (clamped to 92% of screen width). `panelSolid`
bg (opaque `#ffffff` — distinct from Card's translucent `panelDefault`),
radius `5`, padding `6` (0 when `insetContent`), `shadows.lg` (single-layer
approximation of Figma's `shadow-6`, its largest elevation tier). Backdrop:
`overlay` semantic color, dismiss on press.

## Accessibility
`accessibilityViewIsModal`. Backdrop press and `onRequestClose` both dismiss.
