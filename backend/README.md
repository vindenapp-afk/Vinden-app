# Hatch API (`backend/`)

NestJS 11 modular monolith — the server for the Hatch platform. All routes under
`/api/v1`; interactive API docs (Swagger) at `/api/docs`.

## Layout

```
src/
├── modules/     one directory per bounded context (identity, onboarding, profile,
│                connections, settings, media, notifications, realtime, content,
│                feed, search, communities, events, jobs, company, works,
│                verification, health, canary). Each has its own controller +
│                service + Zod schemas + index.ts barrel.
├── lib/         shared infrastructure (config, db/Prisma, redis, queue/BullMQ,
│                storage/S3, session-auth, domain events, matching, metrics, …)
├── common/      cross-cutting: guards (local-JWT auth, onboarding), interceptors
│                (rate-limit, idempotency, metrics), filters, decorators, middleware
├── workers/     BullMQ consumer workers
├── main.ts      bootstrap (helmet, CORS, Swagger, global pipes/filters, metrics port)
└── app.module.ts

prisma/          schema.prisma (source of truth) + migrations + seed.ts
test/            unit fixtures + integration (testcontainers) + k6 load suite
ai-service/      FastAPI sidecar — résumé parsing, Vinden verification, embeddings
scripts/         operational scripts (+ scripts/debug/ for ad-hoc diagnostics)
```

Platform infra (local docker-compose, the API Dockerfile, Terraform, observability)
lives at the **repo root**: [`../infra/`](../infra/).

Cross-module imports must go through the target module's `index.ts` barrel
(enforced by ESLint). Path aliases: `@modules/*`, `@lib/*`, `@common/*`, `@workers/*`.

## Run

```bash
npm install
npx prisma generate
docker compose -f ../infra/docker/docker-compose.yml up -d   # Postgres :5433, Redis :6379/:6380, MinIO :9000, Mailhog :8025
cp .env.example .env                                         # defaults target the compose services; sets ADMIN_EMAIL / ADMIN_PASSWORD_HASH (admin@hatch.local / devpass123)
npx prisma migrate deploy
npm run prisma:seed
npm run dev                                                # http://localhost:3000
```

| Command | |
|---|---|
| `npm run build` / `npm start` | `nest build` → `dist/` / `node dist/main.js` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` / `npm run lint:fix` | ESLint over `src/` + `test/` |
| `npm test` | unit tests (`*.spec.ts`) |
| `npm run test:integration` | integration tests (`*.test.ts`, needs Docker) |
| `npm run prisma:migrate` / `:deploy` / `:seed` | Prisma workflows |

## Docs

Project-level documentation (architecture, product spec, deployment, API design
guides, PRD, ADRs) lives at [`../docs/`](../docs/). Agent conventions for this
package are in [`CLAUDE.md`](CLAUDE.md) / [`AGENTS.md`](AGENTS.md).
