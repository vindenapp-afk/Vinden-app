# Hatch Design System — generation protocol

This repo is a design system for Expo / React Native, structured so an agent can
build new screens and components with **100% token accuracy** while reading the
**minimum** context. Follow this protocol exactly.

## Architecture (3 layers)
1. **Values** — `tokens/tokens.json` (source of truth) → `src/theme/tokens.ts` (primitives) → semantic layer in `src/theme/theme.ts` + `darkTheme.ts`.
2. **Specs (`.md`)** — `specs/atoms/*` and `specs/components/*`. Small, self-contained, token-bound. This is what you READ.
3. **Code** — `src/atoms/*` and `src/components/*`. Mirrors the specs 1:1.

## Retrieval protocol — DO NOT read the whole repo
When asked to build or edit a screen/component:
1. **Read `INDEX.md`** — the full inventory of atoms + components (cheap, always first).
2. **Identify** which existing components/atoms the target needs.
3. **Open ONLY** those `specs/components/*.md`, then ONLY the `specs/atoms/*.md` they map to (each component spec lists its atoms).
4. **Read `tokens/tokens.md`** for exact values.
5. Do **not** open unrelated specs or source files.

This hop-based retrieval (INDEX → component → mapped atoms → tokens) keeps context
small no matter how large the system grows. The component→atom mapping is the boundary.

## Generation rules — non-negotiable
- **No raw values.** Never write a hex color, px number, or fontSize literal in `src/`. Use semantic tokens only (`backgroundColor="surface"`, `padding={6}`, `<Text variant="body">`). Spacing/radius props take numeric scale keys (`padding={6}` = 24px); an off-scale key like `padding={17}` is a TS error. The only allowed raw numbers are layout structurals: `flex`, `aspectRatio`, `width`/`height`, `borderWidth`.
- **Reuse, never re-implement.** If an atom/component exists in `INDEX.md`, compose it. Never rebuild a Button.
- **Unknown part → spec first.** If the screen needs something not in `INDEX.md`: STOP, write its `specs/…/*.md`, add a row to `INDEX.md`, THEN implement in `src/`.
- **Semantic over literal.** `color="textMuted"`, never `color="neutral11"`. Never import from `src/theme/tokens.ts` in app/component code.
- **Every atom gets a11y** — `accessibilityRole`, `accessibilityLabel`, and a ≥44pt touch target for anything interactive.
- **Every component covers states** — happy, loading (skeleton), empty, error, long-text/overflow. See the spec's States section.

## Definition of Done
A component is done only when it satisfies the [component acceptance requirements](../docs/DEVELOPMENT.md#coding-and-design-workflow) and [quality checks](../docs/QUALITY.md#performance-design-and-accessibility). Partial = not done. The earlier checklist is preserved in the historical documentation archive.

## Self-check (run before declaring finished)
Run `npm run verify` — it chains all gates below and must be green:
- `build:tokens` — regenerates `src/theme/tokens.ts` from `tokens.json` (never hand-edit tokens.ts).
- `gen:index` — regenerates the `INDEX.md` tables from spec frontmatter (never hand-edit between markers).
- `typecheck` — token keys are union types; off-scale values won't compile.
- `lint:tokens` — no raw hex/px in `src/atoms|components`.
- `validate` — every spec's `code:` exists + exports the component; referenced atoms have specs.
- `check:contrast` — semantic text/bg pairs meet WCAG AA in light and dark.

Also confirm: every reused atom matches its spec; new parts have a spec + frontmatter; all spec states implemented.

## Keeping tokens lean
Big primitive base, tiny semantic surface. Do not add a semantic color unless it is
used by ≥2 components and cannot be expressed with an existing one. One-offs are not tokens.
