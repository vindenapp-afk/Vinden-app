---
name: Icon
kind: atom
figmaNode: "TBD"
code: src/atoms/Icon.tsx
variants: []
sizes: [sm, md, lg]
registry: [heart, comment, share, more, plus, check]
atoms: []
---

# Icon

Glyph from a typed registry (`ICONS`). `name` is a union type — unknown icons
are compile errors. Replace path data with the real Hatch icon set.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| name | IconName | — | required |
| size | sm·md·lg | md | 16 / 20 / 24 |
| color | semantic color token | text | |
| accessibilityLabel | string | — | REQUIRED when icon stands alone (icon-only button) |

## Tokens
size → `sizing.icon*`; color → semantic token; strokeWidth 2.

## Accessibility
Decorative (inside a labelled control) → omit label, role `none`.
Standalone/meaningful → provide `accessibilityLabel`, role `image`.
