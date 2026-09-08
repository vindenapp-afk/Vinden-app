# 0007 — Hoist `infra/` to the repo root

**Status:** Accepted · 2026-09

## Context

`infra/` lived inside `backend/` (an artefact of the backend once being its own
repo — ADR 0001). Its contents are **platform-wide**, not backend code:

- `infra/terraform/` — provisions the entire AWS stack (VPC, ECS, ECR, Neon,
  ElastiCache, S3, Secrets Manager). Nothing NestJS about it.
- `infra/observability/` — Grafana dashboards + Prometheus/Alertmanager rules for
  the whole platform.
- `infra/docker/` — `docker-compose.yml` (local Postgres/Redis/MinIO/Mailhog) and
  `Dockerfile.api` (builds the backend image; build **context** is `backend/`).

Sitting under `backend/` made "where is the backend?" less obvious and implied
the Terraform/observability configs were backend-owned.

`prisma/` and `dist/` were also considered and **kept in `backend/`**: `prisma/`
is the backend's data layer and is wired into `package.json`, `tsconfig`, the
Dockerfile and CI; `dist/` is generated build output (git-ignored).

## Decision

`git mv backend/infra infra`. Reference fixes:

- **`.gitignore`:** the Terraform ignore block (`.terraform/`, `*.tfstate*`,
  `*.tfvars*`, `override.tf*`, `tfplan`, `crash*.log`) moved from
  `backend/.gitignore` to the repo-root `.gitignore` so it still covers
  `infra/terraform/`.
- **`backend/eslint.config.mjs`:** dropped the now-stale `'infra/'` ignore.
- **`backend/.dockerignore`:** removed the dead `infra/terraform` line (and other
  stale entries); added `ai-service` so the Python sidecar stays out of the Node
  API image.
- **CI** (`backend/.github/workflows/{pr,cd}.yml`): `docker build -f
  infra/docker/Dockerfile.api .` → `-f ../infra/docker/Dockerfile.api .` (these
  workflows run with `backend/` as the working directory, and are inert anyway —
  ADR 0006).
- **Docs & scripts:** `README.md`, `backend/README.md`, `backend/CLAUDE.md` /
  `AGENTS.md` (Infrastructure section), `docs/setup/README.md`, `docs/PRD` §28,
  `backend/scripts/dev.sh`, and two code comments updated to `../infra/…` (from
  `backend/`) or repo-root-relative.

`ai-service/` was **left in `backend/`** for now (it is at least also "a backend
service"; its CI is wired to `backend/` cwd).

## Consequences

- `Vinden-app/{backend,frontend,design-system,infra,docs}` — every top-level
  directory is now one clear concern.
- The Dockerfile is unchanged; only its `-f` path and invocation cwd move.
- `backend/scripts/dev-start*.ps1` are **not** updated — they are already obsolete
  (built for the removed nested Expo app; they compute `$RepoRoot` as `backend/`
  and reference `$RepoRoot/frontend/…`). A separate cleanup.
- The large historical deployment guides (`docs/deployment/aws*.md`) reference
  `infra/terraform/…`; these now resolve correctly from the repo root (they meant
  `backend/infra/…` when `backend/` was the repo root) and were not mass-edited.
