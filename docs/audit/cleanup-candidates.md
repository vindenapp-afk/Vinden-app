# Cleanup candidates — useless / duplicate / generated files

**Date:** 2026-10-01 · **Status:** cleanup executed (100 files removed, 1,172 → 1,072 tracked). Every item was confirmed by searching the repo for references, not just guessed.

## What was actually done, and corrections to the list below

Done: A1 (frontend + design-system lockfiles only), A2, A3, A4, A5, A7 (`settings.local.json` only), A8 (31 files), A9, and B1 (`mobile/android/` untracked; `android/` and `ios/` now gitignored).

**Not done, because the check showed they should stay:**
- **A1 (`backend/package-lock.json`):** kept. `infra/docker/Dockerfile.api` builds with `backend/` as context and runs `npm ci`, so the production image needs it. It is stale versus the root lockfile — regenerate it or change the Docker build to use the workspace root.
- **A6 (`design-system/.github/workflows/verify.yml`):** kept. ADR 0006 documents the nested workflows (also `backend/.github/{pr,cd}.yml`, `frontend/.github/…`) as inert-but-intended; the planned fix is to consolidate them into the root `.github/`, not delete them. The backend `cd.yml` holds deploy logic.
- **A10 (`design-system/src/theme/fonts.ts`):** kept. `HANDOVER.md` and `assets/fonts/README.md` document it as the design system's opt-in font loader — it is public API, not dead code.
- **A11 (`textToPortfolioBlocks`):** already removed from the code earlier; only docs still mention it.

Verified after cleanup: frontend 69/69 tests + build, backend 875/875 tests, mobile / design-system / backend typecheck clean.
Method notes: exact duplicates found by comparing git blob hashes; "unreferenced" found by a name search across all source (script: `.local/tools/find-unreferenced.js`, then each hit re-checked by exported name).

## A. Safe to delete (confirmed unused or redundant)

| # | What | Why | Size |
|---|---|---|---|
| A1 | `backend/package-lock.json`, `frontend/package-lock.json`, `design-system/package-lock.json` | This is an npm-workspaces repo: installs use only the **root** `package-lock.json`. The three sub-lockfiles are stale and contradict it (frontend says react 19.2.8, design-system 18.2.0, root 19.2.3). They can mislead tools and reviewers. | 1.3 MB |
| A2 | `frontend/src/data/{communityAdminData,companiesData,companyDashboardData,messagesData,notificationsData,jobsData,workData}.js` | Mock data left over from before the API wiring. None of their exports is imported anywhere (`jobsData`, `workData` have 0 importers; the others have 0 other files using their exports). | ~7 files |
| A3 | `frontend/src/components/BrandIcons.jsx`, `RateLimitToast.jsx` | Never imported. `RateLimitToast` was replaced by `state/ToastProvider.jsx`. | 2 files |
| A4 | `frontend/src/components/WorkPostCard.jsx` | Only referenced by `data/workData.js` (itself dead, A2). `WorkScreen` renders its own inline card. | 1 file |
| A5 | `frontend/reference/expo-api-lib/` (22 files) | A read-only snapshot of the old Expo app's API code, kept only to port from. The port is done and lives in `packages/api`. | 22 files |
| A6 | `design-system/.github/workflows/verify.yml` | GitHub only runs workflows in the **repo-root** `.github/`. This one never executes. Fold its checks into the root `ci.yml` if wanted. | 1 file |
| A7 | `design-system/.claude/settings.local.json` (+ `launch.json`) | Personal, machine-local tool settings committed by accident. | 2 files |
| A8 | 31 `.gitkeep` files in folders that now contain real files | Placeholders that have no purpose once the folder has content (full list: `for f in $(git ls-files \| grep .gitkeep)` where the folder is non-empty). | 31 files |
| A9 | `backend/src/modules/verification/schemas/verification.schema.ts` | Its three schemas are never imported. | 1 file |
| A10 | `design-system/src/theme/fonts.ts` | `useHatchFonts` is never used (mobile loads fonts elsewhere or not at all). | 1 file |
| A11 | `textToPortfolioBlocks` in `frontend/src/services/content.js` | Dead since the block editor replaced it (already on the backlog). | 1 function |

## B. Generated files that should not be tracked

| # | What | Why |
|---|---|---|
| B1 | `mobile/android/` (33 tracked files) | Produced by `expo prebuild` and regenerated on every SDK bump (it broke on SDK 57 and had to be rebuilt). Expo's recommended setup is to ignore it and regenerate. Decision needed: keep tracked (customised native code) or add `android/` to `mobile/.gitignore`. **Nothing native is customised today**, so ignoring is reasonable. |
| B2 | `mobile/dist/` (on disk, ignored) | Build output; already not tracked. |

## C. Duplicates that are intentional (leave, but know why)

- **~30 service shims:** `frontend/src/services/*.js` and `mobile/src/services/*.ts` are identical one-line `export * from '@hatch/api/…'` files. They exist so screens didn't have to change when logic moved to `packages/api`. They could be removed by importing `@hatch/api/x` directly, but that touches ~150 screens for no functional gain.
- `design-system/babel.config.js` = `mobile/babel.config.js` (identical). Each workspace needs its own; trivial.
- 7 `__init__.py` files in `backend/ai-service` are empty by convention.

## D. Worth a human decision (not clearly useless)

- **`docs/development/history/stage-*.md`** — 12 files, ~0.9 MB of per-stage build logs. Valuable as history, noisy as docs. Consider moving to a `docs/archive/` folder or a wiki.
- **`design-system` extras** — `HANDOVER.md`, `INDEX.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `DEFINITION_OF_DONE.md`, `CLAUDE.md`, `examples/`, `evals/`, `specs/` (40 files). Useful only if the design system will be published or worked on separately.
- **`design-system/App.tsx` + `app.json`** — a standalone Expo app for previewing the design system. Keep if you use it.
- **Large onboarding PNGs** — `mobile/assets/onboarding/all-set-illustration.png` (716 KB), `role-icons.png` (487 KB), `frontend/public/onboarding-allset.png` (401 KB). Re-export smaller (WebP/optimized PNG) to cut ~1 MB from each app.
- **`backend/ai-service/Research.md`** (67 KB) — research notes inside a service folder; move to `docs/` or drop.
- **`frontend/src/data/mockData.js` and friends still in use** (`mockData` 5 importers, `settingsData` 4, `commentsData`/`feedData`/`profileData`/`roleForms` 1 each) — part of the "transitional" mock layer; should shrink as screens go fully live.

## Totals if A + B1 are done

About **75 files and ~1.5 MB** of tracked content removed, with no behaviour change. Verify with the four checks already in CI: backend tests, frontend tests + build, mobile and design-system typecheck.
