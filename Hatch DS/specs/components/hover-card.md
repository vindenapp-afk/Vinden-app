---
name: HoverCard
kind: component
figmaNode: "872:101929"
code: src/components/HoverCard.tsx
atoms:
  - box   # → specs/atoms/box.md
sizes: [1, 2, 3]
---

# HoverCard

Floating preview panel. **Mobile adaptation:** there is no hover on touch
devices, so this triggers on **long-press** rather than pointer-hover — a
deliberate, documented deviation from the desktop Figma interaction.
Otherwise mirrors the Hatch (Radix Themes) token model.

## Props
| prop | type | default |
|------|------|---------|
| trigger | ReactElement | — |
| children | ReactNode | — |
| visible | boolean | — (controlled) |
| onOpenChange | (visible: boolean) => void | — |
| size | 1·2·3 | 2 |

## Tokens
`surface` bg, `border` (1), radius by size `3/5/5`, padding by size `3/4/6`,
max-width 280, `shadows.sm` (Figma notes a "subtle" shadow vs Popover's `md`).

## Accessibility
Backdrop press or `onOpenChange(false)` dismisses.
