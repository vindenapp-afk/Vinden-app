# services/api/src

Five folders, each with one job. Dependencies point downwards in this table: a row may import from rows below it, never from rows above.

| Folder | Job | Example |
|---|---|---|
| `modules/` | HTTP features (controllers, services, Nest modules). Another module is imported only through its `index.ts` barrel (ESLint enforced). | `modules/works`, `modules/assessment` |
| `workers/` | BullMQ consumers: side effects that run after a request, triggered by domain events. | `workers/verification.worker.ts` |
| `domain/` | Business rules shared by several modules or by workers. Plain functions and services, no controllers. | `domain/verification/scoring.ts`, `domain/assessment/interview-budget.ts` |
| `common/` | The request pipeline: auth and onboarding guards, rate limit and idempotency interceptors, error filter, decorators. | `common/guards/auth.guard.ts` |
| `infra/` | Technical plumbing with no product rules: config, Prisma, Redis, queues and events, storage, mail, metrics, realtime emitter. | `infra/queue/event-dispatcher.service.ts` |

Rules:

- `infra/` and `domain/` never import from `modules/` (ESLint enforced), so workers and shared code stay free of HTTP concerns.
- A request never does slow work inline: it records a domain event (`infra/events`), and a worker does the rest.
- The generated [module map](../../../docs/architecture/generated/module-map.md) shows who uses what; regenerate with `node scripts/architecture/module-graph.mjs`.
