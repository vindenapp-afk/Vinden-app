# Vinden-app · Hatch

Hatch is a professional networking app built around demonstrated work: share projects, receive peer vouches, connect through communities and events, and apply for jobs. **Vinden** is its proof-of-work verification subsystem; `Vinden-app` is the repository name. These are not three separate products.

The repository contains a browser app and an Expo mobile app using one backend and shared API hooks. Implemented flows include email signup/OTP, login/reset, onboarding, profiles, posts/comments, messaging, communities, events, portfolios, jobs, and company recruiting. Some screens still contain unavailable actions, and the application is **not approved for production release**. See [current product state](docs/PROJECT.md#current-state) and [release blockers](docs/QUALITY.md#release-blockers).

| Part | Location | Stack / responsibility |
|---|---|---|
| Browser | `frontend/` | React 19, Vite, Radix Themes, React Router |
| Mobile | `mobile/` | Expo SDK 57, React Native, Expo Router |
| Shared clients/UI | `packages/api/`, `design-system/` | TanStack Query/fetch hooks; token-based native UI |
| API and workers | `backend/` | NestJS, Prisma, PostgreSQL/pgvector, Redis ×2, BullMQ, Socket.IO |
| AI sidecar | `backend/ai-service/` | FastAPI; résumé extraction, embeddings, work verification |
| Runtime configuration | `infra/` | Local Docker, AWS Terraform, monitoring configuration |

Clients call the API; durable records live in PostgreSQL. Workers process asynchronous events through queue Redis. Media uploads go directly to MinIO/S3, and the private AI sidecar handles provider-backed analysis. Full details: [architecture](docs/ARCHITECTURE.md).

## Run locally

Use Node 22 and running Docker Desktop/Engine. From the repository root:

```sh
npm ci
docker compose -f infra/docker/docker-compose.yml up -d
```

Copy `backend/.env.example` to `backend/.env` if it does not already exist; do not overwrite configured values. In `backend/`:

```sh
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

Seeding writes demo data; use it only in a local development database. In a second terminal, from the root:

```sh
npm run dev --workspace frontend
```

Open **http://localhost:5173**. API: **http://localhost:3000/api/v1**; runtime API reference: **http://localhost:3000/api/docs**. Local signup emails arrive at **http://localhost:8025**.

For a physical phone, configure `mobile/.env` using `mobile/.env.example` and your PC's LAN address, then from `mobile/` run:

```sh
npx expo start --go --lan --port 8082
```

Open the printed QR/link in Expo Go on the same Wi-Fi. **8082 is the Expo preview; 5173 is the separate browser client.** Neither is public hosting. The API and signed storage URLs must also be reachable from the phone. See [development setup and troubleshooting](docs/DEVELOPMENT.md).

## Read next

1. [PROJECT](docs/PROJECT.md): product, users, journeys, implemented versus planned features.
2. [ARCHITECTURE](docs/ARCHITECTURE.md): system, data, APIs, security boundaries and runtime.
3. [DEVELOPMENT](docs/DEVELOPMENT.md): setup, commands, conventions, debugging and operational workflow.
4. [QUALITY](docs/QUALITY.md): test evidence, known issues, performance and release gates.
5. [DECISIONS](docs/DECISIONS.md): significant choices and superseded decisions.

These six documents are the maintained overview. Specialized [component contracts](design-system/INDEX.md) support UI tooling. [Historical source material](docs/reference/HISTORY.md) preserves earlier plans and audit evidence; it is not current setup or release guidance. [Documentation inventory](docs/documentation-map.json) records each original file's destination and preservation hash.
