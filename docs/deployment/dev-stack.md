# Dev stack — run the whole system locally

One command brings up the production topology at small scale: edge → 2× `api` → PgBouncer → PostgreSQL, 2× `worker`, two Redis, MinIO, AI sidecar, web, with optional Prometheus/Grafana/Tempo. Design rationale: [HLD](../architecture/HLD.md), component detail: [LLD](../architecture/LLD.md).

## Quick start

```sh
npm ci                                    # once (CLI uses socket.io-client for the realtime check)
node scripts/stack/stack.mjs up --obs     # build + start everything, wait for health
node scripts/stack/stack.mjs smoke        # 13 end-to-end checks through the edge
```
`npm run stack -- <command>` is the same CLI. Open <http://localhost:8080>; log in `admin@hatch.local` / `devpass123` (dev-only credentials; the hash is the committed one in `backend/.env.development`).

Requirements: Docker Desktop (Windows/macOS) or Docker Engine (Linux), Node 22. First build takes several minutes (API image `npm ci`, web build); later starts reuse layers.

### Linux note
Presigned upload URLs are signed for one host that **both** the api container and the browser must resolve. Docker Desktop provides `host.docker.internal` for both; on Linux set it to the machine's address: `S3_PUBLIC_HOST=$(hostname -I | awk '{print $1}') node scripts/stack/stack.mjs up`.

## Services

| Service | Role | Host port | Notes |
|---|---|---|---|
| `edge` | nginx LB: `/api`, `/socket.io` → api replicas, `/` → web | **8080** | re-resolves replicas every 5 s; retries only idempotent requests |
| `web` | static SPA (Vite build) | — | same-origin: no API URL baked in |
| `api` ×2 | `PROCESS_ROLE=api`: HTTP + Socket.IO | — | read-only rootfs, non-root, `no-new-privileges`, 1 CPU / 768 MB, 35 s stop grace |
| `worker` ×2 | `PROCESS_ROLE=worker`: 15 queue consumers + scheduler | — | same image |
| `migrate` | one-shot `prisma migrate deploy` (direct DB) | — | gates api/worker start |
| `pgbouncer` | transaction pooling, bounded waits | — | apps use it; migrations bypass it |
| `postgres` | PostgreSQL 16 + pgvector, `pg_stat_statements` | 5433 | healthcheck, slow-query log > 500 ms |
| `redis-cache` / `redis-queue` | LRU cache / AOF + noeviction queue | 6379 / 6380 | |
| `minio` + `createbuckets` | S3-compatible storage, `hatch-uploads`, `hatch-backups` | 9000 / 9001 | |
| `ai-service` | FastAPI sidecar | 8000 | provider keys optional (`backend/ai-service/.env`) |
| `mailhog` | SMTP catcher | 8025 | OTP emails |
| `prometheus`, `alertmanager`, `tempo`, `grafana`, exporters | `--obs` | 9090, 9093, 3200, **3001** | api/worker replicas discovered via DNS; postgres/redis exporters |

## CLI

| Command | What it does |
|---|---|
| `up [--obs] [--api N] [--worker N] [--no-build]` | build, start, wait healthy, enable `pg_stat_statements` |
| `status [--db]` | containers + edge readiness (+ top queries by total time) |
| `scale api=3 worker=4` | change replica counts live (edge and Prometheus pick them up) |
| `smoke` | 13 checks: edge, SPA, readiness, auth, write, read, **async consumer**, **upload → direct PUT → complete → CDN**, **WebSocket**, rate-limit headers, replicas |
| `chaos <fault> [--bypass] [--seconds N]` | inject a fault under load and print a per-second success/503/fail table |
| `bypass on|off` | seed 50 fixture users and toggle the **local-only** auth bypass so load isn't capped by the per-user limiter |
| `load [smoke|average|stress]` | seed, enable bypass, run k6 through the edge, restore |
| `backup` / `restore-drill` | `pg_dump -Fc` to `.local/backups`; restore into a scratch DB and compare row counts |
| `logs [service]`, `down [--volumes]` | tail logs; stop (optionally delete data) |

Fault names: `api-kill`, `worker-kill`, `redis-cache`, `redis-queue`, `postgres`, `minio`, `ai-service`.

## What has been verified on this stack (11 Oct 2026)

Environment: Windows 11 laptop, Docker Desktop (WSL2), everything co-located, observability profile running. Treat latencies as **lower-bound hardware**, not capacity.

### Smoke — 13/13 pass
Includes a real presigned upload through the public MinIO address and a WebSocket handshake through the edge.

### Fault drills (3 readers + 1 writer, 8 s healthy → fault → heal at 20 s)
| Fault | Success | Behaviour during fault | Recovery |
|---|---|---|---|
| Kill 1 api replica | 99.6 % (4 in-flight lost) | edge retries on the survivor; one 2 s p95 spike (connect timeout) | immediate |
| Kill 1 worker replica | 100 % | other worker consumes; leased job re-driven | immediate |
| Stop cache Redis | 100 % | limiter fails open; caches miss | immediate |
| Stop queue Redis | 100 % | writes ~3 s (enqueue deadline), events held in SQL outbox, `/ready` 503 | outbox drains on return |
| Stop MinIO | 100 % | feed/post path unaffected; upload completion 503 | immediate |
| Stop AI sidecar | 100 % | verification ends `failed/sidecar_unavailable` | immediate |
| **Stop PostgreSQL** | 40–76 % (503 at ~40/s, **0 hard failures**) | fail-fast 503 within the pooler wait bound; sessions preserved | **1–2 s** after DB is back |

Two real defects were found by these drills and fixed here: (1) PgBouncer's default 120 s `query_wait_timeout` turned a database outage into hung requests (no 503s for ~12 s) → bounded waits; (2) the compose k6 service pointed at the edge root, so the load test measured the SPA fallback and reported a perfect result → `BASE_URL` fixed and the k6 check now requires `application/json`.

### Load (k6 smoke, 10 VUs, 6 endpoints incl. works feed, through edge + 2 api + pooler)
median 82 ms, p95 332 ms, max 548 ms, **0 % errors**, 600 checks all green. The p95 is above the 300 ms product target on this hardware; use a production-like host before treating it as a regression or a pass.

### Backup / restore
`pg_dump -Fc` (877 KiB) restored into a scratch database; 10 key tables matched row-for-row; all migrations present.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Upload `PUT` fails / `complete` 503 | presign host unreachable from where the PUT runs | set `S3_PUBLIC_HOST` (Linux) |
| `npm ci` fails in the api build | `backend/package-lock.json` out of sync (generate it with the **same npm major as the image**: run `npm install --package-lock-only` inside `node:22-alpine`) | regenerate lockfile |
| Everything 429 | one identity above 100 req/min | `bypass on` for load/chaos; never in production |
| Port in use (3000/8080/5433…) | a host-run API/dev server | stop it; the stack uses 8080 for the app |
| `compose up` waits on `migrate` | schema migration failing | `docker compose -f infra/docker/docker-compose.yml logs migrate` |

## Differences from production (deliberate)
Single AZ; no TLS; MinIO instead of S3/CloudFront (so `NODE_ENV=staging` — `production` refuses a custom S3 endpoint); Postgres is a single container (no failover); queue Redis is a single instance; secrets are dev defaults; no WAF. The production config guard (`config.schema.ts`) is exercised by unit tests, not by this stack.
