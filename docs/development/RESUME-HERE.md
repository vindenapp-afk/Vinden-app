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
Backend unit 1 021+, integration 22/22 suites (needs a fresh Expo export in `.local/reliability/web`), frontend 134, AI service 168, smoke 13/13, chaos: api/worker kill, cache/queue Redis, MinIO, AI, Postgres, restore drill.

## Not ready for AWS — blockers, in order
1. CD workflows live in `backend/.github/` (GitHub ignores them) → move to root `.github/`; build + push images to ECR by digest.
2. No web hosting in Terraform → S3 + CloudFront for the SPA, route `/api/*` and `/socket.io/*` to the ALB.
3. Terraform never planned/applied; no DNS (Route 53) or WAF.
4. Queue Redis on ElastiCache has no AOF; `rediss://` + BullMQ untested → decide on durability story.
5. No CloudWatch alarms; workers don't autoscale on queue depth (API CPU only).
6. Media not malware-scanned (post-processing worker is a stub).
7. No load/soak on production-like hardware (laptop p95 = 332 ms vs 300 ms target).
Smaller: ECS `readonlyRootFilesystem`, pin MinIO/PgBouncer tags, delete stale `docker-db-1` container.

## Decisions waiting on you (`docs/audit/DECISIONS-NEEDED.md`)
JWT lifetime (30 d → 7 d + renewal?) · privacy settings semantics (`postsVisibility` etc. are stored but unenforced) · private-community preview · tap-target size · feed/verification caching.

## Suggested order when you come back
1. Push + open a PR so CI runs `stack-e2e` on Linux (first Linux run is unproven).
2. Answer the decisions → implement.
3. AWS blockers 1–2 → `terraform plan` on staging.
