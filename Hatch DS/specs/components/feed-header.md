---
name: FeedHeader
kind: component
figmaNode: "TBD"
code: src/components/FeedHeader.tsx
atoms:
  - text         # → specs/atoms/text.md
  - avatar       # → specs/atoms/avatar.md
  - icon-button  # → specs/atoms/icon-button.md (compose)
states: [default]
---

# FeedHeader

Top bar of the feed screen.

## Anatomy
`row`, `justify=space-between`, `align=center`, `paddingX=4`, `paddingY=3`,
`backgroundColor=bg`, `borderBottomWidth=1 borderColor=border`.
- Left: `Text title color=accent` (brand/title)
- Right: `row gap=4` → `Icon plus lg` (compose) + `Avatar sm` (profile)

## Props
| prop | type | default |
|------|------|---------|
| title | string | "Hatch" |
| user | { name, avatarUri? } | — |
| onCompose / onProfile | () => void | — |

## Accessibility
Compose and profile are labelled buttons ("Compose post", "Open profile"), ≥44pt.
