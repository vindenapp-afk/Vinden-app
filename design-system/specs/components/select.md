---
name: Select
kind: component
figmaNode: "1157:42120"
code: src/components/Select.tsx
atoms:
  - box         # → specs/atoms/box.md
  - icon        # → specs/atoms/icon.md
  - menu-item   # → specs/atoms/menu-item.md
sizes: [1, 2, 3]
variants: [surface, soft]
---

# Select

A single-choice dropdown field. Reuses the internal `_FloatingPanel`
(positioning/backdrop) and `MenuItem` (option rows) — the same
infrastructure as `DropdownMenu`, since a Select is functionally a menu
bound to one value. Practical subset: `classic`/`ghost` variants and the
`accent`/`neutral`/`error` color axis are deferred (use `errorText` instead).

## Props
| prop | type | default |
|------|------|---------|
| options | { value, label }[] | — |
| value | string | — |
| onValueChange | (value: string) => void | — |
| placeholder | string | "Select…" |
| label | string | — |
| errorText | string | — |
| size | 1·2·3 | 2 |
| variant | surface·soft | surface |
| disabled | boolean | false |

## Tokens
Trigger base from `theme.controlColors.neutral[variant]`; border → `danger`
when `errorText` is set. Height by size `24/32/40`, radius by size `1/2/3`.
Panel: `surface` bg, `border`, radius `4`, `shadows.md`.

## Accessibility
Trigger is a `Pressable`; selecting an option closes the panel and calls `onValueChange`.
