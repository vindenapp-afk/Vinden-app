---
name: RadioCards
kind: component
figmaNode: "1503:64573"
code: src/components/RadioCards.tsx
atoms:
  - box    # → specs/atoms/box.md
  - text   # → specs/atoms/text.md
sizes: [1, 2, 3]
variants: [surface, classic]
---

# RadioCards

Mutually-exclusive selection rendered as bordered cards rather than small
circle+label rows. Tokens confirmed from Figma. Text sizes line up exactly
with the existing ramp: Figma's "2/Medium" (14/20) = our `label`, "3/Medium"
(16/24) = our `bodyStrong` — no approximation needed. Padding/radius-per-size
are a documented practical mapping (Figma exposed 4 padding values for 3 sizes).

## Anatomy
Column of cards, `gap=2`. Each card: `row`, `gap=3`, padding by size `3/4/6`,
`borderRadius` by size `3/4/4`, border = `border` (accent when selected).
Leading: small ring+dot indicator (16px). Trailing: `Text` label + optional
`Text caption` description.

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label, description? }[] | — |
| value | string | — |
| onChange | (value: string) => void | — |
| size | 1·2·3 | 2 |
| variant | surface·classic | surface |
| disabled | boolean | false |

## Accessibility
Each card is `accessibilityRole="radio"` with `accessibilityState.checked`.
