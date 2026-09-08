# 0001 — Monorepo of three packages

**Status:** Accepted · 2026-09

## Context

Hatch was developed as three separate repositories: the NestJS API, a web client,
and a design system. They were committed together into `Vinden-app` (`84eb835`),
producing a single repo with no shared root tooling and unrelated files sitting
next to each other.

## Decision

Keep it as one repository with **three top-level packages** plus shared `docs/`:

```
backend/          NestJS API (+ ai-service, infra)
frontend/         Vite + React web SPA
design-system/    @hatch/ui — Expo/RN design system
docs/             project-level documentation + PRD + ADRs
```

Each package keeps its own `package.json`, lockfile, `node_modules`, lint/test
config, and CI workflow. No workspace/turborepo layer is added yet.

## Consequences

- Clear separation; a new developer can locate any concern immediately.
- No cross-package build orchestration — each is installed/run independently.
- Duplication of dev-tooling config across packages is accepted for now.
- A future move to npm/pnpm workspaces remains possible without moving code.
