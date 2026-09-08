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
| [`backend/`](backend/) | **Hatch API** — the server (+ `ai-service/` FastAPI sidecar) | NestJS 11 · Prisma · PostgreSQL · Redis ×2 · BullMQ · S3 · local-JWT auth |
| [`frontend/`](frontend/) | **Web SPA** — a full end-to-end client of the API | Vite · React 19 · Radix Themes · React Router · TanStack Query · Socket.IO |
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

## Run it locally

Prerequisites: **Node 22**, **Docker** (Desktop or Engine), Python 3.11+ only if
you want the AI sidecar. No Clerk / no third-party auth account needed — the API
uses a self-contained local-JWT auth (ADR
[`0008`](docs/decisions/0008-replace-clerk-with-local-jwt-auth.md)).

### 1. Infra — Postgres, Redis ×2, MinIO, Mailhog

```bash
# from the repo root
docker compose -f infra/docker/docker-compose.yml up -d \
  postgres redis-cache redis-queue minio createbuckets mailhog
```

`createbuckets` is a one-shot that provisions the `hatch-uploads` MinIO bucket
the media-upload flow writes to (presign → PUT → complete). MinIO console:
http://localhost:9001 (`minioadmin` / `minioadmin`). Mailhog UI: http://localhost:8025.

### 2. Backend API → **:3000** (Swagger at `/api/docs`)

```bash
cd backend
npm install
cp .env.example .env                 # the defaults already point at the compose services
npx prisma generate
npx prisma migrate deploy
npx prisma db seed                   # demo users (ada / grace / linus), communities, jobs, a seeded DM …
npm run dev
```

**Auth — pick one:**

- **Single admin (default).** `.env.example` ships `ADMIN_EMAIL=admin@hatch.local`
  and the hash for the password `devpass123`. Log in at the SPA, or:
  ```bash
  curl -s localhost:3000/api/v1/auth/login \
    -H 'content-type: application/json' \
    -d '{"email":"admin@hatch.local","password":"devpass123"}'
  ```
  A different password: `npx ts-node scripts/hash-password.ts '<your-pw>'` → paste
  the `pbkdf2$…` string into `ADMIN_PASSWORD_HASH`.
- **Any seeded user (dev only).** Set `LOAD_TEST_AUTH_BYPASS=true` in `.env`, then
  `Authorization: Bearer loadtest:demo_ada` (or `demo_grace`, `demo_linus`)
  authenticates as that user with no password. The same string works as the
  Socket.IO handshake `auth.token`. A production boot with this flag on fails
  config validation.

### 3. AI sidecar (optional) → **:8000**

```bash
cd backend/ai-service && pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Web SPA → **:5173**

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` **and** `/socket.io` to `:3000`, so the browser stays
same-origin — no CORS config, and realtime "just works". Open http://localhost:5173
and sign in with `admin@hatch.local` / `devpass123`.

### Smoke tests

```bash
# backend unit                  cd backend  && npm test           (~875 tests)
# frontend unit + build         cd frontend && npm test && npm run build
# frontend e2e (Playwright — needs the stack up + seeded; starts Vite itself)
cd frontend && npx playwright install chromium && npm run e2e
# two-user realtime (needs the stack up, seeded, and LOAD_TEST_AUTH_BYPASS=true)
node frontend/scripts/realtime-smoke.mjs
```

**Optional — Google Sign-In:** create an OAuth 2.0 **Web** client at
https://console.cloud.google.com/apis/credentials (authorized JS origin
`http://localhost:5173`), then set the same id as `GOOGLE_CLIENT_ID` in
`backend/.env` and `VITE_GOOGLE_CLIENT_ID` in `frontend/.env`. The "Continue
with Google" button on the login screen appears only when it's configured.

## Status

- **Backend:** feature-complete for MVP, ~875 unit tests. Clerk removed — auth is
  local JWT (`src/lib/auth`, HS256 + PBKDF2 via Web Crypto, Cloudflare-portable).
- **Web SPA:** a real end-to-end client — every domain wired to the live API
  (feed, engagement, profiles, connections, settings, communities, events, jobs,
  work + vouches, company + recruiting/ATS, messaging + realtime, notifications,
  search, verification, media upload). The remaining `src/data/*` files hold only
  constant enums and a few placeholder-screen fixtures. Integration history +
  what's next: [`docs/development/integration-plan.md`](docs/development/integration-plan.md).
- **Design system:** built; not yet consumed by the web SPA (Radix Themes vs RN).

## Per-package docs

- Backend: [`backend/README.md`](backend/README.md) · agent notes [`backend/CLAUDE.md`](backend/CLAUDE.md)
- Frontend: [`frontend/README.md`](frontend/README.md) · testing [`frontend/TESTING.md`](frontend/TESTING.md) · full screen spec [`docs/product/frontend-screens.md`](docs/product/frontend-screens.md)
- Design system: [`design-system/README.md`](design-system/README.md) · component registry [`design-system/INDEX.md`](design-system/INDEX.md)
