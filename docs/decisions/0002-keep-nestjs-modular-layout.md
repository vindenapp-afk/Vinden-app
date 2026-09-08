# 0002 — Keep the NestJS modular-monolith layout

**Status:** Accepted · 2026-09

## Context

During the 2026-09 restructuring, a generic backend template was proposed:
`backend/{api,controllers,services,models,middleware,database,config,utils}`.

The backend is already an idiomatic **NestJS modular monolith**:

- `src/modules/<domain>/` — one bounded context per folder (controller + service
  + Zod schemas + `index.ts` barrel). Implemented: identity, onboarding, profile,
  connections, settings, media, notifications, realtime, content, feed, search,
  communities, events, jobs, company, works, verification, health, canary.
- `src/lib/` — shared infrastructure (config, db, redis, queue, storage, clerk,
  domain events, matching, metrics).
- `src/common/` — guards, interceptors, filters, decorators, middleware.
- `src/workers/` — BullMQ consumers.

This layout is load-bearing: `tsconfig.json` + `jest.config.ts` path aliases
(`@modules/*`, `@lib/*`, `@common/*`, `@workers/*`), an ESLint rule enforcing
cross-module imports through `index.ts` barrels, `nest-cli.json` `sourceRoot`,
and CI all depend on it.

## Decision

**Do not flatten it.** The `controllers/services/models/...` split is an
Express/Django idiom; in NestJS it scatters a single feature across many
top-level folders and breaks the module-boundary discipline. The existing
`modules / lib / common / workers` structure *is* the clean, scalable layout for
this framework.

Restructuring effort was instead spent on: moving project docs out to `docs/`,
removing obsolete leftovers, and relocating stray root-level debug scripts.

## Consequences

- Zero risk to the backend test suite and build; no import churn.
- The repo's top-level layout still answers "where is the backend?" at a glance;
  intra-backend organisation follows NestJS convention, which contributors will
  already recognise.
