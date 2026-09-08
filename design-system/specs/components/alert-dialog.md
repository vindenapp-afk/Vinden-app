---
name: AlertDialog
kind: component
figmaNode: "800:3697"
code: src/components/AlertDialog.tsx
atoms:
  - box      # → specs/atoms/box.md
  - text     # → specs/atoms/text.md
  - button   # → specs/atoms/button.md
sizes: [3, 4]
---

# AlertDialog

A `Dialog` specialized for destructive/blocking confirmations. Composed of
Dialog + title + optional description + Cancel/Action buttons.

## Anatomy
`gap=4` column: title (`heading` variant, weight overridden to 700 — the
Figma title uses Typography/6/**Bold**, which our base ramp doesn't model as
a separate weight; documented single-component deviation) → optional
description (`body`, `textMuted`) → button row (`row`, `justify=flex-end`,
`gap=3`): Cancel (`soft`/`neutral`) + Action (`accent` or `error` if `destructive`).

## Props
| prop | type | default |
|------|------|---------|
| visible | boolean | — |
| onRequestClose | () => void | — |
| title | string | — |
| description | string | — |
| cancelLabel | string | "Cancel" |
| actionLabel | string | — |
| onCancel | () => void | — (defaults to `onRequestClose`) |
| onAction | () => void | — |
| destructive | boolean | false |
| size | 3·4 | 3 |

## Accessibility
Inherits Dialog's `accessibilityViewIsModal`; `accessibilityLabel` = `title`.
