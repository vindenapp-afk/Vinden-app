---
name: Box
kind: atom
figmaNode: "n/a"
code: src/atoms/Box.tsx
variants: []
atoms: []
---

# Box

Layout primitive (Restyle `createBox`). Replaces `View`. All spacing/color/radius
props accept ONLY token keys — arbitrary numbers are a type error, which is the
guardrail that keeps layouts on-system.

## Common props
`flex`, `flexDirection`, `alignItems`, `justifyContent`, `gap` (spacing key),
`padding`/`margin` + edges (spacing key), `backgroundColor` (color token),
`borderRadius` (radius key), `borderWidth`, `borderColor` (color token).

## Tokens
Spacing keys `0–10`, radius keys `0–5`/`full`, semantic color tokens. See `tokens.md`.

## Notes
Use `gap` for spacing between children rather than margins. Never pass raw px.
