# Local development setup

Prerequisites: **Node 22**, **Docker**, **Python 3.11+** (only for the AI sidecar).
No third-party auth account needed — the API uses a self-contained local-JWT auth
(ADR [`0008`](../decisions/0008-replace-clerk-with-local-jwt-auth.md)).

The repo-root [`README.md`](../../README.md) "Run it locally" section is the
canonical quick start; this page just adds detail.

## 1. Infra (Docker)

```bash
# from the repo root
docker compose -f infra/docker/docker-compose.yml up -d \
  postgres redis-cache redis-queue minio createbuckets mailhog
```

Brings up Postgres (`:5433`), Redis cache (`:6379`) + Redis queue (`:6380`),
MinIO (`:9000` API / `:9001` console, `minioadmin`/`minioadmin`), Mailhog
(`:8025`). `createbuckets` is a one-shot that provisions the `hatch-uploads`
MinIO bucket the media-upload flow writes to.

## 2. Backend API — `:3000`

```bash
cd backend
npm install
npx prisma generate
cp .env.example .env          # defaults already target the compose services
npx prisma migrate deploy
npx prisma db seed            # demo users (ada/grace/linus), posts, communities, events, jobs, a seeded DM
npm run dev                   # Swagger UI at http://localhost:3000/api/docs
```

**Auth:** `.env.example` ships a single admin — `admin@hatch.local` / `devpass123`.
Change the password with `npx ts-node scripts/hash-password.ts '<pw>'` →
`ADMIN_PASSWORD_HASH`. For dev, `LOAD_TEST_AUTH_BYPASS=true` lets
`Authorization: Bearer loadtest:demo_ada` (or `demo_grace` / `demo_linus`) log in
as a seeded user with no password — also valid as the Socket.IO handshake token.
A production boot with that flag on fails config validation.

## 3. AI sidecar (optional) — `:8000`

```bash
cd backend/ai-service
pip install -r requirements.txt
cp .env.example .env          # GROQ_API_KEY (+ embedding key if using job matching)
uvicorn app.main:app --reload --port 8000
```

Set `AI_SERVICE_URL` / `AI_SERVICE_TOKEN` in `backend/.env` to match.

## 4. Web SPA — `:5173`

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The Vite dev server proxies `/api` and `/socket.io` to `http://localhost:3000`,
so the browser stays same-origin. Sign in through the login screen. The earlier
deferred-web-auth decision is historical; manually pasting a bearer token is
not required for the implemented login flow.

## 5. Expo app — web or physical-device Expo Go

Install workspace dependencies once with `npm install` from the repository root.
For web, run `npm run web --workspace mobile`. For a physical device, run
`npm run start --workspace mobile` and open its QR code in Expo Go.

Set these public configuration values in `mobile/.env` using your computer's
current LAN address; do not put credentials in Expo public variables:

```env
EXPO_PUBLIC_API_URL=http://<LAN_IP>:3000/api/v1
EXPO_PUBLIC_WS_URL=http://<LAN_IP>:3000
```

The phone and computer must be able to reach each other. Presigned upload URLs
must also use a storage endpoint reachable from the phone: configure the backend
`S3_ENDPOINT` for that LAN address, rather than replacing URLs after signing.
For Windows, use `ipconfig` to identify the address. Check `/api/v1/health` and
`/api/v1/ready` before testing authenticated journeys. No emulator is needed.

See the [capability inventory and baseline](../development/capability-inventory.md)
for actual validation results and remaining reliability work. Use isolated
Testcontainers for integration tests; do not reset or seed the working database
to run destructive test scenarios.

## 6. Design system (optional) — Expo

```bash
cd design-system
npm install
npm start          # Expo gallery — press i / a
npm run verify     # token build + index gen + typecheck + token lint + spec validate + contrast
```

## Run order recap

`docker compose up -d` → backend `npm run dev` → (ai-service `uvicorn …`) → frontend `npm run dev`.
