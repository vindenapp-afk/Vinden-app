# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Hatch is a mobile-first professional networking platform. This directory is the **NestJS backend** (a modular monolith with pre-cut extraction seams for realtime messaging, notification fan-out, and search indexing). The web client lives at `../frontend/` (a Vite + React SPA); an older Expo app that used to sit at `./frontend/` has been removed (git history `84eb835`).

## Commands

```bash
# Install & generate
npm install
npx prisma generate

# Development (requires Docker for infra services)
docker compose -f ../infra/docker/docker-compose.yml up -d   # Postgres :5433, Redis :6379/:6380, MinIO :9000, Mailhog :8025
npm run dev                                                 # NestJS watch mode on :3000

# Build & run
npm run build          # nest build → dist/
npm run start          # node dist/main.js

# Lint & typecheck
npm run lint           # eslint across src/ and test/
npm run lint:fix
npm run typecheck      # tsc --noEmit

# Tests (Docker must be running for integration tests — they use testcontainers)
npm test                                                    # unit tests (*.spec.ts)
npm run test:integration                                    # integration tests (*.test.ts)
npm run test:integration -- test/integration/canary.test.ts # single integration test

# Database
npm run prisma:migrate    # prisma migrate dev
npm run prisma:deploy     # prisma migrate deploy
npm run prisma:generate   # regenerate Prisma client
npm run prisma:seed       # ts-node prisma/seed.ts
```

## Architecture

### Backend structure (`src/`)

- **`src/modules/`** — Domain modules (one directory per bounded context). Each module has its own controller, service, schemas, and index barrel export. Implemented so far: identity, onboarding, profile, connections, settings, media, notifications, realtime, health, canary.
- **`src/common/`** — Cross-cutting concerns: guards (`auth.guard.ts` — local-JWT session verification, `onboarding.guard.ts`), interceptors (rate-limit, idempotency), filters (http-exception), decorators (`@Public()`, `@CurrentUser()`, `@SkipOnboarding()`, `@RateLimit()`), middleware (request-id with AsyncLocalStorage).
- **`src/lib/`** — Shared infrastructure libraries: `config/` (Zod-validated env), `db/` (Prisma service, transaction/raw-query helpers, UUIDv7 id helper), `redis/` (ioredis provider, rate-limiter, idempotency store, pubsub), `queue/` (BullMQ + event dispatcher/fan-out), `storage/` (S3 presigned upload + CDN URL), `clerk/` (legacy name — `ClerkService` now does local-JWT + loadtest verification only, no Clerk SDK), `domain/` (event envelope + factory).
- **`src/workers/`** — BullMQ consumer workers (e.g., media post-processing).

### Key patterns

- **Auth**: local HS256 JWT (`src/lib/auth`, Web Crypto — edge-portable). `POST /auth/login` (email/password admin; Google later) mints it; `ClerkService.verifySessionToken` (legacy name, `src/lib/clerk`) verifies it — local JWT + the `loadtest:` dev bypass only; Clerk was removed (ADR 0008). `ClerkAuthGuard` runs globally; use `@Public()` to skip. `OnboardingGuard` blocks non-onboarded users; use `@SkipOnboarding()` to bypass.
- **Validation**: Zod schemas via `nestjs-zod`. One Zod schema per request/response — no class-validator DTOs.
- **IDs**: UUIDv7 generated app-side via `uuidv7` package (`src/lib/db/id.helper.ts`).
- **Event bus**: Domain events go through BullMQ with a dispatcher pattern (fan-out to consumer queues). Side effects (notifications, search indexing, activity log) happen async via events, never in the request path.
- **Two Redis instances**: Cache Redis (LRU, port 6379) for rate-limiting/idempotency/presence/pubsub. Queue Redis (noeviction, port 6380) for BullMQ. This split is mandatory — BullMQ requires noeviction.
- **Module boundaries**: Cross-module imports must go through the module's `index.ts` barrel — enforced by an ESLint rule.
- **Media**: Direct-to-S3 upload via presigned URLs. Bytes never transit the API server.
- **API prefix**: All routes under `/api/v1`. Swagger docs at `/api/docs`.

### Database

- **PostgreSQL 16** via Prisma ORM. Schema in `prisma/schema.prisma`.
- Prisma is the source of truth for schema/migrations. Some paths use `$queryRaw` (capacity-safe RSVP, role-cap guards, FTS).
- Two connection URLs: `DATABASE_URL` (pooled, for app runtime) and `DIRECT_DATABASE_URL` (direct, for migrations).
- Soft delete via `deleted_at` column. UUIDv7 primary keys. `TIMESTAMPTZ` for all timestamps.

### Testing

- **Unit tests**: `*.spec.ts` files, run with `npm test` (Jest).
- **Integration tests**: `*.test.ts` files in `test/integration/`, run with `npm run test:integration`. Use testcontainers (Docker required) for ephemeral Postgres + Redis.
- Test utilities: `test/factories/token.factory.ts`, `test/setup/test-containers.ts`.

### CI

PR pipeline (`.github/workflows/pr.yml`): lint → typecheck → unit tests → integration tests → prisma migrate deploy → docker build.

### Commit conventions

Conventional commits enforced via commitlint + husky. Format: `type(scope): message` (e.g., `feat(identity): add session management`).

### Environment

Copy `.env.example` to `.env` for local dev. Key vars: `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_CACHE_URL`, `REDIS_QUEUE_URL`, `S3_*`, `JWT_SECRET`, `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH`. See `src/lib/config/config.schema.ts` for the full validated schema.

### Infrastructure

Infra lives at the **repo root** (`../infra/`), not in this package — it is platform-wide.

- Local dev: `../infra/docker/docker-compose.yml` — Postgres, two Redis instances, MinIO (S3-compatible), Mailhog. Run `docker compose -f ../infra/docker/docker-compose.yml up -d` from `backend/` (or drop the `../` from the repo root).
- Production: AWS ECS Fargate (Mumbai `ap-south-1`), Neon (managed Postgres), ElastiCache (Redis), S3 + CloudFront. Terraform in `../infra/terraform/`.
- Docker build: `../infra/docker/Dockerfile.api` (multi-stage Node 22 Alpine); build context is `backend/`.

### Frontend

The client is the Vite + React SPA at `../frontend/` (see the repo-root `README.md`). It talks to this API under `/api/v1`; in dev its Vite server proxies `/api` and `/socket.io` to `http://localhost:3000`.
