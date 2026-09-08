---
name: Callout
kind: component
figmaNode: "825:5018"
code: src/components/Callout.tsx
atoms:
  - box    # → specs/atoms/box.md
  - icon   # → specs/atoms/icon.md
  - text   # → specs/atoms/text.md
sizes: [1, 2, 3]
---

# Callout

Icon + text banner. Practical subset: text sizing approximated onto the
existing `caption`/`body`/`bodyStrong` variants rather than a new size-1-3
type ramp (Callout is Regular-weight only in Figma; our `body`/`bodyStrong`
differ slightly in weight — acceptable for this pass, revisit if pixel parity
is required).

## Props
| prop | type | default |
|------|------|---------|
| children | string | — |
| icon | IconName | — |
| size | 1·2·3 | 2 |
| variant | soft·surface·outline | soft |
| color | accent·neutral·error·success·warning | accent |

## Tokens
Colors from `theme.controlColors[color][variant]`. padding by size `2/3/4`.
radius by size `3/4/5`. Icon tinted with the resolved `fg`.

## Accessibility
Renders as a static banner; if urgent, wrap with an `accessibilityLiveRegion`
at the call site.
