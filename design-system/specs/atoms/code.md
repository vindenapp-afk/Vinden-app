---
name: Code
kind: atom
figmaNode: "1129:82795"
code: src/atoms/Code.tsx
variants: [solid, soft, outline, ghost]
atoms: [Box, Text]
---

# Code

Inline monospace code chip. Colors from the shared `controlColors.accent`
engine. Font is **Menlo** — Figma specifies a dedicated code font family,
distinct from the Graphik body ramp (documented, intentional: only
`fontFamily` is overridden, size/lineHeight still come from the `label`
Text variant).

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| variant | solid·soft·outline·ghost | soft |

## Tokens
Colors from `theme.controlColors.accent[variant]`. radius `1`, paddingX `1`.
