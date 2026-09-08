---
name: Tag
kind: atom
figmaNode: "3818:89671"
code: src/atoms/Tag.tsx
sizes: [sm, md, lg]
atoms: [Box, Text]
---

# Tag

Filter/selection chip. Uses named sizes (Small/Medium/Large) per Figma, not
the numeric 1-4 scale used elsewhere in the system.

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| size | sm·md·lg | md |
| selected | boolean | false |
| onPress | () => void | — (optional; renders non-interactive if omitted) |

## Tokens
selected → `controlColors.accent.soft`; unselected → `controlColors.neutral.outline`.
height by size `20/28/34`, paddingX `1/2/3`, radius `full`.

## States
default · selected · pressed (when `onPress` provided).

## Accessibility
When pressable: `accessibilityRole="button"`, `accessibilityState.selected`.
