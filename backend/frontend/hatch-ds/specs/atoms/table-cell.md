---
name: TableCell
kind: atom
figmaNode: "1050:84861"
code: src/atoms/TableCell.tsx
sizes: [1, 2, 3]
atoms: [Box, Text]
---

# TableCell

A single cell within a `Table`/`TableRow`. Tokens confirmed from Figma
(`_table-cell`). Practical subset: Figma's `type` variants (badge, switch,
button, slider, text field, code) aren't separately modeled — a TableCell
just renders its `children`; compose a `Badge`/`Switch`/etc. as the child
when a richer cell type is needed.

## Props
| prop | type | default |
|------|------|---------|
| children | ReactNode | — |
| size | 1·2·3 | 2 |
| justify | start·center·end | start |
| header | boolean | false — uses the `label` text variant instead of `body` |

## Tokens
paddingX by size `2/3/4`, min-height by size `36/44/56`. Bottom border `border`.
