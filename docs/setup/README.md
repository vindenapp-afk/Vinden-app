# Local development setup

Prerequisites: **Node 22**, **Docker**, **Python 3.11+** (only for the AI sidecar),
and a **Clerk** project for full authenticated flows.

## 1. Infra (Docker)

```bash
# from the repo root
docker compose -f infra/docker/docker-compose.yml up -d
```

Brings up Postgres (`:5433`), Redis cache (`:6379`) + Redis queue (`:6380`),
MinIO (`:9000`, S3-compatible), Mailhog (`:8025`).

## 2. Backend API — `:3000`

```bash
cd backend
npm install
npx prisma generate
cp .env.example .env          # fill CLERK_SECRET_KEY / CLERK_PUBLISHABLE_KEY / CLERK_WEBHOOK_SECRET, DATABASE_URL, …
npx prisma migrate deploy
npm run prisma:seed           # demo users, posts, communities, events, jobs
npm run dev                   # Swagger UI at http://localhost:3000/api/docs
```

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
so the browser stays same-origin. Authenticated endpoints return **401** until
web auth is wired — paste a valid backend bearer token into `frontend/.env` as
`VITE_DEV_TOKEN` to exercise them (see
[`decisions/0004-defer-web-authentication.md`](../decisions/0004-defer-web-authentication.md)).

## 5. Design system (optional) — Expo

```bash
cd design-system
npm install
npm start          # Expo gallery — press i / a
npm run verify     # token build + index gen + typecheck + token lint + spec validate + contrast
```

## Run order recap

`docker compose up -d` → backend `npm run dev` → (ai-service `uvicorn …`) → frontend `npm run dev`.
