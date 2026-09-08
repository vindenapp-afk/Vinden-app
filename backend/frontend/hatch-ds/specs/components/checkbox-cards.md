---
name: CheckboxCards
kind: component
figmaNode: "1501:59323"
code: src/components/CheckboxCards.tsx
atoms:
  - box    # → specs/atoms/box.md
  - text   # → specs/atoms/text.md
  - icon   # → specs/atoms/icon.md
sizes: [1, 2, 3]
variants: [surface, classic]
---

# CheckboxCards

Independently-toggleable multi-select rendered as bordered cards — same
anatomy as `RadioCards` with a square check indicator and array value.
Tokens confirmed from Figma.

## Anatomy
Same as RadioCards, but the leading indicator is a 16px square with a check
icon when selected (vs. a ring+dot).

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label, description? }[] | — |
| value | string[] | — |
| onChange | (value: string[]) => void | — |
| size | 1·2·3 | 2 |
| variant | surface·classic | surface |
| disabled | boolean | false |

## Accessibility
Each card is `accessibilityRole="checkbox"` with `accessibilityState.checked`.
