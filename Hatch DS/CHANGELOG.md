# Changelog

All notable changes to `@hatch/ui`. Uses [Semantic Versioning](https://semver.org).

## [0.1.0] — 2026-07-12
Initial handover release.

### Added
- **Tokens** — `tokens/tokens.json` (source of truth) → generated `src/theme/tokens.ts`;
  semantic + variant theme (`theme.ts`, `darkTheme.ts`); `HatchProvider`.
- **Atoms** — Box, Text, Button, IconButton, Input, Avatar, Icon, Badge.
- **Components** — Card, PostCard, FeedHeader.
- **Example** — `examples/FeedScreen.tsx` reference screen (loading + empty states).
- **Knowledge base** — `CLAUDE.md`, generated `INDEX.md`, per-part specs in `specs/`.
- **Gates** — `npm run verify` (build:tokens, gen:index, typecheck, lint:tokens,
  validate, check:contrast), eslint, and a golden-screen visual-diff harness.
- **Handover** — CONTRIBUTING, HANDOVER, CI workflow, DEFINITION_OF_DONE.

### Known limitations
- Token **values are Radix-based placeholders** except confirmed `spacing.6=24`,
  `spacing.7=32`. Swap `tokens/tokens.json` with the real Figma export.
- Icon set is 6 placeholder glyphs — replace with the Hatch icon library.
- Component inventory is a starter set; more atoms/components needed for full app coverage.
- Screens not yet rendered on device/simulator; visual-diff fixtures not yet captured.
