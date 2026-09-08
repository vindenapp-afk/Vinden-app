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
engine. Font is the **system monospace, per platform** — `Menlo` on iOS,
`monospace` (Droid Sans Mono) on Android, `monospace` on web. Figma specifies
a dedicated code font family, distinct from the Graphik body ramp (documented,
intentional: only `fontFamily` is overridden, size/lineHeight still come from
the `label` Text variant). Naming `Menlo` unconditionally is wrong — it does
not exist on Android and silently falls back to proportional Roboto.

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| variant | solid·soft·outline·ghost | soft |

## Tokens
Colors from `theme.controlColors.accent[variant]`. radius `1`, paddingX `1`.
