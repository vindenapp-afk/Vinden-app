# Resume here — state as of 11 Oct 2026

Everything below is **committed locally on `main` (not pushed)**. Working tree was clean when this was written.

## What exists now
| Area | Where |
|---|---|
| Audit plan + all reports | `docs/audit/AUDIT-PLAN.md` (index) |
| Open product decisions + recommendations | `docs/audit/DECISIONS-NEEDED.md` |
| HLD / LLD | `docs/architecture/HLD.md`, `LLD.md` |
| Full local stack + CLI | `infra/docker/docker-compose.yml`, `scripts/stack/stack.mjs`, `docs/deployment/dev-stack.md` |
| CI (root) incl. `stack-e2e` job | `.github/workflows/ci.yml` |

## Run it again
```sh
docker start $(docker ps -aq)             # or just:
node scripts/stack/stack.mjs up --obs --no-build   # app http://localhost:8080, grafana :3001
node scripts/stack/stack.mjs smoke                 # expect 13/13
```
Login `admin@hatch.local` / `devpass123`. Stop any host-run API first (same queues). After `bypass on`, always `bypass off`.

## Verified (so you don't redo it)
Backend unit 1 030+, integration 22/22 suites (needs a fresh Expo export in `.local/reliability/web`), frontend 134, AI service 168, smoke 13/13, chaos: api/worker kill, cache/queue Redis, MinIO, AI, Postgres, restore drill.

## AWS readiness — status after the 12 Oct pass (details: `docs/deployment/aws.md`)
| # | Blocker | Status |
|---|---|---|
| 1 | CD workflows in `backend/.github` | **Fixed** — all workflows in root `.github/` (actionlint clean); CD runs from `backend/` working dir |
| 2 | No web hosting | **Fixed in code** — `modules/web` (S3 + CloudFront, `/api` + `/socket.io` → ALB) + `deploy-web` job; unapplied |
| 3 | Terraform never validated | **Validated** (fmt + validate both envs in CI, tfsec HIGH+ clean, multi-platform lock files). Found & fixed: Neon module wrong for provider 0.6; stale/broken ECS secret list (Clerk keys, missing JWT_SECRET/SMTP). `plan`/`apply` still needs your credentials. DNS/WAF/ACM not in Terraform |
| 4 | Queue Redis durability | **Decided: option A** — ElastiCache + failover notifications + `scripts/replay-outbox.ts` (verified end to end); MemoryDB only if needed (needs cluster-mode BullMQ changes) |
| 5 | Alarms / worker autoscaling | **Done in code** — `modules/alarms`, worker scaling on backlog-per-task (EMF) + CPU, min 2 workers |
| 6 | Media malware scanning | **Open** (stub worker) |
| 7 | Prod-like load test | **Open** |
Also fixed: all 15 queues are now in the depth gauge (verification/match-index were missing); ECS containers read-only/no-caps.

## Decisions (`docs/audit/DECISIONS-NEEDED.md`)
Done 12 Oct: privacy audiences enforced (profile, timeline, search), 7-day sliding sessions, queue durability option A.
Still open: private-community preview · tap-target size · feed/verification caching (all low priority).

## Suggested order when you come back
1. Push + open a PR so CI runs `stack-e2e` on Linux (first Linux run is unproven).
2. Answer the decisions → implement.
3. AWS blockers 1–2 → `terraform plan` on staging.
