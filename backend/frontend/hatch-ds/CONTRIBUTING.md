# Contributing to `@hatch/ui`

This system stays accurate only if everyone follows the same loop. It is short.

## Golden rule
You describe **what** a thing is (`variant="primary"`, `padding={6}`, `color="textMuted"`),
never **how** it looks (`#30a46c`, `24`, `600`). The token layer owns the "how".

## Adding or changing a component — the loop

1. **Check `INDEX.md` first.** If the part already exists, compose it. Never re-implement.
2. **Spec before code.** Create `specs/atoms/<name>.md` or `specs/components/<name>.md` with
   frontmatter (`name`, `kind`, `code`, `variants`/`sizes`, `atoms`) and the Tokens + States
   tables. Copy the shape of an existing spec.
3. **Implement in `src/`** to mirror the spec exactly. Compose existing atoms. No raw values.
4. **Cover the states** the spec lists (happy, loading, empty, error, long-text as applicable).
5. **Add accessibility**: `accessibilityRole`, `accessibilityLabel`, ≥44pt touch targets.
6. **Run `npm run verify`.** It must be green before you open a PR.

## Adding or changing a token
- Edit **`tokens/tokens.json` only** — it is the single source of truth.
- Run `npm run build:tokens` to regenerate `src/theme/tokens.ts` (never hand-edit that file).
- Add a **semantic** token only if ≥2 components need it and no existing token fits.
  One-offs are not tokens — inline a layout number or add a component variant instead.

## Never do these
- ✗ Write a hex, px, or fontSize literal in `src/atoms` or `src/components`.
- ✗ Hand-edit `src/theme/tokens.ts` or the `AUTOGEN` blocks in `INDEX.md`.
- ✗ Import from `src/theme/tokens.ts` (Tier-1 primitives) in component code.
- ✗ Attach press handlers to a bare `Icon`/`Box` — use `Button`/`IconButton`/`Pressable`.
- ✗ Ship a component that fails any part of `DEFINITION_OF_DONE.md`.

## The gates (what CI runs)
`npm run verify` = `build:tokens → gen:index → typecheck → lint:tokens → validate → check:contrast`.
Plus `npm run lint` (eslint). A red gate blocks merge.

## For AI-assisted work
`CLAUDE.md` is the generation protocol. Point your agent at it; it enforces the same loop
(read `INDEX.md` → open only the needed specs → tokens → generate → self-check).
