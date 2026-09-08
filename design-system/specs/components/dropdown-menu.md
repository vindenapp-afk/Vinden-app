---
name: DropdownMenu
kind: component
figmaNode: "865:81305"
code: src/components/DropdownMenu.tsx
atoms:
  - menu-item   # → specs/atoms/menu-item.md
sizes: [1, 2]
---

# DropdownMenu

A menu of actions, triggered by pressing the `trigger` element. Floating panel
positioning + backdrop are handled by the internal `_FloatingPanel`/`_MenuPanel`
helpers (not separately specced — implementation detail shared with
ContextMenu, Popover, HoverCard).

## Props
| prop | type | default |
|------|------|---------|
| trigger | ReactElement | — |
| options | { value, label, icon?, color?, disabled? }[] | — |
| onSelect | (value: string) => void | — |
| visible | boolean | — (controlled) |
| onOpenChange | (visible: boolean) => void | — |
| size | 1·2 | 2 |

## Tokens
Panel: `surface` bg, `border` (1), radius `4`, `shadows.md`, min-width 180.

## Accessibility
Backdrop press or `onRequestClose` dismisses. Each item is a `menuitem` (see MenuItem spec).
