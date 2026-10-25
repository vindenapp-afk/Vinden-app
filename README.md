# Vinden-app · Hatch

Hatch is a professional networking app built around demonstrated work: share projects, receive peer vouches, connect through communities and events, and apply for jobs. **Vinden** is its proof-of-work verification subsystem; `Vinden-app` is the repository name. These are not three separate products.

The repository contains a browser app and an Expo mobile app on one backend and shared API hooks. Implemented flows include email signup/OTP, login/reset, onboarding, profiles, posts/comments, messaging, communities, events, portfolios, jobs and company recruiting. The application is **not approved for production release**: see [QUALITY](docs/QUALITY.md#release-blockers) for the open gates and [AWS runbook](docs/deployment/aws-archive.md) for deployment status (staging runs on AWS since 15 October 2026; production has never been applied).

| Part | Location | Stack / responsibility |
|---|---|---|
| Browser | `frontend/` | React 19, Vite, Radix Themes, React Router |
| Mobile | `mobile/` | Expo SDK 57, React Native, Expo Router |
| Shared clients/UI | `packages/api/`, `design-system/` | TanStack Query/fetch hooks; token-based native UI |
| API and workers | `backend/` | NestJS, Prisma, PostgreSQL/pgvector, Redis ×2, BullMQ, Socket.IO |
| AI sidecar | `backend/ai-service/` | FastAPI; résumé extraction, embeddings, work verification |
| Infrastructure | `infra/` | Docker (local stack), Terraform (AWS), observability, edge config |
| Tooling | `scripts/` | `stack/` (run, smoke, chaos, load, restore), `qa/`, `reliability/`, `docs/` |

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
cd backend && npx prisma generate && npx prisma migrate deploy && npm run prisma:seed && npm run dev
npm run dev --workspace frontend        # http://localhost:5173
```

API: **http://localhost:3000/api/v1** (reference: `/api/docs`). Mobile runs in **Expo Go** on a physical phone. No emulator or Gradle is needed: copy `mobile/.env.example` to `mobile/.env`, then run `npm run start:lan` in `mobile/`. The phone must reach the API and the storage host. Setup and troubleshooting: [DEVELOPMENT](docs/DEVELOPMENT.md).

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
| [AWS archive](docs/deployment/aws-archive.md) | AWS is torn down; where the Terraform and runbook live (a git tag) and how to bring them back |

Component contracts for UI tooling are indexed at [design-system/INDEX.md](design-system/INDEX.md). Earlier plans and the pre-consolidation documents are in git history (`git show docs-archive-2026-10-12:docs/reference/HISTORY.md`).
