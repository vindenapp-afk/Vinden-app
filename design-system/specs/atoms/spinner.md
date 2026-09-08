---
name: Spinner
kind: atom
figmaNode: "1345:78654"
code: src/atoms/Spinner.tsx
sizes: [1, 2, 3]
atoms: []
---

# Spinner

Loading indicator. Practical subset: a rotating ring (accent arc over an
`accentSubtle` track), not the exact 8-blade Radix design — that needs
SVG/Skia for pixel parity and is deferred.

## Props
| prop | type | default |
|------|------|---------|
| size | 1·2·3 | 2 |
| accessibilityLabel | string | "Loading" |

## Tokens
diameter by size `12/16/20`. Ring `accentSubtle`, active arc `accent`.
Continuous rotation, 800ms/turn (spinner-specific constant, not a semantic
motion token — it's a loop, not a state transition).

## Accessibility
`accessibilityRole="progressbar"` with a label (announces "Loading" by default).
