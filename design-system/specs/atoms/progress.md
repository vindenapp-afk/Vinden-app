---
name: Progress
kind: atom
figmaNode: "1523:9518"
code: src/atoms/Progress.tsx
sizes: [1, 2, 3]
atoms: [Box]
---

# Progress

Determinate/indeterminate bar. Track/fill reuse the existing `accentSubtle`/
`accent` semantic pair (confirmed to match Figma's Product/3 track + Product/9
fill exactly).

## Props
| prop | type | default |
|------|------|---------|
| value | number (0-100) | 0 — ignored when `indeterminate` |
| size | 1·2·3 | 2 |
| indeterminate | boolean | false |
| accessibilityLabel | string | — |

## Tokens
track height by size `4/6/8`. track `accentSubtle`, fill `accent`. radius `full`.
Indeterminate: a 40%-wide bar slides via `Animated`, 1200ms loop.

## Accessibility
`accessibilityRole="progressbar"`, `accessibilityValue={{min:0,max:100,now}}` when determinate.
