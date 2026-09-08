---
name: MenuItem
kind: atom
figmaNode: "854:34583"
code: src/atoms/MenuItem.tsx
sizes: [1, 2]
colors: [default, error]
atoms: [Box, Icon, Text]
---

# MenuItem

A single row within a Dropdown/Context menu panel. Not typically used standalone
— composed by `DropdownMenu`/`ContextMenu` via the internal `MenuPanel`.

## Props
| prop | type | default |
|------|------|---------|
| label | string | — |
| icon | IconName | — |
| onPress | () => void | — |
| color | default·error | default |
| disabled | boolean | false |
| size | 1·2 | 2 |

## Tokens
height by size `24/32`. paddingX `3`, radius `2`. pressed → `surfaceHover` bg.
color `error` → `dangerText` text + icon tint.

## Accessibility
`accessibilityRole="menuitem"`, `accessibilityLabel` = label.
