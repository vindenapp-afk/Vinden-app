---
name: Text
kind: atom
figmaNode: "TBD"
code: src/atoms/Text.tsx
variants: [display, heading, title, body, bodyStrong, label, caption]
atoms: []
---

# Text

All typography. Restyle `createText` — `variant` selects a role, `color` is a semantic token.

## Props
| prop | type | default | notes |
|------|------|---------|-------|
| variant | see variants | body | maps to type ramp |
| color | semantic color token | per-variant | e.g. `text`, `textMuted` |
| numberOfLines | number | — | for truncation |

## Tokens
Type ramp from `tokens.md` (size / line-height / weight). Default color: `text`; `caption` defaults to `textMuted`.

## States
- **overflow** → set `numberOfLines` + rely on wrapping; never fixed heights on text.
- Respects OS Dynamic Type automatically.

## Accessibility
Inherits `accessibilityRole="text"`. Do not lock font sizes outside the ramp.
