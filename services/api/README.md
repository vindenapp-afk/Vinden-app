# services/api: NestJS API and workers

The backend: HTTP API under `/api/v1`, Socket.IO realtime, and BullMQ background workers, on PostgreSQL (Prisma) and two Redis instances. One image runs as `api` or `worker` (`PROCESS_ROLE`).

## Run

Usually through the whole stack from the repo root: `node scripts/stack/stack.mjs up`. On the host with hot reload:

```sh
docker compose -f ../../infra/docker/docker-compose.yml up -d
npx prisma generate && npx prisma migrate deploy && npm run prisma:seed
npm run dev          # http://localhost:3000/api/v1, Swagger at /api/docs
npm test             # node:test files in test/
```

## Where things live

| Folder | What it holds |
|---|---|
| `src/modules/` | HTTP features: controller, service, Zod schemas and Nest module per feature |
| `src/workers/` | background queue consumers (verification, notifications, exports, sandbox, ...) |
| `src/domain/` | business rules shared by modules and workers, no HTTP (verification scoring, assessment, GitHub, evidence, ...) |
| `src/infra/` | technical plumbing: config, db, redis, queue, events, storage, auth, mail, metrics, realtime, http |
| `src/common/` | HTTP request pipeline: guards, filters, decorators, interceptors, middleware |
| `prisma/` | `schema.prisma`, migrations, seed |
| `scripts/` | operator scripts (requeue, outbox replay) and doc generators (routes, module map) |
| `test/` | `node:test` suites |

More: [`src/README.md`](src/README.md), [AGENTS.md](AGENTS.md), [code map](../../docs/architecture/CODE-MAP.md).
