---
name: Table
kind: component
figmaNode: "1050:84861"
code: src/components/Table.tsx
atoms:
  - box   # → specs/atoms/box.md
---

# Table / TableRow

A bordered table wrapper and row. Practical subset: semantic table
primitives (matching Radix's own Table), not a data-grid — no sorting,
virtualization, or column resize. Compose rows of `TableCell`. For large
datasets, wrap in a `ScrollArea` (horizontal) or use `FlatList` instead.

## Anatomy
`Table` — `borderWidth=1`, `borderColor=border`, `borderRadius=1`, `overflow=hidden`.
`TableRow` — `flexDirection=row`; `backgroundColor=surfaceHover` when `header`, else `surface`.

## Props
**Table**: `children`.
**TableRow**: `children`, `header?: boolean`.

```tsx
<Table>
  <TableRow header>
    <TableCell header>Name</TableCell>
    <TableCell header justify="end">Posts</TableCell>
  </TableRow>
  <TableRow>
    <TableCell>Aisha</TableCell>
    <TableCell justify="end">128</TableCell>
  </TableRow>
</Table>
```
