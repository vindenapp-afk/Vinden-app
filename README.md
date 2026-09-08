# Vinden-app

Monorepo for **Hatch** — a mobile-first professional networking platform: a
feed and profiles built around *demonstrated work* (portfolios + peer "vouches"
+ AI verification), scoped by communities and events, with a jobs marketplace
and a built-in lightweight ATS.

> Repo name is `Vinden-app`; the product is **Hatch**; "Vinden" is the AI
> proof-of-work verification subsystem inside it.

## Where things are

| Directory | What it is | Stack |
|-----------|-----------|-------|
| [`backend/`](backend/) | **Hatch API** — the server (+ `ai-service/` FastAPI sidecar) | NestJS 11 · Prisma · PostgreSQL · Redis ×2 · BullMQ · S3 · Clerk |
| [`frontend/`](frontend/) | **Web SPA** — the client (being wired to the API) | Vite · React 19 · Radix Themes · React Router · TanStack Query |
| [`design-system/`](design-system/) | **`@hatch/ui`** — token-first design system | Expo · React Native · `@shopify/restyle` |
| [`infra/`](infra/) | Platform infrastructure — local docker-compose, the API Dockerfile, Terraform (AWS), observability | Docker · Terraform · Grafana/Prometheus |
| [`docs/`](docs/) | Project-level docs — **[PRD](docs/PRD/hatch-prd.md)**, architecture, API guides, deployment, ADRs | — |

```
Vinden-app/
├── README.md                 ← you are here
├── backend/                  NestJS API  (src/{modules,lib,common,workers}, prisma/, test/, ai-service/, scripts/)
├── frontend/                 Vite web SPA  (src/{components,features,hooks,services,state,utils,data,test})
├── design-system/            @hatch/ui  (src/{theme,atoms,components}, tokens/, specs/)
├── infra/                    docker/ (compose + Dockerfile.api) · terraform/ · observability/
└── docs/                     PRD/ · architecture/ · api/ · product/ · setup/ · deployment/ · development/ · decisions/
```

Each package has its own `package.json`, lockfile, and lint/test config. See
[`docs/decisions/`](docs/decisions/) for the architecture decisions behind this
layout (why the backend keeps the NestJS module structure, why the web client is
the SPA, why web auth is deferred, …).

## Quick start

Full instructions: [`docs/setup/README.md`](docs/setup/README.md).

```bash
# 1. infra (from the repo root)
docker compose -f infra/docker/docker-compose.yml up -d

# 2. backend API                              → :3000  (Swagger: /api/docs)
cd backend && npm install && npx prisma generate
cp .env.example .env            # fill CLERK_*, DATABASE_URL, …
npx prisma migrate deploy && npm run prisma:seed && npm run dev

# 3. AI sidecar (optional)                    → :8000
cd backend/ai-service && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000

# 4. web SPA (proxies /api + /socket.io → :3000)   → :5173
cd frontend && npm install && npm run dev
```

Prerequisites: Node 22, Docker, Python 3.11+ (sidecar), a Clerk project for
authenticated flows.

## Status

- **Backend:** feature-complete for MVP, 861 unit tests. Frozen during frontend integration.
- **Web SPA:** was a mock-data prototype; being wired to the API screen-by-screen.
  Home feed (read + reactions) is live; the rest is on mock data pending the
  integration roadmap in `.claude/plans/`. Web authentication is deferred behind a
  seam — see [`docs/decisions/0004-defer-web-authentication.md`](docs/decisions/0004-defer-web-authentication.md).
- **Design system:** built; not yet consumed by the web SPA (Radix Themes vs RN).

## Per-package docs

- Backend: [`backend/README.md`](backend/README.md) · agent notes [`backend/CLAUDE.md`](backend/CLAUDE.md)
- Frontend: [`frontend/README.md`](frontend/README.md) · testing [`frontend/TESTING.md`](frontend/TESTING.md) · full screen spec [`docs/product/frontend-screens.md`](docs/product/frontend-screens.md)
- Design system: [`design-system/README.md`](design-system/README.md) · component registry [`design-system/INDEX.md`](design-system/INDEX.md)
