# AGENTS.md

This file guides coding agents working in this package. Repository-wide rules (scope, approval, git, secrets, testing) are in the root `CLAUDE.md` and override anything here.

## Project Overview

Hatch is a professional networking platform. This directory is the **NestJS backend** (a modular monolith with extraction seams). The browser client is `../../apps/web/`; the current Expo client is `../../apps/mobile/`. The removed historical nested Expo app is not the current mobile app. Start with [the project entry point](../../README.md) and [architecture (HLD/LLD)](../../docs/architecture/LLD.md).

## Commands

```bash
# Install & generate
npm install
npx prisma generate

# Development (requires Docker for infra services)
docker compose -f ../../infra/docker/docker-compose.yml up -d   # Postgres :5433, Redis :6379/:6380, MinIO :9000, Mailhog :8025
npm run dev                                                 # NestJS watch mode on :3000

# Build & run
npm run build          # nest build → dist/
npm run start          # node dist/main.js

# Lint & typecheck
npm run lint           # eslint across src/
npm run lint:fix
npm run typecheck      # tsc --noEmit

# Tests: node:test files in test/ (the BullMQ retry checks need the queue Redis on :6380)
npm test

# Database
npm run prisma:migrate    # prisma migrate dev
npm run prisma:deploy     # prisma migrate deploy
npm run prisma:generate   # regenerate Prisma client
npm run prisma:seed       # ts-node prisma/seed.ts
```

## Architecture

### Backend structure (`src/`)

- **`src/modules/`** — Domain modules (one directory per bounded context). Each module has its own controller, service, schemas, and index barrel export. Current modules: identity, onboarding, profile, settings, media, notifications, realtime, health, canary, content, feed, works, verification, github, assessment, communities, jobs, company, search, scheduler.
- **`src/common/`** — Cross-cutting concerns: guards (`auth.guard.ts` — local-JWT session verification, `onboarding.guard.ts`), interceptors (rate-limit, idempotency), filters (http-exception), decorators (`@Public()`, `@CurrentUser()`, `@SkipOnboarding()`, `@RateLimit()`), middleware (request-id with AsyncLocalStorage).
- **`src/infra/`** — Technical plumbing: `config/` (Zod-validated env), `db/` (Prisma service, transaction helper, UUIDv7 id helper), `redis/` (ioredis provider, rate-limiter, idempotency store, pubsub), `queue/` (BullMQ + event dispatcher/fan-out), `events/` (domain event envelope + factory), `storage/` (S3 presigned upload + CDN URL), `auth/`, `mail/`, `metrics/`, `realtime/`, `http/`.
- **`src/domain/`** — Business rules shared by modules and workers, no HTTP: `verification/`, `assessment/`, `github/`, `evidence/`, `content/`, `community/`, `work/`, `privacy/` and more. Neither `infra/` nor `domain/` imports a feature module.
- **`src/workers/`** — BullMQ consumer workers (e.g., media post-processing).

### Key patterns

- **Auth**: local HS256 JWTs with SQL-backed sessions, email/password OTP signup/reset, and optional Google exchange. Legacy Clerk names do not imply Clerk SDK use. Global auth/onboarding guards protect routes; public/onboarding exceptions use the actual decorators. See [current authentication](../../docs/architecture/LLD.md#3-authentication-and-sessions-infraauth-modulesidentity).
- **Validation**: Zod schemas via `nestjs-zod`. One Zod schema per request/response — no class-validator DTOs.
- **IDs**: UUIDv7 generated app-side via `uuidv7` package (`src/infra/db/id.helper.ts`).
- **Event bus**: Domain events go through BullMQ with a dispatcher pattern (fan-out to consumer queues). Side effects (notifications, search indexing, exports, verification) happen async via events, never in the request path. Write the outbox row in the same transaction as the state change (`dispatcher.record(tx, event)`), then `emit` after commit.
- **Two Redis instances**: Cache Redis (LRU, port 6379) for rate-limiting/idempotency/presence/pubsub. Queue Redis (noeviction, port 6380) for BullMQ. This split is mandatory — BullMQ requires noeviction.
- **Module boundaries**: Cross-module imports must go through the module's `index.ts` barrel — enforced by an ESLint rule.
- **Media**: Direct-to-S3 upload via presigned URLs. Bytes never transit the API server.
- **API prefix**: All routes under `/api/v1`. Swagger docs at `/api/docs`.

### Database

- **PostgreSQL 16** via Prisma ORM. Schema in `prisma/schema.prisma`.
- Prisma is the source of truth for schema/migrations. Some paths use `$queryRaw` (role-cap guards, keyset pagination, FTS) and `pg_advisory_xact_lock` for per-entity serialization (verification runs, submissions, interview slots).
- Two connection URLs: `DATABASE_URL` (pooled, for app runtime) and `DIRECT_DATABASE_URL` (direct, for migrations).
- Soft delete via `deleted_at` column. UUIDv7 primary keys. `TIMESTAMPTZ` for all timestamps.

### Testing

- `npm test` runs the `node:test` files in `test/` (verification worker, sidecar failures, provider recovery, GitHub connection, résumé parsing, sandbox worker, evidence snapshot, assessment report, interview budget, consent and retention). Do not add new tests unless the owner asks (root `CLAUDE.md`). The older Jest suites removed on 25 Oct 2026 live under the git tag `tests-archive-2026-10-25`; `test/load` (k6) under `tests-archive-load-2026-10-25`.

### CI

There is no hosted CI workflow: `../../scripts/ci/local.sh` is the CI (run it by hand or as a pre-push hook). See [testing and release workflow](../../docs/DEVELOPMENT.md).

### Commit conventions

Conventional commits enforced via commitlint + husky. Format: `type(scope): message` (e.g., `feat(identity): add session management`).

### Environment

Copy `.env.example` to `.env` for local dev. Key vars: `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_CACHE_URL`, `REDIS_QUEUE_URL`, `S3_*`, `JWT_SECRET`, `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH`. See `src/infra/config/config.schema.ts` for the full validated schema.

### Infrastructure

Infra lives at the **repo root** (`../../infra/`), not in this package — it is platform-wide.

- Local dev: `../../infra/docker/docker-compose.yml` — Postgres, two Redis instances, MinIO (S3-compatible), Mailhog. Run `docker compose -f ../../infra/docker/docker-compose.yml up -d` from `services/api/` (or drop the `../../` from the repo root).
- Deployment: none. The project is in development; the old AWS Terraform and runbook live only in git (tag `aws-infra-archive-2026-10-25`).
- Docker build: `../../infra/docker/Dockerfile.api` (multi-stage Node 22 Alpine); build context is `services/api/`.

### Frontend

The client is the Vite + React SPA at `../../apps/web/` (see the repo-root `README.md`). It talks to this API under `/api/v1`; in dev its Vite server proxies `/api` and `/socket.io` to `http://localhost:3000`.
