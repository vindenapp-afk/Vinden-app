---
name: ScrollArea
kind: atom
figmaNode: "1122:53500"
code: src/atoms/ScrollArea.tsx
atoms: []
---

# ScrollArea

A scrollable region. Deliberate practical-subset decision: delegates actual
scrollbar rendering to the OS (React Native's native scroll indicators)
rather than a custom JS-driven overlay matching Figma's exact translucent
thumb/track colors (`Neutral/Translucent/3` track, `/8` thumb). React
Native has no public hook to restyle scroll indicators, and native
indicators are already familiar, expected mobile UX — a fully custom
overlay scrollbar would be a disproportionate undertaking for the visual
gain. This is documented, not silently dropped.

## Props
Extends `ScrollViewProps`, plus:
| prop | type | default |
|------|------|---------|
| scrollbars | vertical·horizontal·both | both |

## Notes
`scrollbars="horizontal"` sets `horizontal={true}` and hides the vertical
indicator (and vice versa); `"both"` shows whichever axis actually scrolls.
