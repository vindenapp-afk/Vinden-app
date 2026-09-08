# Hatch Design System (`@hatch/ui`)

A token-first design system for **Expo / React Native**, structured so both
developers and AI agents can build screens with 100% token accuracy.

## Quick start
```bash
npm install
npm start        # Expo — press i (iOS) / a (Android) to see the gallery
```

Use it in an app:
```tsx
import { HatchProvider, Button, PostCard } from '@hatch/ui';

<HatchProvider>
  <Button variant="primary" onPress={post}>Post</Button>
</HatchProvider>
```

## The three layers
| Layer | Where | Role |
|-------|-------|------|
| **Values** | `tokens/tokens.json` → `src/theme/tokens.ts` | Single source of truth (from Figma variables) |
| **Semantic + variants** | `src/theme/theme.ts`, `darkTheme.ts` | ~25 names devs actually use; dark mode = re-mapping |
| **Atoms & components** | `src/atoms`, `src/components` | Consume tokens only, no raw values |

## For AI agents
`CLAUDE.md` defines the retrieval + generation protocol. The `.md` knowledge base
(`INDEX.md`, `specs/`) lets an agent read only what a screen needs:

```
INDEX.md → component spec → mapped atom specs → tokens.md → generate
```

## Guardrails — `npm run verify` runs them all
- `build:tokens` — generates `src/theme/tokens.ts` from `tokens.json` (single source of truth; never hand-edit tokens.ts).
- `gen:index` — regenerates `INDEX.md` tables from spec frontmatter (registry can't drift).
- `typecheck` — token keys are union types; off-scale values won't compile.
- `lint:tokens` — fails on any raw hex/px in components (enforcement).
- `validate` — spec↔code contract: `code:` exists + exports the component; atoms referenced have specs.
- `check:contrast` — WCAG AA on semantic text/bg pairs, light + dark.
- `evals/` — golden-screen visual diff vs Figma (wire up when real frames land).
- `DEFINITION_OF_DONE.md` — nothing ships half-built.

## Updating tokens from Figma
1. Export Figma variables → update `tokens/tokens.json` (the ONLY place values live).
2. Run `npm run build:tokens`.
3. Semantic layer, components, and dark mode update automatically.

## Structure
```
tokens/          values (json + readable md)
src/theme/       primitives → semantic → provider
src/atoms/       Box Text Button Input Avatar Icon Badge
src/components/  Card PostCard FeedHeader
specs/           .md spec per atom/component (agent-readable)
scripts/         token lint
evals/           visual-diff harness
CLAUDE.md        generation protocol   INDEX.md  registry
```
> Tokens are Radix-based placeholders except the confirmed Figma values
> (`spacing.6=24`, `spacing.7=32`). Swap `tokens/tokens.json` when the full
> Figma foundations are available — everything else derives from it.
