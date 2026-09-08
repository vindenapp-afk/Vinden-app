---
name: PostCard
kind: component
figmaNode: "TBD"
code: src/components/PostCard.tsx
atoms:
  - avatar       # → specs/atoms/avatar.md
  - text         # → specs/atoms/text.md
  - icon-button  # → specs/atoms/icon-button.md (like/comment/share/more)
states: [default, loading, no-image, long-text]
---

# PostCard

A single post in the Hatch feed.

## Anatomy (top → bottom, container gap `4`)
1. **Header row** (`flexDirection=row`, `align=center`, `gap=3`)
   - `Avatar size=md`
   - column: `Text bodyStrong` (name) + `Text caption/textMuted` (timeAgo) — `flex=1`
   - `Icon name=more size=md color=textMuted` label "More options"
2. **Body** — `Text body` (wraps; no fixed height)
3. **Media (optional)** — Image `width=100%`, `aspectRatio=1.5`, `radius=3`
4. **Actions row** (`row`, `gap=6`) — like / comment / share, each `Icon md textMuted` + optional `Text caption` count

## Container tokens
`backgroundColor=surface`, `borderRadius=3`, `padding=4`.

## Props
| prop | type | notes |
|------|------|-------|
| author | { name, avatarUri? } | |
| timeAgo | string | |
| body | string | |
| imageUri | string? | omit → no-image state |
| likes / comments | number | |
| loading | boolean | shows skeleton |
| onLike / onComment / onShare | () => void | |

## States
- **default** — full post
- **loading** — skeleton: avatar circle + 2 name lines + 2 body lines, all `surfaceActive`
- **no-image** — media block omitted, layout still valid
- **long-text** — body wraps to N lines, container grows; never truncates silently

## Accessibility
Action rows are buttons with count-aware labels (e.g. "Like, 128 likes"). Avatar labelled by name.
