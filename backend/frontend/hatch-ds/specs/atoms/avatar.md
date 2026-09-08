---
name: Avatar
kind: atom
figmaNode: "TBD"
code: src/atoms/Avatar.tsx
variants: []
sizes: [sm, md, lg]
atoms: [Box, Text]
---

# Avatar

Circular user image with initials fallback when `uri` is missing or fails to load.

## Props
| prop | type | default |
|------|------|---------|
| uri | string | — |
| name | string | — (drives initials + a11y label) |
| size | sm·md·lg | md |

## Tokens
| part | token |
|------|-------|
| diameter | sizing sm 32 · md 40 · lg 56 |
| fallback bg | `surfaceActive` |
| initials color | `textMuted` |
| radius | `full` |
| initials font | sm `caption` · else `label` |

## States
- **image** → shows image
- **no image / load error** → initials (max 2 chars) or `?`

## Accessibility
`accessibilityRole="image"`, label = `"{name} avatar"`.
