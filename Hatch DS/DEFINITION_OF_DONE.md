# Definition of Done

A component/atom is **done** only when every box is checked. Partial work is not done.

## 1. Spec
- [ ] `specs/…/<name>.md` exists with frontmatter (name, figmaNode, code path, atoms/variants).
- [ ] Tokens table binds every visual property to a semantic token.
- [ ] States section lists happy + loading + empty + error + overflow (as applicable).
- [ ] Anatomy documented (composition order + spacing tokens).

## 2. Code
- [ ] Implemented in `src/…` and mirrors the spec exactly.
- [ ] Zero raw values (`npm run lint:tokens` passes).
- [ ] Composes existing atoms — no re-implementation.
- [ ] `npm run typecheck` passes.

## 3. Accessibility
- [ ] Interactive parts have `accessibilityRole` + `accessibilityLabel`.
- [ ] Touch targets ≥ 44×44pt.
- [ ] Text/background token pair meets WCAG AA contrast.
- [ ] Respects Dynamic Type and reduced motion.

## 4. States
- [ ] All states from the spec are implemented and visible in the gallery / stories.

## 5. Registry + docs
- [ ] Added to `INDEX.md`.
- [ ] Appears in the demo gallery (`App.tsx`) or a story.

## 6. Verification
- [ ] Visual diff vs Figma export ≤ 2% (see `evals/`).
