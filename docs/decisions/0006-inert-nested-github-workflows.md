# 0006 — Nested `.github/workflows` are currently inert (finding, not fixed)

**Status:** Accepted (as a known limitation) · 2026-09

## Context

CI workflows exist inside each package:

- `backend/.github/workflows/{pr,cd}.yml`
- `frontend/.github/workflows/…`
- `design-system/.github/workflows/verify.yml`

GitHub Actions **only discovers workflows in the repository-root `.github/workflows/`**.
There is no root `.github/`, so **none of these workflows currently run** — a
side effect of concatenating three repos (0001).

The `backend/` workflows assume `backend/` as the working directory. They
reference `ai-service/…` relative to it, and `../infra/…` since `infra/` was
hoisted to the repo root (see [0007](0007-hoist-infra-to-repo-root.md)).

## Decision

**Do not change this in the restructuring pass.** Wiring CI back on (by moving
workflows to a root `.github/workflows/` and rewriting their paths / adding
`working-directory` / `paths` filters per package) is a behaviour change and
deserves its own focused change with a green first run.

## Consequences

- Documented so it is not mistaken for working CI.
- Contributors must run `lint` / `typecheck` / `test` locally per package until CI
  is reinstated.
- Follow-up: create root `.github/workflows/` with one workflow per package,
  path-filtered, each `working-directory` set to its package.
