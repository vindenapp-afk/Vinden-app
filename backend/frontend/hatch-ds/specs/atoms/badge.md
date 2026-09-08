---
name: Badge
kind: atom
figmaNode: "718:2801"
code: src/atoms/Badge.tsx
variants: [solid, soft, surface, outline]
colors: [accent, neutral, error, success, warning]
sizes: [1, 2]
atoms: [Box, Text]
---

# Badge

Small status/count pill. Mirrors the Hatch (Radix Themes) model. Colors from
`theme.controlColors` (the variant engine).

> Practical subset: 5 colors (accent/neutral/error/success/warning). The full
> Figma Badge exposes the complete Radix color set (31 colors) — deferred.

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| variant | solid·soft·surface·outline | soft |
| color | accent·neutral·error·success·warning | neutral |
| size | 1·2 | 1 |

## Tokens
Colors from `theme.controlColors[color][variant]`. radius `1`, paddingX `2`,
paddingY size1 `0.5` / size2 `1`, font `caption`.

## Accessibility
Decorative by default; if it conveys critical count/status, wrap in a labelled parent.
