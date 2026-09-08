---
name: DataList
kind: component
figmaNode: "1522:21778"
code: src/components/DataList.tsx
atoms:
  - box    # → specs/atoms/box.md
  - text   # → specs/atoms/text.md
sizes: [1, 2, 3]
---

# DataList

Label/value list. Same size-to-text-variant approximation as Callout (see
its Notes) — Regular-weight Figma type mapped onto our closest ramp steps.

## Props
| prop | type | default |
|------|------|---------|
| items | { label, value }[] | — |
| size | 1·2·3 | 2 |
| orientation | horizontal·vertical | horizontal |

## Anatomy
Per item: horizontal → `row`, `justify=space-between` (label left, value right);
vertical → `column`, label above value. Gap between items by size `2/3/4`.

## Tokens
label always `textMuted`; value `text`. Text variant by size:
label `caption/label/bodyStrong`, value `caption/body/bodyStrong`.
