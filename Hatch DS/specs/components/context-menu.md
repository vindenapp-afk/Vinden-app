---
name: ContextMenu
kind: component
figmaNode: "858:45025"
code: src/components/ContextMenu.tsx
atoms:
  - menu-item   # → specs/atoms/menu-item.md
sizes: [1, 2]
---

# ContextMenu

Same panel as DropdownMenu, but triggered by **long-press** — the standard
mobile adaptation of desktop right-click (there is no right-click on touch
devices). Shares the internal `_MenuPanel`/`_FloatingPanel` implementation
with DropdownMenu.

## Props
Identical to DropdownMenu (`trigger`, `options`, `onSelect`, `visible`, `onOpenChange`, `size`).

## Tokens
Same as DropdownMenu: `surface` bg, `border`, radius `4`, `shadows.md`.

## Accessibility
Trigger gesture is `onLongPress` instead of `onPress`. Otherwise identical to DropdownMenu.
