# Vinden-app · Hatch

Hatch is a professional networking app built around demonstrated work: share projects, receive peer vouches, connect through communities and events, and apply for jobs. **Vinden** is its proof-of-work verification subsystem; `Vinden-app` is the repository name. These are not three separate products.

The repository contains a browser app and an Expo mobile app on one backend and shared API hooks. Implemented flows include email signup/OTP, login/reset, onboarding, profiles, posts/comments, messaging, communities, portfolios (work with verification and vouches), jobs and company recruiting. Events, blogs, podcast/product posts, billing, integrations and campus representatives were removed on 6 Nov 2026. The project is **in development**: nothing is deployed and there is no release plan for now. See [QUALITY](docs/QUALITY.md#release-blockers) for the open gaps.

| Part | Location | Stack / responsibility |
|---|---|---|
| Browser | `apps/web/` | React 19, Vite, Radix Themes, React Router |
| Mobile | `apps/mobile/` | Expo SDK 57, React Native, Expo Router |
| Shared client | `packages/api-client/` | TanStack Query/fetch hooks used by web and mobile |
| Mobile UI kit | `apps/mobile/src/ui/`, `apps/mobile/src/brand/` | restyle theme, tokens and atoms; Vinden brand overrides |
| API and workers | `services/api/` | NestJS, Prisma, PostgreSQL/pgvector, Redis ×2, BullMQ, Socket.IO |
| AI sidecar | `services/ai/` | FastAPI; résumé extraction, embeddings, work verification, AI interview |
| Sandbox runner | `services/sandbox-runner/` | prototype, off by default: runs a submitted project's tests in isolated containers |
| Infrastructure | `infra/` | Docker (local stack), Terraform (AWS), observability, edge config |
| Tooling | `scripts/` | `stack/` (run, smoke, chaos, load, restore), `qa/`, `reliability/`, `docs/` |

Folders: `apps/` are the user-facing clients, `services/` the server-side processes, `packages/` shared code. Each has a README. To find the code for a feature (screen, API, rules, worker, tables), start at the [code map](docs/architecture/CODE-MAP.md).

## Run the whole system

Node 22 and Docker Desktop/Engine. From the repository root:

```sh
npm ci
node scripts/stack/stack.mjs up --obs     # edge, 2× api, 2× worker, PgBouncer, Postgres, 2× Redis, MinIO, AI, web, Grafana
node scripts/stack/stack.mjs smoke        # 13 end-to-end checks
```

Open **http://localhost:8080** (login `admin@hatch.local` / `devpass123`, dev only). Grafana **:3001**, mail catcher **:8025**, MinIO console **:9001**. Stop with `node scripts/stack/stack.mjs down`. Details, the CLI and fault drills: [DEVELOPMENT](docs/DEVELOPMENT.md#full-local-stack).

### Develop with hot reload

Run only the data services in Docker and the apps on the host:

```sh
docker compose -f infra/docker/docker-compose.yml up -d
cd services/api && npx prisma generate && npx prisma migrate deploy && npm run prisma:seed && npm run dev
npm run dev --workspace apps/web        # http://localhost:5173
```

API: **http://localhost:3000/api/v1** (reference: `/api/docs`). Mobile runs in **Expo Go** on a physical phone. No emulator or Gradle is needed: copy `apps/mobile/.env.example` to `apps/mobile/.env`, then run `npm run start:lan` in `apps/mobile/`. The phone must reach the API and the storage host. Setup and troubleshooting: [DEVELOPMENT](docs/DEVELOPMENT.md).

## Documentation

| Document | Contents |
|---|---|
| [PRD](docs/PRD.md) | product requirements: users, journeys, features and their status |
| [HLD](docs/architecture/HLD.md) | topology, scalability, reliability, security, deployment |
| [LLD](docs/architecture/LLD.md) | clients/modules, request pipeline, events and consumers, realtime, data |
| [DEVELOPMENT](docs/DEVELOPMENT.md) | setup, full local stack, commands, conventions, debugging, incidents |
| [QUALITY](docs/QUALITY.md) | evidence, release blockers, regression and release checklists |
| [AUDIT-2026-10](docs/audit/AUDIT-2026-10.md) | the October audit: defects found/fixed, drills, what is unverified |
| [DECISIONS](docs/DECISIONS.md) | significant choices, superseded decisions, open decisions |
| [Google sign-in](docs/google-oauth.md) | OAuth client setup for local development |

The mobile UI kit is `apps/mobile/src/ui` (moved from the removed `design-system` package on 7 Nov 2026; `npm run check:contrast -w apps/mobile` checks its colours). Earlier plans and the pre-consolidation documents are in git history (`git show docs-archive-2026-10-12:docs/reference/HISTORY.md`).
