---
name: AspectRatio
kind: atom
figmaNode: "824:1946"
code: src/atoms/AspectRatio.tsx
atoms: [Box]
---

# AspectRatio

Layout utility enforcing a fixed width/height ratio on its child (e.g.
media). Pure layout — no semantic tokens.

## Props
| prop | type | default |
|------|------|---------|
| ratio | number (width / height) | 16/9 |
| children | ReactNode | — |

Figma exposes named ratios (16:9, 1:1, 2:3); this atom takes a numeric ratio
directly (`1`, `16/9`, `2/3`) since that's what RN's `aspectRatio` style
expects, and it's strictly more flexible than a closed enum.
