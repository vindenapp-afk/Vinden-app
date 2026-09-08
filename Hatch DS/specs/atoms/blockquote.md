---
name: Blockquote
kind: atom
figmaNode: "854:33838"
code: src/atoms/Blockquote.tsx
atoms: [Box, Text]
---

# Blockquote

Indented, accent-bordered quote. Practical subset: exposes our existing
`Text` variant names (`body`, `title`, `heading`…) rather than Figma's
parallel numeric 1-9 type scale — avoids introducing a second, inconsistent
sizing system for one component.

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| variant | Text variant | body |

## Tokens
Accent bar: `width=3`, `borderRadius=full`, `backgroundColor=accent`.
Text: `color=textMuted`, `gap=3` from the bar.
