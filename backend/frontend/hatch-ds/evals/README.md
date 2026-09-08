# Evals — proving "100% accurate" is a number, not a hope

This is the verification layer. It answers: *when Claude generates a screen from
Figma, how close is it to the design?* — and catches regressions when tokens,
specs, or prompts change.

## Golden-screen harness
For each design we trust, store a pair in `evals/golden/<name>/`:
```
golden/feed/
├─ figma.png        # exported from Figma at 1x
├─ expected.tsx     # the known-good generated screen (using @hatch/ui)
└─ meta.json        # { "figmaNode": "3401:2100", "threshold": 0.02 }
```

## Workflow
1. **Author** — build the screen with the generation protocol (CLAUDE.md).
2. **Render** — screenshot the built screen (Expo web / detox / storycap).
3. **Diff** — pixel-compare render vs `figma.png`. Fail if diff > `threshold` (default 2%).
4. **Token audit** — assert every color/space value in `expected.tsx` resolves to a token (reuse `scripts/lint-tokens.js`).

## Why this matters
Without golden screens you cannot tell whether a change *improved* generation or
silently broke it. With them, accuracy is a CI gate you can trend over time —
the difference between a good design system and a god-tier one.

## Status
Harness stub only. Wire `run-visual-diff.js` to your screenshot tool (pixelmatch +
the render pipeline) once the real Figma frames are available.
