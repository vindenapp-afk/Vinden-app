# Session handoff — resume here

_Last updated: 2026-09-09. Supersedes nothing; read alongside
[`integration-plan.md`](./integration-plan.md) which has the full milestone history._

## Where things stand

The Vite web SPA (`frontend/`) is a **complete end-to-end client** of the NestJS
backend (`backend/`). Every domain is wired to live API calls, real auth,
realtime, and direct-to-S3 media.

- **M0–M8**: done.
- **Close-the-loops, cleanup batch 1–3, feature/auth/polish batch**: done.
- **Open-scope close-out** (commit `159e248`): profile Work tab, onboarding role
  payload field-id alignment, portfolio block editor — done.
- Last commit on `main` / `chore/restructure-and-integration`: `a0b306d`.
- Frontend: lint clean (0 errors), **69 unit tests pass**, build OK.
- Backend: typecheck clean, lint 0, **875 unit tests pass**.

### Uncommitted change in the tree

`frontend/vite.config.js` — added `server.host: true` so the dev server binds to
`0.0.0.0` for phone/LAN access (`http://<pc-ip>:5173`). Safe to commit or keep.

## Everything is shut down

At the end of this session all local dev processes were stopped:

- Backend `nest start --watch` (was on :3000) — killed.
- Frontend `vite` (was on :5173) — killed.
- Vinden Docker infra (`docker-postgres-1`, `docker-redis-cache-1`,
  `docker-redis-queue-1`, `docker-minio-1`, `docker-mailhog-1`,
  `docker-createbuckets-1`) — **stopped** (not removed; named volumes
  `pgdata` / `miniodata` intact, so the seeded DB survives).

> **Docker gotcha:** an unrelated project at `D:\EMS\ems-backend\docker\` also
> uses a folder named `docker`, so Compose merged both into one project called
> `docker`. Containers `docker-api-1` and `docker-db-1` belong to **EMS, not
> Vinden** — leave them alone. Always target Vinden infra by the explicit file:
> `docker compose -f infra/docker/docker-compose.yml ...`.

## Start it back up

```bash
# 1. Infra (from repo root)
docker compose -f infra/docker/docker-compose.yml up -d
#    → postgres :5433, redis :6379/:6380, minio :9000, mailhog :8025
#    createbuckets provisions the `hatch-uploads` bucket automatically

# 2. Backend
cd backend
npm run dev            # → http://localhost:3000  (Swagger /api/docs)
#   if the schema is fresh: npx prisma migrate deploy && npm run prisma:seed

# 3. Frontend
cd frontend
npm run dev            # → http://localhost:5173  (proxies /api + /socket.io to :3000)
```

### Auth for local testing

- **Email / password:** `admin@hatch.local` / `devpass123`
- **Loadtest bypass** (already enabled — `LOAD_TEST_AUTH_BYPASS=true` in
  `backend/.env`): send `Authorization: Bearer loadtest:demo_ada` (or
  `demo_grace` / `demo_linus`) — logs in as that seeded user, no password. Also
  valid as a Socket.IO handshake token.
- `backend/.env` is the file the app reads (**not** `.env.development`).

### Phone / LAN access

With `vite.config.js` `host: true` (see uncommitted change), restart
`npm run dev` and open `http://<pc-wifi-ip>:5173` on a phone on the same Wi-Fi.
PC Wi-Fi IP at time of writing: `192.168.1.229`. If it won't connect, allow
inbound TCP 5173 in Windows Firewall (Private profile) — needs admin.

## Smoke / e2e commands (frontend)

```bash
cd frontend
npm run lint
npx vitest run
npm run build
npm run e2e                       # Playwright — login, post, notifications, messages
node scripts/realtime-smoke.mjs   # two Socket.IO clients, DM over REST, asserts live delivery
```

## Still open (backlog, priority order)

1. `/socket.io` in prod — leave `VITE_WS_URL` empty so the same-origin proxy handles it.
2. Cosmetic rename: `ClerkService` / `ClerkModule` / `lib/clerk/` →
   `SessionAuthService` / `lib/session-auth/` (~8 import sites + the test factory).
3. Delete the now-dead `textToPortfolioBlocks` from `frontend/src/services/content.js`
   (the block editor replaced it).
4. Wire the hidden settings screens (Integrations / Billing / Campus Rep / …)
   if/when their endpoints exist.
5. **HLD / hardening:** Cloudflare hosting prep (auth layer is already
   edge-portable — Web Crypto HS256 + PBKDF2 + RS256/JWKS); consolidate the inert
   nested `.github/workflows` to repo root and run the Playwright e2e in CI;
   broader structured error-toast coverage beyond the 429 toast.

## Hard constraints (carry forward)

- **No backend behavior changes** beyond what's already done — the API/logic
  are considered frozen for this integration effort.
- **Git commits must NOT add a `Co-Authored-By: Claude` trailer.** Commit with
  `git -c commit.gpgsign=false commit -m "..."` and no co-author line.
- After each commit: `git branch -f chore/restructure-and-integration main` then
  `git push origin main chore/restructure-and-integration`.
- Keep this file, `integration-plan.md`, and
  `~/.claude/plans/see-all-the-backend-clever-dongarra.md` in sync.
