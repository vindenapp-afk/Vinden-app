# Hatch — Production Deployment on AWS

> **What this document is:** the complete, step-by-step production deployment of Hatch on **Amazon Web Services** — every service, every DNS record, every environment variable, every command. It is written to be followed by someone who has **never used ECS before**: each step says _what_ to do and _why_ it matters. If you have never used **AWS at all**, start with [`deployment_aws_beginner_guide.md`](./deployment_aws_beginner_guide.md) — a click-by-click walkthrough (from console login onward) that follows this doc phase by phase. This is the current production target (decided 2026-07-12); it **supersedes** `deployment_hetzner.md`, which is kept only for the salvageable theory in its backup/monitoring sections.
>
> **Region:** `ap-south-1` (Mumbai) — lowest latency for an India-centric user base. Everything below is region-agnostic; you pick it once in §2 and the rest follows.
>
> **Target capacity:** 5,000–10,000 concurrently connected users at launch, with a documented scale-out path (§15) to the architecture's 50k-WebSocket NFR. Formal load-test proof against the NFRs (feed p95 < 300 ms) is Stage 10's gate — this topology is sized to get there.
>
> **Scope:** backend API (NestJS + BullMQ workers + Socket.IO), the `ai-service` FastAPI sidecar (resume parsing + proof-of-work verification), PostgreSQL 16, two Redis instances, S3 object storage + CloudFront CDN, the load balancer, secrets, observability, backups/DR, CI/CD, and the Expo mobile frontend (EAS builds + OTA — unchanged from the Hetzner doc; it never deploys to your cloud).
>
> **Runnable-later:** you can walk this document top-to-bottom the day you're ready to launch. The CD pipeline (`cd.yml`) is merged and gated; its AWS steps activate once you set the `AWS_DEPLOY_ENABLED` repo variable (§13).
>
> **Provisioning: Terraform (default) or manual.** `infra/terraform/` now contains **seven working modules** (`vpc`, `ecr`, `ecs`, `elasticache`, `neon`, `s3`, `secrets-manager`) plus wired `environments/production` and `environments/staging` roots — see **§11a** for the walkthrough. **Appendix B** remains the equivalent console/CLI checklist if you would rather click through it once to understand what is being created; the two produce the same topology. **⚠ One divergence you must decide before applying: the Terraform ships a `neon` module (managed serverless Postgres), while §6 of this document defaults to RDS.** They are alternatives, not layers — pick one (§6 and §11a both explain the trade-off and the swap).
>
> **⚠ Not yet in the repo (write before or shortly after launch):** `docs/slo.md` and `docs/runbooks/` (§14), and queue-depth→CloudWatch publishing for worker autoscaling (§10). Everything else this document references now exists.
>
> ### 🧭 The two paths differ in four visible ways — check this table before you copy any command
>
> Terraform and the manual/console path build the same topology, but they name a
> few things differently. Every "why doesn't this match the doc?" moment below
> traces back to one of these four rows, so read it once and refer back:
>
> | | Terraform (§11a) | Manual / beginner guide (Appendix B) |
> |---|---|---|
> | **Database** | Neon serverless (`modules/neon`) | RDS + RDS Proxy (B.5) |
> | **CloudWatch log group** | **one** group, `/ecs/hatch-production` (`/ecs/hatch-staging`) | **one per service**: `/ecs/hatch-api`, `/ecs/hatch-worker`, `/ecs/hatch-ai`, `/ecs/hatch-migrate` |
> | **Security groups** | 3 — `alb`, `app`, `redis` (no `rds-sg`; Neon is outside the VPC) | 4 — plus `rds-sg` (§4) |
> | **`IMAGE_TAG` / `/health` `version`** | whatever you set by hand; **`cd.yml` sets the FULL 40-char `github.sha`** | the short sha you tagged, if you follow §12 step 3 |
>
> The last row is the one that bites: a manual first deploy reports a **short**
> sha, and the very next CD deploy reports a **full** one. Both are correct.
> Compare `/health`'s `version` against the sha in the form that produced it
> (§12 step 6b spells out both), and never assume a length.
>
> Service, family and cluster names are the **same** on both paths (`hatch`,
> `hatch-api`, `hatch-worker`, `hatch-migrate`, `hatch-ai`) — `cd.yml` hardcodes
> them, so Terraform and Appendix B both have to match it, and they do.
>
> ### ⚑ v1 launch scope (decided 2026-07-29)
>
> **v1 deploys the backend only, without the self-hosted metrics stack.** Concretely:
>
> | | v1 | Notes |
> |---|---|---|
> | ECS `hatch-api`, `hatch-worker`, `hatch-ai` | ✅ deploy | all three are created by Terraform (§11a) and rolled by `cd.yml` |
> | RDS/Neon, ElastiCache ×2, S3 + CloudFront, ALB, Secrets Manager | ✅ deploy | unchanged |
> | **CloudWatch alarms + Sentry + external uptime check** | ✅ **keep** | §14 layer 1 and 3 — zero app config, this is the "is it down" net |
> | **`hatch-observability` (Prometheus + Grafana + Tempo + Alertmanager)** | ❌ **skip** | §11 — deferred past v1 |
>
> Skipping the metrics stack requires **no changes and no flags**: `infra/terraform/`
> never contained it, and the local stack in `docker-compose.yml` is already behind
> `profiles: ['observability']`. §11 is a standalone chapter — just don't do it yet.
> `/metrics` on 9464 keeps being exposed by the app; nothing scrapes it, which is
> harmless. Everything in §11 stays valid for when you do stand it up.
>
> **The one thing this decision does NOT let you skip:** `AI_SERVICE_URL` and
> `AI_SERVICE_TOKEN` are production **boot guards** (`config.schema.ts`) — the API
> refuses to start if the URL contains `localhost` or the token is still the dev
> default. Take `terraform output ai_service_url` and put it in the secret.
>
> **Gap-fix pass (2026-07-12):** this doc was audited against the repo and the code was patched so every behavior the doc relies on actually exists. See **Appendix C** for the list of changes (graceful shutdown, helmet/CORS/body-cap, task-role S3 auth, `/health` version field, `/ready` queue-Redis check, worker+resume deploys in `cd.yml`, seed config, `.dockerignore`).

---

## TL;DR: Component Architecture

**Where it lives:** the entire backend runs as **containers on AWS Fargate** (serverless containers — no EC2 hosts to patch) inside one **ECS cluster**, from a single Docker image built from `infra/docker/Dockerfile.api`. Managed AWS services handle the stateful pieces (database, cache, object storage), so there are no databases or Redis instances for you to babysit on a box.

**The components & connections:**

1. **Route 53 (DNS)** — resolves `api.hatch.co.in`, `cdn.hatch.co.in` to the load balancer / CDN. **ACM** issues the TLS certificates.
2. **CloudFront (CDN)** — serves public media (avatars, post images) from S3 at the edge, so most media bytes never hit your origin. `cdn.hatch.co.in`.
3. **Application Load Balancer (ALB)** — the only public entry point for the API. Terminates TLS, health-checks tasks, and forwards both HTTP and **WebSocket** traffic to the API tasks. `api.hatch.co.in`.
4. **ECS Service `hatch-api` (Fargate, ×2+)** — identical containers serving HTTP + Socket.IO. Behind the ALB, autoscaled on request count / CPU. Runs with `PROCESS_ROLE=api` (HTTP/WS only, no queue workers).
5. **ECS Service `hatch-worker` (Fargate, ×1+)** — the same image with `PROCESS_ROLE=worker`: runs the BullMQ workers (notifications, counters, media, exports, scheduler…). Not behind the ALB. Autoscaled on **queue depth**.
6. **ECS Service `hatch-ai` (Fargate, ×1)** — the Python `ai-service` sidecar (resume parsing + proof-of-work verification). Internal only (Cloud Map); calls Groq + anonymous GitHub API over the internet.
7. **RDS for PostgreSQL 16** — the primary datastore, with automated backups + point-in-time recovery. Reached through **RDS Proxy** (connection pooling) by the app; directly by migrations.
8. **ElastiCache for Redis ×2** — cache cluster (LRU) for rate-limiting/idempotency/presence/pubsub, and a **separate** queue cluster (`noeviction`) for BullMQ. This split is mandatory (BullMQ requires `noeviction`).
9. **S3** — a private bucket for all uploads (media, avatars, résumés, data exports). Bytes never transit the API: uploads are direct-to-S3 via presigned PUTs; downloads are CloudFront (public media) or presigned GET (private files).
10. **Secrets Manager** — every secret (DB URLs, Redis URLs, Clerk keys, Groq key). Injected into tasks at start; nothing sensitive in the image or repo.
11. **CloudWatch** — container logs (`awslogs` driver), infra metrics, and alarms. **This is the whole of v1 monitoring**, alongside Sentry and an external uptime check (§14). Self-hosted **Prometheus + Grafana** for RED/queue/WS dashboards is written and ready but **deferred past v1** (§11); Amazon Managed Prometheus/Grafana is the documented alternative when you do stand it up.

**External SaaS (unchanged):** Clerk (auth + webhooks) · Groq (résumé keywords) · FCM/APNs (push) · Sentry (errors, optional).

---

## 1. Topology overview

```
                              ROUTE 53 (DNS)  +  ACM (TLS certs)
                                │ api.hatch.co.in   → ALB
                                │ cdn.hatch.co.in   → CloudFront
                                ▼
        Internet ──► CloudFront (cdn.) ──► S3 (public media, cached at edge)
        Internet ──► ALB (api., :443, HTTP + WebSocket)
                        │  (target group, health check /api/v1/health)
                        ▼
   ┌──────────────────── VPC (ap-south-1, 2 AZs) ────────────────────────┐
   │  Public subnets:   ALB, NAT Gateway                                  │
   │  Private subnets:  ECS Fargate tasks, RDS, ElastiCache, RDS Proxy    │
   │                                                                      │
   │  ECS cluster "hatch":                                                │
   │    hatch-api    ×2  (PROCESS_ROLE=api)    ◄─ ALB target             │
   │    hatch-worker ×1  (PROCESS_ROLE=worker) ─ queue-depth autoscale   │
   │    hatch-ai     ×1  (FastAPI, internal via Cloud Map)               │
   │    hatch-observability ×1 (Prometheus + Grafana) — NOT IN v1 (§11)  │
   │                                                                      │
   │  api/worker tasks ──► RDS Proxy ──► RDS PostgreSQL 16 (Multi-AZ)     │
   │                   ──► ElastiCache Redis (cache, LRU)                 │
   │                   ──► ElastiCache Redis (queue, noeviction)          │
   │                   ──► S3 (SDK, via VPC gateway endpoint)             │
   │                   ──► Secrets Manager (injected at task start)       │
   │                   ──► hatch-ai (Cloud Map DNS)                       │
   │                   ──► CloudWatch Logs (awslogs driver)               │
   └──────────────────────────────────────────────────────────────────────┘

Mobile app (Expo / EAS):
  EAS Build → Play Store / App Store · EAS Update (OTA) · EXPO_PUBLIC_API_URL → https://api.hatch.co.in/api/v1
```

**Deliberately NOT public:** RDS, both ElastiCache clusters, RDS Proxy, `ai-service`, and the app's `/metrics` port (9464). They live in private subnets with security groups that only admit the app tasks. Only the ALB (443) and CloudFront are internet-facing.

**Why the api/worker split:** one Docker image, two ECS services differentiated by the `PROCESS_ROLE` env var. `api` tasks serve HTTP/WS and register **no** BullMQ workers; `worker` tasks run the workers and no public routes. This lets you scale the two independently — HTTP load scales the API without multiplying queue consumers, and a queue backlog scales workers without touching the web tier. Locally and in CI, `PROCESS_ROLE` is unset (defaults to `all`) so one process does everything — dev is unchanged.

**WebSockets:** the ALB forwards WS natively (no sticky sessions needed — the Socket.IO Redis adapter on the cache cluster makes every `server.to(room)` reach sockets on all API tasks). The mobile client **must** use `transports: ['websocket']` when its Socket.IO client is added (`frontend/` has no realtime client yet — the backend tests use it, so copy their config). Set the ALB idle timeout to 120 s so long-lived WS connections aren't cut.

---

## 2. Accounts & prerequisites

| Item                             | Needed for                | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AWS account** + IAM admin user | Everything                | Enable MFA on root; do daily work as an IAM user/role, never root. Set a **Budget alert** (Billing → Budgets) before you provision anything.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Region = `ap-south-1`**        | All resources             | Pick once. Every console page and CLI call must be in this region.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Domain name                      | DNS                       | `hatch.co.in` is the placeholder — replace globally. Move the domain (or a subdomain) to a **Route 53 hosted zone**, or delegate `api.`/`cdn.` to it.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **ACM certificate**              | TLS                       | Request a public cert in `ap-south-1` for `api.hatch.co.in` (for the ALB) and one in **`us-east-1`** for `cdn.hatch.co.in` (CloudFront requires us-east-1 certs). DNS-validate both.                                                                                                                                                                                                                                                                                                                                                                                              |
| **ECR repositories** `hatch-api` **and** `hatch-ai` | Image registry            | Two repos — the Node app and the Python sidecar ship as separate images, and `cd.yml` pushes both. `aws ecr create-repository --repository-name hatch-api --region ap-south-1` (repeat for `hatch-ai`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| GitHub repo + **OIDC role**      | CI/CD without static keys | Create an IAM OIDC identity provider for GitHub Actions and a deploy role it can assume (§13). No long-lived AWS keys in GitHub.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Clerk — production instance**  | Auth                      | Dev keys (`sk_test_…`) must not ship. Create the prod instance, configure Google OAuth with production credentials, note `sk_live_…`/`pk_live_…` + a **webhook signing secret** for the endpoint `https://api.hatch.co.in/api/v1/webhooks/clerk`. Subscribe the webhook to **`user.created`, `user.updated`, `user.deleted`** (identity sync). ⚠ Order matters: the endpoint must be live and verified **before** the first real user signs in, or their identity row is never created — configure the webhook right after the first deploy (§12 step 6), before opening the app. |
| **Groq**                         | ai-service (résumé + verification)  | Create a **fresh** API key for prod. ⚠ Rotate/revoke the key that circulated during Stage-7 planning — it is burned.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Firebase project                 | Push (`PUSH_DRIVER=fcm`)  | Service-account JSON for the backend; `google-services.json` for the Android app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Expo account + **EAS**           | Mobile builds & OTA       | Free tier builds work.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Sentry (optional)                | Error tracking            | `SENTRY_DSN` is already in the config schema.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

---

## 3. DNS plan (Route 53)

| Record            | Type      | Target                  | Purpose                                          |
| ----------------- | --------- | ----------------------- | ------------------------------------------------ |
| `api.hatch.co.in` | A (Alias) | ALB                     | REST + WebSocket (Socket.IO)                     |
| `cdn.hatch.co.in` | A (Alias) | CloudFront distribution | Public media delivery (avatars, posters, images) |
| `app.hatch.co.in` | A (Alias) | ALB or a static host    | Deep links & Universal/App Links routing         |

Notes:

- `api.` points at the ALB and must **not** be cached (it's dynamic + WebSocket).
- `cdn.` points at CloudFront, which fronts the S3 bucket. `getCdnUrl()` in `storage.service.ts` emits `https://<CLOUDFRONT_DOMAIN>/<key>`, so set `CLOUDFRONT_DOMAIN=cdn.hatch.co.in`.
- Presigned S3 uploads/downloads use the **S3 endpoint directly** (`<bucket>.s3.ap-south-1.amazonaws.com`) — no dedicated `s3.` subdomain needed on AWS (unlike the MinIO setup), because the AWS SDK generates and signs those URLs itself. Leave `S3_ENDPOINT` **unset** in production so the SDK uses the real AWS endpoint.

---

## 4. Networking (VPC)

A standard two-AZ VPC. Terraform creates it (`modules/vpc`, §11a); on the manual path the console's "VPC and more" wizard builds the same thing in one pass (Appendix B.1):

- **2 public subnets** (one per AZ): the ALB and a NAT Gateway.
- **2 private subnets** (one per AZ): all ECS tasks, RDS, ElastiCache, RDS Proxy. No public IPs.
- **Internet Gateway** for the public subnets; **NAT Gateway** so private tasks can reach the internet (Clerk, Groq, FCM, ECR pulls) without being reachable _from_ it.
- **VPC gateway endpoint for S3** — so S3 traffic from tasks stays on the AWS backbone (cheaper + faster than NAT). Optionally interface endpoints for ECR, Secrets Manager, CloudWatch Logs to cut NAT cost.

**Security groups (the firewall):**

| SG                         | Inbound        | From                     | Needed on |
| -------------------------- | -------------- | ------------------------ | --------- |
| `alb-sg`                   | 443            | `0.0.0.0/0`              | both paths |
| `app-sg` (ECS tasks)       | 3000           | `alb-sg` only            | both paths |
| `app-sg`                   | 8000           | `app-sg` itself          | both paths — api/worker → the `hatch-ai` sidecar |
| `app-sg`                   | 9464 (metrics) | `observability-sg` only  | **only if you deploy §11** — not in v1 |
| `rds-sg`                   | 5432           | `app-sg` **+ `rds-sg`**  | **RDS path only** — Neon is outside the VPC, so Terraform creates no `rds-sg` |
| `redis-sg` (both clusters) | 6379           | `app-sg` only            | both paths |

So the v1 manual/RDS path needs **four** groups (`alb`, `app`, `rds`, `redis`), and Terraform creates **three** (`alb`, `app`, `redis` — no `rds-sg`, because Neon is not in your VPC). `observability-sg` only appears if and when you stand up §11.

Everything else is denied by default. This is the §C5 "contextual boundary" applied at the network layer: the database and Redis are unreachable except from the app tasks.

> ⚠ **The `rds-sg` self-reference is load-bearing.** RDS Proxy (§6) and the RDS instance both sit in `rds-sg`, and security-group _membership_ grants nothing — traffic between members needs an inbound rule whose source is the group itself. Without it the **proxy → instance** hop is silently blocked while everything observable stays green: app → proxy is allowed (from `app-sg`), migrations use the direct instance URL (also from `app-sg`), and the proxy resource reports "Available". The failure only surfaces as runtime queries hanging through `DATABASE_URL` (and the proxy's _target_ showing Unavailable). Alternative design: give the proxy its own `rds-proxy-sg` and allow 5432 from it — equivalent, one more group to manage.

---

## 5. Container image (ECR)

The image is built from the existing multi-stage `infra/docker/Dockerfile.api` (Node 22 Alpine) — no changes needed for AWS. CI pushes two tags per deploy: `:<git-sha>` (immutable — what tasks actually run, so rollback = redeploy a previous sha) and `:latest` (convenience).

> **Short vs full sha.** The manual command below tags with the **short** sha because it's readable; `cd.yml` uses the **full** `github.sha`. Both are fine — they're just tags — but whichever you use must also go into `IMAGE_TAG`, because that is what `/health` reports as `version` and what the deploy verification compares (§12 step 6b handles both lengths).

```bash
# One-time: create BOTH repos (the sidecar ships as its own image)
aws ecr create-repository --repository-name hatch-api --region ap-south-1
aws ecr create-repository --repository-name hatch-ai  --region ap-south-1
# The CD pipeline (§13) does the build+push; manually it's:
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <acct>.dkr.ecr.ap-south-1.amazonaws.com
docker build -f infra/docker/Dockerfile.api -t <acct>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:$(git rev-parse --short HEAD) .
docker push <acct>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:<sha>
```

The `ai-service/` image builds from its own Dockerfile and pushes to a second ECR repo `hatch-ai` (the `ai-service` CI job already builds it).

---

## 6. Database (RDS for PostgreSQL 16)

**Instance:** start at `db.t4g.medium` (2 vCPU, 4 GB — burstable, ARM/Graviton, cheap), Multi-AZ **on** for production (a standby in the second AZ, automatic failover). Storage: gp3, 50 GB with autoscaling enabled.

**Backups & PITR (this is the DR exit gate):** enable automated backups with a **7-day** retention window — this gives you point-in-time recovery to any second in that window with zero extra tooling. Also take a manual snapshot before each risky migration. (Contrast with the Hetzner doc's hand-rolled `pg_dump` cron — RDS does this natively.)

**Connection URLs — the two-URL contract the code already expects:**

- `DATABASE_URL` → the **RDS Proxy** endpoint (pooled). The app runtime uses this. RDS Proxy multiplexes the many short-lived Fargate connections onto a small pool, which matters because every task holds its own Prisma pool.
- `DIRECT_DATABASE_URL` → the **RDS instance** endpoint (direct). Prisma **migrations** use this (`prisma migrate deploy`), because migrations need a real session, not a proxied one.

Both point at the same database; only the host differs. Format:

```
DATABASE_URL=postgresql://hatch:<pw>@hatch-proxy.proxy-xxxx.ap-south-1.rds.amazonaws.com:5432/hatch?sslmode=require
DIRECT_DATABASE_URL=postgresql://hatch:<pw>@hatch.xxxx.ap-south-1.rds.amazonaws.com:5432/hatch?sslmode=require
```

**Creating the app database/user (easy to miss):** RDS gives you a _master_ user at creation. Either name the master user `hatch` and set "Initial database name" to `hatch` when creating the instance (simplest — the URLs above then work as-is), or connect as master afterwards and run `CREATE DATABASE hatch; CREATE USER hatch WITH PASSWORD '…'; GRANT ALL ON DATABASE hatch TO hatch;`. Appendix B.5 has the full sequence, including the RDS-Proxy prerequisites (the proxy needs its _own_ Secrets Manager secret holding the DB credentials plus an IAM role to read it — it does not reuse the app's secret).

> **Neon alternative — and what the Terraform actually does.** If you'd rather use Neon (managed serverless Postgres, the architecture doc's original pick) instead of RDS: skip RDS + RDS Proxy entirely (Appendix B.5) and set `DATABASE_URL` to Neon's **pooled** connection string (it already appends `&pgbouncer=true`) and `DIRECT_DATABASE_URL` to its **direct** string. Nothing else changes — the app is datastore-host-agnostic.
>
> **⚠ `infra/terraform/` provisions Neon, not RDS.** `modules/neon` creates the project/branch/role/database and outputs both URLs; there is no `modules/rds`. So the two provisioning paths currently disagree on the database:
>
> | | Terraform (`§11a`) | Manual (Appendix B.5) |
> |---|---|---|
> | Database | Neon serverless | RDS + RDS Proxy |
> | Autoscaling | 0.5–4 CU, scales to zero in staging | fixed instance class |
> | PITR | Neon branch restore (7 d) | RDS PITR (7 d) |
> | Billing | separate Neon invoice | one AWS bill |
> | DR drill | branch-from-timestamp | snapshot → scratch instance (§15) |
>
> **Pick one before you provision.** RDS is this document's default because it keeps everything in one AWS bill and its snapshot restore *is* the DR drill in §15. Neon is cheaper at low traffic (it suspends when idle) and needs no proxy. To use RDS with Terraform, delete the `module "neon"` block from the environment root and write a `modules/rds` — the module header in `modules/neon/main.tf` documents that swap. To use Neon manually, skip B.5 and paste Neon's two URLs into Secrets Manager.

---

## 7. Cache & queue (ElastiCache for Redis ×2)

Two **separate** Redis (or Valkey) replication groups — the split is mandatory and non-negotiable:

| Cluster       | Node              | Eviction policy                           | Used for                                                             |
| ------------- | ----------------- | ----------------------------------------- | -------------------------------------------------------------------- |
| `hatch-cache` | `cache.t4g.small` | `allkeys-lru` (default)                   | Rate-limiting, idempotency, presence, Socket.IO pub/sub, view-dedupe |
| `hatch-queue` | `cache.t4g.small` | **`noeviction`** (custom parameter group) | BullMQ jobs                                                          |

**Why two:** BullMQ stores jobs in Redis and **must not** have them silently evicted under memory pressure — losing a job means losing a notification or a counter update. So the queue cluster runs `noeviction` (writes fail loudly at the ceiling instead of dropping data), while the cache cluster runs LRU (evicting cold cache entries is fine and desirable). You cannot get both behaviors from one cluster.

Create a **custom cache parameter group** for `hatch-queue` with `maxmemory-policy=noeviction` and attach it. Enable Multi-AZ with automatic failover on both. Set:

```
REDIS_CACHE_URL=rediss://hatch-cache.xxxx.ap-south-1.cache.amazonaws.com:6379
REDIS_QUEUE_URL=rediss://hatch-queue.xxxx.ap-south-1.cache.amazonaws.com:6379
```

(`rediss://` = TLS in transit, which ElastiCache supports; the app's ioredis config already handles `rediss:`.)

The Stage-10 queue-depth alarm (§14) is doubly important here: it's the early warning before the `noeviction` cluster hits its memory wall.

---

## 8. Object storage (S3 + CloudFront)

**Bucket:** one private bucket `hatch-uploads-prod` (Block Public Access **on** — nothing is world-readable directly). Enable **versioning** (protects against accidental overwrite/delete). Lifecycle rule: expire `exports/` objects after 7 days (the data-export JSONs are short-lived — the presigned link is 24 h anyway).

**How bytes flow (unchanged from local MinIO — the code is identical):**

- **Uploads:** the API issues a **presigned PUT** URL; the phone uploads straight to S3. Bytes never transit the API server.
- **Public media** (avatars, post images): served through **CloudFront** at `cdn.hatch.co.in` via an **Origin Access Control (OAC)** — CloudFront is the only principal allowed to read the bucket, so the bucket stays private but media is still fast at the edge.
- **Private files** (résumés, data exports): served via short-lived **presigned GET** URLs, never CloudFront (`storage.service.ts` already routes résumés this way; the Stage-10 export worker uses a 24 h presigned GET).

**CloudFront distribution:** origin = the S3 bucket (via OAC), viewer protocol = redirect-to-HTTPS, cache policy = cache by path (immutable UUIDv7 keys → long TTLs are safe). Alternate domain name `cdn.hatch.co.in` with the **us-east-1** ACM cert.

Production S3 env (note `S3_ENDPOINT` is **absent** — that's what tells the SDK to use real AWS S3, not MinIO):

```
S3_BUCKET=hatch-uploads-prod
S3_REGION=ap-south-1
S3_ACCESS_KEY_ID=<iam key or task-role creds>
S3_SECRET_ACCESS_KEY=<...>
CLOUDFRONT_DOMAIN=cdn.hatch.co.in
```

Prefer giving the **ECS task role** S3 permissions over static keys — then `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` can be dropped and the SDK uses the task role automatically.

> **Media URLs are derived, not stored.** `media_assets.cdn_url` is written once at presign time, but every read path (feed, post detail, company, jobs) recomputes the URL from `storage_key` via `getCdnUrl()`. So the origin always follows current config: correcting `CLOUDFRONT_DOMAIN` heals every existing asset immediately, and no asset can be permanently frozen to a dead URL by a bad deploy. Confirm the resolved origin in the task's startup logs — `StorageService` logs one line at boot:
>
> ```
> [StorageService] Media origin: CloudFront — https://cdn.hatch.co.in/<key>
> ```
>
> A `Media origin: direct S3, no CDN` **warning** there means images will 403 against the private bucket. Production won't start in that state (the config schema rejects a missing `CLOUDFRONT_DOMAIN`), so this warning should only ever appear in dev/staging.

---

## 9. Secrets (Secrets Manager)

Every secret lives in **Secrets Manager**, injected into the task definition's `secrets` block (which maps a secret ARN → an env var inside the container). Nothing sensitive is ever in the image, the repo, or plain `environment` entries.

Full variable list (from `src/lib/config/config.schema.ts` — the app validates these at boot and refuses to start if any required one is missing):

| Variable                                    | Secret?        | Value in production                                                                                                                                                                |
| ------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                  | no             | `production`                                                                                                                                                                       |
| `PORT`                                      | no             | `3000`                                                                                                                                                                             |
| `PROCESS_ROLE`                              | no             | `api` on the api service, `worker` on the worker service                                                                                                                           |
| `DATABASE_URL`                              | **yes**        | RDS Proxy (pooled) URL                                                                                                                                                             |
| `DIRECT_DATABASE_URL`                       | **yes**        | RDS instance (direct) URL — migrations                                                                                                                                             |
| `REDIS_CACHE_URL`                           | **yes**        | ElastiCache cache cluster                                                                                                                                                          |
| `REDIS_QUEUE_URL`                           | **yes**        | ElastiCache queue cluster (`noeviction`)                                                                                                                                           |
| `S3_BUCKET`                                 | no             | `hatch-uploads-prod`                                                                                                                                                               |
| `S3_REGION`                                 | no             | `ap-south-1`                                                                                                                                                                       |
| `S3_ENDPOINT`                               | no             | _(unset — real AWS S3)_                                                                                                                                                            |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | **yes**        | **Omit** — the ECS task role supplies credentials (both keys are optional in the config schema; only MinIO/dev requires them)                                                      |
| `CLOUDFRONT_DOMAIN`                         | no             | `cdn.hatch.co.in` — **required in production** (bare hostname, no scheme or trailing slash); the app refuses to boot without it, since the bucket is OAC-private and direct S3 URLs 403 |
| `CORS_ORIGINS`                              | no             | Comma-separated browser origins, or unset. Unset in production = CORS disabled (the native app sends no Origin header, so it is unaffected). `*` is refused at boot in production. |
| `CLERK_SECRET_KEY`                          | **yes**        | `sk_live_…`                                                                                                                                                                        |
| `CLERK_PUBLISHABLE_KEY`                     | no             | `pk_live_…`                                                                                                                                                                        |
| `CLERK_WEBHOOK_SECRET`                      | **yes**        | `whsec_…`                                                                                                                                                                          |
| `CLERK_JWT_KEY`                             | no             | PEM public key (optional, networkless verify)                                                                                                                                      |
| `OTEL_SERVICE_NAME`                         | no             | `hatch-api`                                                                                                                                                                        |
| `OTEL_EXPORTER_OTLP_ENDPOINT`               | no             | your collector, e.g. the ADOT sidecar `http://localhost:4318` (Stage 10)                                                                                                           |
| `SENTRY_DSN`                                | **yes** (mild) | Sentry DSN (optional)                                                                                                                                                              |
| `METRICS_PORT`                              | no             | `9464` (Stage 10 — scraped privately)                                                                                                                                              |
| `PUSH_DRIVER`                               | no             | `fcm`                                                                                                                                                                              |
| `FCM_SERVICE_ACCOUNT_JSON`                  | **yes**        | the Firebase service-account JSON                                                                                                                                                  |
| `LINK_PREVIEW_ENABLED`                      | no             | `true`                                                                                                                                                                             |
| `AI_SERVICE_URL`                            | no             | `http://hatch-ai.hatch.local:8000` (Cloud Map DNS)                                                                                                                                 |
| `AI_SERVICE_TOKEN`                          | **yes**        | shared secret; must match the sidecar's `SERVICE_TOKEN`                                                                                                                            |
| `IMAGE_TAG`                                 | no             | set by CD to the git sha (surfaced by `/health` for deploy verification)                                                                                                           |
| `MATCH_POOL_SIZE`                           | no             | `400` — filtered jobs re-ranked per match-feed page                                                                                                                                |
| `EMBED_MODEL`                               | no             | `llama-text-embed-v2` — must match the sidecar's embed model                                                                                                                       |
| `LOAD_TEST_AUTH_BYPASS`                     | no             | **Never set it.** `true` disables Clerk verification (see below)                                                                                                                   |

**Production boot guards (config schema):** the app refuses to start in `NODE_ENV=production` if `AI_SERVICE_TOKEN` is still the dev default, `AI_SERVICE_URL` points at localhost, `CORS_ORIGINS` contains `*`, `PUSH_DRIVER=fcm` without `FCM_SERVICE_ACCOUNT_JSON`, `CLOUDFRONT_DOMAIN` is missing or malformed, `S3_ENDPOINT` is set (that selects MinIO), or **`LOAD_TEST_AUTH_BYPASS` is enabled**. A forgotten secret fails loudly at deploy time instead of silently degrading.

> **`LOAD_TEST_AUTH_BYPASS` — read this before load-testing anything.** The k6 suite (`test/load/`) cannot mint real Clerk session JWTs at thousands of VUs, so it authenticates with `Bearer loadtest:<clerk_id>`, which this flag makes `ClerkService` accept without contacting Clerk. **It is a complete authentication bypass**: anyone who knows a user's Clerk id becomes that user. `NODE_ENV=production` + this flag is a **boot failure** by design (pinned by `src/lib/config/config.schema.spec.ts`), so a production task physically cannot start with it on — but that guard only protects you if `NODE_ENV` is genuinely `production`. Never point a load run at an internet-reachable environment, and never set this variable in a task definition, Secrets Manager entry, or ECS environment override.

**`FCM_SERVICE_ACCOUNT_JSON` gotcha:** it's a multi-line JSON blob. Store the _entire file_ as the secret value (`aws secretsmanager create-secret --name hatch/fcm-sa --secret-string file://service-account.json`) and map that ARN to the env var in the task definition — do not try to escape it inline.

**The `hatch-ai` sidecar has its own env contract** (from `ai-service/.env.example`), configured on _its_ task definition, not the Node app's:

Keep this in sync with `ai-service/.env.example` — that file is the source of truth.

| Variable               | Secret? | Value                                                                      |
| ---------------------- | ------- | -------------------------------------------------------------------------- |
| `GROQ_API_KEY`         | **yes** | fresh production key (the Stage-7 one is burned)                           |
| `SERVICE_TOKEN`        | **yes** | must equal the Node app's `AI_SERVICE_TOKEN` (`openssl rand -hex 32`)      |
| `GROQ_MODEL_FAST`      | no      | `llama-3.1-8b-instant`                                                     |
| `GROQ_MODEL_ANALYSIS`  | no      | `llama-3.3-70b-versatile`                                                  |
| `PORT`                 | no      | `8000`                                                                     |
| `MAX_FILE_MB`          | no      | `25`                                                                       |
| `MAX_TEXT_CHARS`       | no      | `12000`                                                                    |
| `CLONE_DEPTH`          | no      | `200`                                                                      |
| `CLONE_TIMEOUT_S`      | no      | `60`                                                                       |
| `CLONE_MAX_MB`         | no      | `200`                                                                      |
| `CODE_TARBALL_MAX_MB`  | no      | `40` — cap on the GitHub code-sample tarball                               |
| `PINECONE_API_KEY`     | **yes** | **optional, silent if absent** — see below                                 |
| `PINECONE_EMBED_MODEL` | no      | `llama-text-embed-v2` — must equal the Node app's `EMBED_MODEL`            |
| `EMBED_DIMENSION`      | no      | `1024` — must equal the `vector(N)` width in migration `20260725120000`    |
| `GOOGLE_API_KEY`       | **yes** | **optional, silent if absent** — see below                                 |

> ⚠ **Two optional keys degrade features silently — nothing crashes and nothing logs a complaint.** Both default to empty and the sidecar keeps serving, so a missing key looks like "the feature is just mediocre" rather than "the feature is off":
>
> | Missing key | Consequence |
> |---|---|
> | `PINECONE_API_KEY` | `/v1/embed` returns 503 → **job matching falls back to lexical + skill-family only**. A supported mode, but not the one you designed. |
> | `GOOGLE_API_KEY` | Google Docs/Slides verification loses the Drive owner-email/-name arms → **ownership degrades to byline-only** (the strongest gdrive arm is worth 0.35 of 0.6). |
>
> Decide deliberately whether you want them at launch. If yes, store each in Secrets Manager and add it to the `hatch-ai` task definition's `secrets` block alongside `GROQ_API_KEY`.

**Rotation:** Secrets Manager supports scheduled rotation; at minimum, rotate the Clerk secret, Groq key, and DB password on a calendar reminder. Document each rotation in the runbook.

---

## 10. ECS services (Fargate)

One cluster, **three services in v1**, from two images (`hatch-api` for Node, `hatch-ai` for Python résumé parsing + verification). Task definitions are created manually the first time (Appendix B.10 has a complete `hatch-api` JSON to copy) — after that, `cd.yml` re-registers new revisions on every deploy, changing only the image tag. (A fourth service, `hatch-observability`, is a third image and is deferred past v1 — §11.)

**Plus one task definition that is NOT a service: `hatch-migrate`.** It's the same `hatch-api` image, same secrets (it needs `DIRECT_DATABASE_URL`), no port mappings, never runs continuously — it exists only as a _family_ for `aws ecs run-task` to execute `npx prisma migrate deploy` as a one-off before each service roll (§12 step 4, automated in `cd.yml`). Create it once by copying the `hatch-api` task definition JSON, renaming the family, and dropping the `portMappings` (Appendix B.10).

| Service               | Image / role                       | Count (start) | Behind ALB?    | Autoscale on                      |
| --------------------- | ---------------------------------- | ------------- | -------------- | --------------------------------- |
| `hatch-api`           | `hatch-api`, `PROCESS_ROLE=api`    | 2             | ✅             | ALB `RequestCountPerTarget` + CPU |
| `hatch-worker`        | `hatch-api`, `PROCESS_ROLE=worker` | 1             | ❌             | **manual at launch** — see the ⚠ below |
| `hatch-ai`            | `hatch-ai`                         | 1             | ❌ (Cloud Map) | CPU                               |
| `hatch-observability` | Prometheus+Grafana                 | —             | internal only  | ❌ **not in v1** (§11)            |

Both `hatch-api` and `hatch-worker` run the same image and both listen on 3000 — `main.ts` always calls `app.listen()`, regardless of `PROCESS_ROLE`. That is why the worker can carry the same container health check as the api even though it serves no public traffic; only the ALB target group is api-only.

**Task settings that matter:**

- **`awslogs` log driver** → CloudWatch Logs (one log group per service). The app's pino logs are already JSON — CloudWatch Logs Insights queries them directly.
- **`stopTimeout: 30`** — on a rolling deploy ECS sends SIGTERM; the app's `enableShutdownHooks()` (Stage 10) then closes BullMQ workers gracefully (finishes in-flight jobs, stops taking new ones). 30 s gives them time; anything still running is retried + absorbed by idempotency.
- **Health check** — the ALB target group checks `GET /api/v1/health` (liveness; dependency-free so it doesn't flap). `/api/v1/ready` (which now also pings the queue Redis — Stage 10) is used for readiness gating.
- **Deployment circuit breaker: ON with rollback** — if new tasks fail health checks, ECS automatically rolls back to the last good task-definition revision. This is the "automated rollback on failed readiness" requirement.

**Worker autoscaling on queue depth — ⚠ not wired yet, launch with manual scaling.** The app exposes queue depth only as a Prometheus gauge (`queue_jobs` on `/metrics`); **nothing currently publishes it to CloudWatch**, so there is no metric for an ECS scaling policy to act on. At launch, run `hatch-worker` at a fixed count (1–2 is ample for early traffic) and scale it by hand (`aws ecs update-service --desired-count N`) when the Grafana/`/metrics` queue-depth number climbs. To automate later, pick one: (a) an ADOT collector sidecar on the worker task scraping `:9464` and emitting to CloudWatch EMF, or (b) a small in-app `PutMetricData` call in `queue-metrics.service.ts` — then attach a target-tracking policy (`QueueDepth > 500` for 3 min). Either way the api/worker split (§0) is what makes this possible at all.

---

## 11. Observability (Prometheus + Grafana on ECS)

> **⚑ Deferred past v1** (see the scope box at the top). Nothing here is wired
> into `infra/terraform/`, so skipping it is the default — there is no flag to
> set and nothing to remove. Do §14's CloudWatch alarms + Sentry instead, then
> come back to this chapter. The app keeps exposing `/metrics` either way.

Stage 10 wired real metrics/traces into the app:

- **`/metrics`** on port **9464** (a separate listener, never on the public API) exposes RED per route class, BullMQ queue depth, WS connection count, counter drift, and Node process metrics. _(This is in the code today.)_
- **Prometheus + Grafana + Alertmanager + Tempo — configs now live in `infra/observability/`** and are the same files locally and in production:

  | File | What it is |
  |---|---|
  | `prometheus.yml` | Scrape config — **separate jobs for api and worker** |
  | `alerts.yml` | 14 rules (API / queues / realtime / data / process), each with a `runbook` annotation |
  | `alertmanager.yml` | Routing, grouping, inhibition (an `ApiDown` suppresses its own symptom alerts) |
  | `tempo.yml` | Trace backend, OTLP/HTTP on 4318 |
  | `grafana/provisioning/` | Datasources + dashboard provider |
  | `grafana/dashboards/` | **API RED**, **Queues**, **Realtime**, **DB & Drift** |

  Try it locally before deploying it — `docker compose -f infra/docker/docker-compose.yml --profile observability up -d`, Grafana on `http://localhost:3001`. Everything is provisioned from disk, so what you see locally is what the ECS service renders.

  **Why api and worker are scraped as separate jobs:** they carry different instruments. The API owns the HTTP RED histogram and the WS gauge; the worker owns queue depth and counter drift (`QueueMetricsService` and `SchedulerWorker` only run when `PROCESS_ROLE ∈ {worker, all}`). Merge them into one job and "which role is behind?" becomes unanswerable mid-incident. In ECS, replace the `host.docker.internal` targets with Cloud Map DNS (`hatch-api.hatch.local:9464`, `hatch-worker.hatch.local:9464`) — or better, use `dns_sd_configs` with the Cloud Map A records so scaling out is picked up automatically instead of needing a config edit per task.

  **Deploying the stack itself:** run it as a small `hatch-observability` Fargate service with an **EFS volume** mounted for Prometheus TSDB and Grafana state (a Fargate task's local disk is ephemeral — without EFS you lose all history on every task replacement, which is exactly when you want it). Mount `infra/observability/` in by baking it into a small image (`FROM prom/prometheus` + `COPY`), not by hand-editing a running container. Put the service on the private subnets with an internal-only ALB or SSM port-forward for access; **never expose Grafana publicly** — it reaches your entire metrics surface.

  **Launch minimum:** CloudWatch alarms (§14) + Sentry need zero app config and cover the "is it down" case on day one. The Prometheus stack answers "why", so stand it up in the same week — the dashboards and rules are already written, so it is a deploy, not a project.
- **Traces:** the app ships OTLP spans when `OTEL_EXPORTER_OTLP_ENDPOINT` is set — point it at an **ADOT collector** sidecar (→ AWS X-Ray) or a self-hosted **Tempo**. This lets you trace a request → the event it emits → the worker that consumes it (the §C6 "trace a like to its notification" requirement).
- **Logs:** CloudWatch Logs via `awslogs` (the app's pino output; secrets are redacted in the logger config).

> **Managed alternative.** If you don't want to run Prometheus/Grafana yourself, use **Amazon Managed Service for Prometheus (AMP)** + **Amazon Managed Grafana (AMG)**: point the ADOT sidecar's remote-write at AMP and connect AMG to it. Slightly higher cost, zero self-hosting. Either way the app side (`/metrics`, OTLP) is identical.

---

## 11a. Provisioning with Terraform

`infra/terraform/` codifies everything Appendix B creates by hand. Use one path or the other, not both — Terraform will not adopt resources you already clicked into existence, and you will end up with duplicates.

### Layout

```
infra/terraform/
  modules/
    vpc/              VPC, 2 AZs, public+private subnets, IGW, NAT, 3 security groups
    ecr/              hatch-api + hatch-ai repos, immutable tags, scan-on-push, keep-20 lifecycle
    secrets-manager/  one JSON secret per environment; values managed OUT OF BAND
    neon/             Postgres project/branch/role/database (⚠ see §6 — this is not RDS)
    elasticache/      TWO replication groups with separate parameter groups (queue = noeviction)
    s3/               private bucket + versioning + lifecycle + CloudFront OAC distribution
    ecs/              cluster, IAM roles, ONE log group per environment
                      (/ecs/hatch-production), 4 task defs (api/worker/migrate/ai),
                      ALB (idle_timeout 120 for WebSockets) + HTTPS listener +
                      HTTP→HTTPS redirect, Cloud Map private DNS namespace +
                      hatch-ai registration, 3 services, api-only CPU autoscaling
  environments/
    production/       0.5–4 CU Neon, cache.t4g.small ×2, api 2→6 tasks, ai ×1
    staging/          0.25–1 CU Neon, t4g.micro, api 1→2 tasks, ai ×1 (256/512)
```

> **`hatch-ai` is created by Terraform** (added 2026-07-29). It must be, because
> `cd.yml` unconditionally registers a task-def revision for it and waits on
> `services-stable` for `api + worker + ai` — provisioning without it makes the
> pipeline fail on a service that doesn't exist. The AI container reads
> `SERVICE_TOKEN`; Nest sends `AI_SERVICE_TOKEN`. **Same shared secret, two
> names** — put both keys in the Secrets Manager JSON with the same value or
> every call 401s. There is **no observability module** — see §11.

### Before your first `apply`

Three things Terraform deliberately does **not** create, because they must outlive any `destroy`:

1. **The state bucket.** Both roots use an S3 backend (`bucket = "hatch-terraform-state"`). Create it first, with **versioning on** — state corruption is recoverable only from a prior version:
   ```bash
   aws s3api create-bucket --bucket hatch-terraform-state --region ap-south-1 \
     --create-bucket-configuration LocationConstraint=ap-south-1
   aws s3api put-bucket-versioning --bucket hatch-terraform-state \
     --versioning-configuration Status=Enabled
   ```
2. **ACM certificates.** Passed in as `acm_certificate_arn` (ALB, must be in `ap-south-1`) and `cdn_certificate_arn` (CloudFront, must be in **us-east-1** — CloudFront only reads certs from there; this catches everyone once).
3. **The secret *values*.** `modules/secrets-manager` creates the secret container but carries `lifecycle { ignore_changes = [secret_string] }`, so Terraform never reads or overwrites your credentials — and a `plan` never prints them. Populate it after the first apply:
   ```bash
   aws secretsmanager put-secret-value --secret-id hatch/production/app \
     --secret-string file://prod-secrets.json    # then delete the local file
   ```

### Apply

```bash
cd infra/terraform/environments/staging     # ALWAYS staging first
terraform init
terraform plan  -out=tfplan                 # read it — every line
terraform apply tfplan
```

Order is handled by dependency graph, so a single `apply` is fine. What it does **not** do: build or push an image, run migrations, or put real secret values in place. Those are §12 steps 3–4.

Then production:

```bash
cd ../production
terraform init && terraform plan -out=tfplan && terraform apply tfplan
terraform output alb_dns_name cloudfront_domain    # point DNS at these (§3)
```

### Things worth knowing before you run it

- **`ignore_changes = [task_definition]` on both ECS services.** CD registers new task-def revisions on every deploy; without this, the next `terraform apply` would roll you back to whatever revision the state file remembers. Terraform owns the *shape* of the service, CD owns *which image is running*.
- **The deployment circuit breaker is on with `rollback = true`.** A task that fails health checks auto-reverts to the previous revision instead of draining your capacity.
- **The two Redis clusters have separate parameter groups** — cache is `allkeys-lru`, queue is `noeviction`. This is not cosmetic: BullMQ loses jobs silently under LRU. If you hand-edit anything here, keep them separate.
- **`terraform destroy` on production will delete the database.** Neon projects and S3 buckets go with it. Rehearse destroy on staging only.
- **Run `terraform fmt -check -recursive` and `terraform validate`** before committing; wire both into CI so a malformed module is caught in a PR rather than at 2 a.m.

---

## 12. First deployment — runbook

Do these in order. Steps 1–2 are one-time infrastructure; 3 onward is what every deploy does (and what `cd.yml` automates).

```bash
# 0. Prereqs done: ACM certs issued, ECR repos created, OIDC role created,
#    all secrets in Secrets Manager, DNS zone in Route 53.

# 1. Provision the infrastructure (one-time). Either:
#      terraform apply   in environments/staging then environments/production (§11a)
#    or walk Appendix B top to bottom by hand: VPC → security groups → RDS
#    (+proxy) → ElastiCache ×2 → S3 + CloudFront → Cloud Map → IAM roles →
#    task definitions → ALB → services. Pick ONE path (§11a).

# 2. Point DNS at the resources: api. → ALB (alias), cdn. → CloudFront (alias)

# 3. Build & push the image
aws ecr get-login-password --region ap-south-1 | docker login --username AWS \
  --password-stdin <acct>.dkr.ecr.ap-south-1.amazonaws.com
docker build -f infra/docker/Dockerfile.api -t <acct>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:$(git rev-parse --short HEAD) .
docker push <acct>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:<sha>

# 4. Run migrations as a one-off Fargate task (uses DIRECT_DATABASE_URL).
#    hatch-migrate is the task-definition family created in Appendix B.10 —
#    same image/secrets as hatch-api, no ports, exists only for run-task.
aws ecs run-task --cluster hatch --task-definition hatch-migrate --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[<private-subnets>],securityGroups=[<app-sg>],assignPublicIp=DISABLED}" \
  --overrides '{"containerOverrides":[{"name":"api","command":["npx","prisma","migrate","deploy"]}]}'
# (optional) seed a fresh DB — ⚠ DO NOT run the full seed against production:
# prisma/seed.ts is a DEMO seed. It inserts the recommended-communities catalog
# (wanted) but ALSO fake demo users (Ada/Grace/Linus) with posts, interests and
# connections (not wanted — real users will find them in search). The topic
# catalog needs no seeding (it lives in code, there is no topics table). For
# prod, insert the communities manually or run a trimmed seed that calls only
# seedCommunities(). Mechanically `npx prisma db seed` works in the container:
# package.json has "prisma": {"seed": "ts-node prisma/seed.ts"} and the image
# ships dev deps, so ts-node is present.
# aws ecs run-task ... --overrides '{"containerOverrides":[{"name":"api","command":["npx","prisma","db","seed"]}]}'

# 5. Roll the services to the new image (worker MUST roll with api — same code,
#    same schema expectations; ai rolls when its image changed)
aws ecs update-service --cluster hatch --service hatch-api    --force-new-deployment
aws ecs update-service --cluster hatch --service hatch-worker --force-new-deployment
aws ecs update-service --cluster hatch --service hatch-ai     --force-new-deployment
aws ecs wait services-stable --cluster hatch --services hatch-api hatch-worker hatch-ai

# 6. Verify from outside — "version" is the IMAGE_TAG (git sha) baked in by CD,
#    so this proves the NEW build is serving
curl https://api.hatch.co.in/api/v1/health     # {"status":"ok","version":"<git-sha>",...}
curl https://api.hatch.co.in/api/v1/ready      # DB + cache Redis + queue Redis all up
curl https://api.hatch.co.in/api/docs          # Swagger loads
```

After step 6, the mobile app pointed at `https://api.hatch.co.in/api/v1` is live.

### Step 6b — verify the deploy is actually the new build

`/health` returning `ok` only proves *a* build is serving. The `version` field is `IMAGE_TAG`, so compare it against what you pushed.

⚠ **The expected value depends on who deployed.** A manual deploy following step 3 tags the **short** sha; `cd.yml` uses `${{ github.sha }}`, the **full 40-char** one. This check accepts either, so it works on both paths:

```bash
DEPLOYED=$(curl -s https://api.hatch.co.in/api/v1/health | jq -r .version)
FULL=$(git rev-parse HEAD)
case "$FULL" in
  "$DEPLOYED"*) echo "OK — serving $DEPLOYED" ;;
  *) echo "MISMATCH: serving $DEPLOYED, expected $FULL (or its short form)" ;;
esac
```

(The prefix match is what makes it length-agnostic — a short sha is by definition a prefix of the full one. Comparing against `git rev-parse --short HEAD` alone reports a false MISMATCH after every CD deploy.)

A mismatch after `services-stable` almost always means the circuit breaker rolled you back — check `aws ecs describe-services --cluster hatch --services hatch-api --query 'services[0].events[:5]'` and the CloudWatch log group for the crash loop.

Also confirm the **worker** rolled, not just the API. They share a schema contract, and a worker still on the old image consuming events written by the new one is a subtle, silent failure:

```bash
aws ecs describe-services --cluster hatch --services hatch-api hatch-worker \
  --query 'services[].{name:serviceName,taskDef:taskDefinition,running:runningCount}'
```

### Step 7 — pre-launch validation (do this on staging before the first real launch)

The repo ships the tooling; running it is what turns "should be fine" into evidence.

```bash
# 1. Query plans — proves the hot reads use their indexes at volume, not seq scans.
npm run test:integration -- test/integration/query-plans.test.ts

# 2. Load profiles against STAGING (never production — it writes real rows and
#    needs LOAD_TEST_AUTH_BYPASS, which production refuses to boot with).
#    See test/load/README.md for the fixture + auth setup.
npm run seed:load -- --users 200 --posts 5000
PROFILE=load BASE_URL=https://api-staging.hatch.co.in/api/v1 npm run load -- /scripts/feed.js
PROFILE=load npm run load -- /scripts/messaging.js
PROFILE=load npm run load -- /scripts/ws-storm.js      # ramps to 5k sockets
npm run seed:load -- --purge
```

**Gate on the NFRs, not on "it didn't crash":** feed/profile p95 < 300 ms, message end-to-end p95 < 1 s, error rate < 0.1%, and the 5k WS ramp clean. Archive the k6 summary output with the release.

Two traps that will make the numbers lie:

- **Turn off console tracing.** Outside production, `src/tracing.ts` falls back to OpenTelemetry's `ConsoleSpanExporter`, whose synchronous stdout writes block the event loop and dominate the measurement — locally that was **863 ms vs 56 ms p95, same code**. Set `OTEL_SDK_DISABLED=true` or point `OTEL_EXPORTER_OTLP_ENDPOINT` at a real collector.
- **Watch queue depth while `write.js` runs.** A create that returns in 80 ms while the backlog climbs monotonically is still a failed run — the latency just hasn't surfaced yet. The Queues dashboard (§11) or `queue_jobs{state="waiting"}` is the signal.

---

## 13. CI/CD (`cd.yml`)

The pipeline (`.github/workflows/cd.yml`) automates §12 steps 3–6. It replaces the old `deploy.yml` echo-stub.

**Flow:** OIDC role assumption (no static AWS keys) → docker build **both images** (`hatch-api` + `hatch-ai`) → push to ECR (`:<sha>` + `:latest`) → register new task-def revisions for **api, worker, migrate, ai** pointing at `:<sha>` → run the one-off **migration task** (`prisma migrate deploy`) and wait for exit 0 → `update-service --force-new-deployment` for **api + worker + ai** (circuit breaker auto-rolls-back on failure) → smoke-check `/health` **and verify its `version` field equals the deployed git sha**.

**Gating:** every AWS step is guarded by `if: vars.AWS_DEPLOY_ENABLED == 'true'` and a **`production` environment** with a manual approval. So the workflow is safe to merge now — until you flip that variable, a dispatch simply skips the deploy. Triggers: manual (`workflow_dispatch`) and version tags (`v*`).

**Repo variables / secrets to configure when you're ready (Settings → Secrets and variables → Actions):**

| Name                    | Kind     | Value                                               |
| ----------------------- | -------- | --------------------------------------------------- |
| `AWS_DEPLOY_ENABLED`    | variable | `true` to arm the pipeline                          |
| `AWS_DEPLOY_ROLE_ARN`   | variable | the OIDC deploy role ARN                            |
| `PRIVATE_SUBNET_IDS`    | variable | comma-separated private subnet ids (migration task) |
| `APP_SECURITY_GROUP_ID` | variable | the `app-sg` id                                     |
| `API_BASE_URL`          | variable | `https://api.hatch.co.in`                           |

**Migrations always run before the service roll** — forward-only + expand/contract (§C4) means the still-running old tasks keep working against the new schema during the rolling window. Never add-and-drop a column in one release (§15).

---

## 14. Monitoring & alerts

Three layers, mirroring §C6 of the dev plan:

- **CloudWatch alarms** (create by hand in the console/CLI — Appendix B.14; no IaC for these yet): API 5xx rate > 1% / 5 min; ALB target unhealthy; RDS CPU > 80% or free storage < 20%; RDS failover; ElastiCache queue memory > 80% (the pre-`noeviction`-wall warning); NAT/data anomalies. **These work with zero app-side config — set them up for launch.**
- **Prometheus alert rules — shipped** in `infra/observability/alerts.yml` (14 rules): API 5xx > 1%/5 min, p95 breach > 300 ms/15 min, API/worker target down, queue depth > 1,000 (and > 10,000 critical), failed-job accumulation, dead-letter inserts, WS disconnect storm (> 20%/min drop), WS near the 5k/task ceiling, counter drift > 100, reconcile-not-running, event-loop lag, heap pressure. Each carries a `runbook` annotation so the page contains the fix procedure, not just the symptom. Routed via `alertmanager.yml` — swap its webhook receivers for PagerDuty/Slack in production.
- **Sentry** — set `SENTRY_DSN`; backend exceptions with request context, near-zero infra.

External uptime check: an independent monitor (e.g. UptimeRobot free, or a Route 53 health check) on `https://api.hatch.co.in/api/v1/health` so you hear about a total outage even if CloudWatch is impaired.

**Alert coverage has a shape worth understanding.** Absence-of-signal alerts (`WorkerDown`, `ReconcileNotRunning`) exist because the worst failures here are *silent*: the API keeps accepting writes while nothing consumes the queues, so users see no error at all until Redis fills. A backlog alert alone would not catch a worker that died before producing any metric.

**SLOs and runbooks — ⚠ still to be written.** `docs/slo.md` and `docs/runbooks/` (queue backlog, DLQ drain/replay, Redis memory pressure, RDS failover, bad-deploy rollback, restore drill, zero-downtime migration, partitioning) do not exist yet — and the alert annotations point at those paths, so every page currently links somewhere empty. **`docs/disaster-recovery.md` does exist** and covers restore, rollback, and the incident runbook (P1/P2/P3) in the interim. Write the per-alert runbooks as part of launch prep, not after the first incident.

---

## 15. Backups, DR & zero-downtime

**Backups (mostly managed — this is the DR exit gate):**

- **RDS automated backups + PITR** (7-day window) — recover to any second. Plus a **manual snapshot before each migration**. Optionally copy snapshots to a second region for regional-disaster protection.
- **S3 versioning** protects media/exports from overwrite/delete; optionally enable Cross-Region Replication for the bucket.
- **IaC** — the whole stack is reproducible from `infra/terraform/`, so "the account/region is gone" is recoverable by `terraform apply` elsewhere.

**Restore drill (run once now, then quarterly — a backup you've never restored from isn't a backup):**

```bash
# Restore RDS to a scratch instance at a chosen point in time, verify, then delete.
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier hatch \
  --target-db-instance-identifier hatch-restore-test \
  --restore-time 2026-07-12T03:00:00Z
# → connect, run smoke queries (row counts, a known user), then:
aws rds delete-db-instance --db-instance-identifier hatch-restore-test --skip-final-snapshot
```

**Rollback playbook:** a deploy that goes bad rolls back automatically (circuit breaker). To roll back manually, redeploy the previous image sha:

```bash
aws ecs update-service --cluster hatch --service hatch-api \
  --task-definition hatch-api:<previous-revision> --force-new-deployment
```

Schema rollbacks don't exist (forward-only) — write a forward fix instead.

**Zero-downtime migrations (§C4 expand/contract):** the rolling deploy gives a window where old and new tasks run against the same DB, so every migration must be safe for the old code too:

1. Add a nullable column / new table (old code ignores it).
2. Deploy code that writes both old and new.
3. Backfill via a job.
4. Switch reads to the new column.
5. Drop the old column in a **later** deploy.

Never add-and-drop in one release. Drill this before your first production schema change (`docs/runbooks/zero-downtime-migration.md`).

### ⚠ Index creation locks writes — the one that will bite you

Expand/contract covers *columns*. It does not cover **indexes**, and this repo already contains a migration that creates two on `posts` (`20260727140000_feed_keyset_indexes`, the feed keysets).

A plain `CREATE INDEX` takes a `SHARE` lock: **every write to that table blocks until it finishes.** On an empty launch database that is milliseconds and nobody notices. On a `posts` table with millions of rows it is minutes of a fully stalled write path — every new post, like and comment hangs, and the migration task holds it while `prisma migrate deploy` waits.

The fix is `CREATE INDEX CONCURRENTLY`, which builds without blocking writes. The catch: **it cannot run inside a transaction**, and Prisma wraps each migration file in one. So a concurrent index needs its own migration file containing nothing else, and Prisma has to be told not to wrap it:

```sql
-- migration.sql — this file must contain ONLY this statement
CREATE INDEX CONCURRENTLY IF NOT EXISTS "posts_some_idx" ON "posts" (...);
```

Prisma runs each file in a transaction by default; for a `CONCURRENTLY` migration, apply it out-of-band (`psql` against `DIRECT_DATABASE_URL` during a low-traffic window) and then mark it applied with `prisma migrate resolve --applied <migration_name>` so the history stays consistent.

Two further notes:
- `CREATE INDEX CONCURRENTLY` can **fail and leave an invalid index** behind. Check `SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;` afterwards and `DROP INDEX` any invalid leftovers before retrying.
- The same hazard applies to `ALTER TABLE ... ADD COLUMN` with a **volatile** default, and to any `ALTER COLUMN TYPE` — both rewrite the whole table under an `ACCESS EXCLUSIVE` lock. Adding a nullable column with no default is safe and instant.

**Before launch this is free** — the tables are empty, so apply the existing migrations as-is. Adopt the concurrent pattern for every index migration authored *after* you have real data.

---

## 15a. Operating the dead-letter queue

Stage 10 added a durable dead-letter store, because BullMQ's own failed set lives in the queue Redis — the thing most likely to be lost in the incident you are recovering from — and is invisible to SQL tooling.

**How it works:** `DlqService` attaches a `QueueEvents` listener per queue and, when a job exhausts every retry, writes the full payload plus the error into the `dead_letter_jobs` table in Postgres. It runs only in the **worker** role, so the api tasks do not duplicate-capture.

**Inspect during an incident:**

```bash
# From a task shell, or anywhere with DATABASE_URL:
npx ts-node scripts/replay-dlq.ts --list
```

Or straight SQL, which is usually faster when you are already in psql:

```sql
SELECT queue, job_name, attempts, left(error, 120) AS err, failed_at
FROM dead_letter_jobs
WHERE replayed_at IS NULL
ORDER BY failed_at DESC
LIMIT 50;
```

**Replay after fixing the cause:**

```bash
npx ts-node scripts/replay-dlq.ts --queue notifications --limit 100
npx ts-node scripts/replay-dlq.ts                    # everything, max 100
npx ts-node scripts/replay-dlq.ts --purge-days 30    # housekeeping
```

**Replay is safe to run twice.** Every consumer extends `IdempotentEventHandler`, which dedupes on `event_id` in Redis for 7 days, so replaying an event that already landed is a no-op. This is proven end-to-end in `test/integration/event-chaos.test.ts` — you do not have to reason about which rows already went through while the incident is live.

**Two caveats:**
- The dedupe key lives in **cache Redis**. If that was flushed more than the retry window ago, a replay of an already-processed event will re-apply its side effect. For counter events this is self-correcting (the nightly reconcile fixes drift); for notifications it means a duplicate row. Check the `counter_drift_corrections` gauge the morning after a large replay.
- **Fix the cause first.** Replaying into a still-broken handler just re-dead-letters everything and doubles the table.

---

## 16. Scaling path — what to change, when

The launch topology handles 5–10k concurrent users. When you outgrow it, these are the levers (each is a config/infra change, **not** a code change — the seams are already cut):

| Signal                                   | Lever                                                                                                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API CPU / request latency rising         | Raise `hatch-api` desired count (or its autoscale ceiling); tasks are stateless.                                                                                                                                                                              |
| Queue backlog growing                    | Raise `hatch-worker`'s desired count — **by hand**; queue-depth autoscaling is not wired yet (§10).                                                                                                                                                           |
| DB read latency (feed/profile)           | Add an **RDS read replica**; point read-heavy queries at a second datasource URL. No schema change.                                                                                                                                                           |
| DB write saturation                      | Vertical bump (`db.t4g.medium` → `r6g.large`); then consider partitioning (below).                                                                                                                                                                            |
| `messages` / `notifications` tables huge | **Time-partition** them (monthly range partitions). Deferred from Stage 10 (user decision); trigger at ~50M rows. Runbook: `docs/runbooks/partitioning.md` — an expand/contract migration converting the table to a partitioned parent, backfilling by month. |
| WebSocket count → 50k (the arch NFR)     | The Redis-adapter fabric is already N-node-safe. Scale `hatch-api` horizontally: ~5k WS/task proven by k6 → 10 tasks for 50k. No sticky sessions needed.                                                                                                      |
| Redis memory pressure                    | Bump the ElastiCache node size; the queue cluster's `noeviction` alarm is the early warning.                                                                                                                                                                  |

---

## 17. Security checklist (deployment-specific)

This overlays §C5 of the dev plan with the AWS specifics:

- [ ] RDS, ElastiCache, RDS Proxy, ai-service, `/metrics` are all **private-subnet only**; security groups admit only the app tasks.
- [ ] TLS everywhere: ALB (ACM), CloudFront (ACM us-east-1), RDS (`sslmode=require`), ElastiCache (`rediss://`).
- [ ] All secrets in **Secrets Manager**, injected via task-def `secrets` (never `environment`, never the image). Scheduled rotation on the DB password + Clerk/Groq keys.
- [ ] ECS **task role** grants least-privilege S3 access — supported in code: `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` are optional and the SDK falls back to the task role when they're omitted. No `*` IAM policies.
- [ ] S3 bucket: Block Public Access on; media only via CloudFront OAC; private files only via short-lived presigned GETs; no PII in object keys (UUIDv7 keys).
- [ ] CI uses **OIDC** — no long-lived AWS keys in GitHub.
- [x] `helmet` + CORS allowlist + 1 MB JSON body cap are live in `main.ts` (2026-07-12 gap-fix); `CORS_ORIGINS` refuses `*` in production at boot, and unset means CORS-disabled in production (native app unaffected).
- [ ] Dependency scanning (`npm audit` + Dependabot) green in CI; **Groq key rotated** (the Stage-7 chat-leaked one is burned).
- [ ] Upload virus scanning is a **known gap** (ClamAV sidecar or S3 GuardDuty Malware Protection) — flagged, not yet shipped.
- [ ] The pen-test of auth + permission boundaries is Stage-10 procurement; the scripted authz/injection suites are the in-repo substitute until then.

---

## 18. Cost estimate (monthly, indicative, `ap-south-1`)

Rough launch-scale figures; real costs depend on traffic. All USD/month.

| Service                                               | Config                             | ~Cost            |
| ----------------------------------------------------- | ---------------------------------- | ---------------- |
| ECS Fargate (api ×2 + worker ×1 + ai ×1) — **v1, no obs**  | ~0.5 vCPU / 1 GB each        | $55–95           |
| ALB                                                   | 1 ALB + LCUs                       | $20–30           |
| RDS PostgreSQL                                        | `db.t4g.medium` Multi-AZ + storage | $110–140         |
| RDS Proxy                                             |                                    | $15–25           |
| ElastiCache ×2                                        | `cache.t4g.small` each             | $50–70           |
| NAT Gateway                                           | 1 (+ data)                         | $35–50           |
| S3 + CloudFront                                       | launch-scale media                 | $10–30           |
| Secrets Manager, CloudWatch, Route 53                 |                                    | $10–20           |
| **Total**                                             |                                    | **~$305–460/mo** |

Figures are the **v1 shape** (no `hatch-observability`); adding it back later is
roughly +$15–25/mo for the task plus EFS.

Trim options: single-AZ RDS at launch (halves the DB line but loses failover), one NAT instead of per-AZ, AMP/AMG on-demand instead of self-hosting when you do add metrics, or use Fargate Spot for the worker service. Neon instead of RDS+Proxy can also cut the DB+proxy lines depending on plan.

---

## Appendix A — quick command reference

```bash
# Which tasks are running
aws ecs list-tasks --cluster hatch --service-name hatch-api
aws ecs describe-services --cluster hatch --services hatch-api hatch-worker

# Tail logs — manual path has one group per service; Terraform has one per
# environment (/ecs/hatch-production). See the path table at the top.
aws logs tail /ecs/hatch-api --follow

# One-off shell in a task (needs execute-command enabled on the service)
aws ecs execute-command --cluster hatch --task <task-id> --container api --interactive --command "/bin/sh"

# Manual migrate / seed (one-off Fargate task) — see §12 step 4

# Roll one service
aws ecs update-service --cluster hatch --service hatch-api --force-new-deployment

# Queue depth eyeball (from a task shell, or via the Grafana Queues dashboard)
# redis-cli -h $REDIS_QUEUE_URL ... LLEN bull:notifications:wait
```

---

## Appendix B — manual provisioning checklist (no Terraform)

This replaces `terraform apply` until real modules exist. Work top to bottom; each step's _outputs_ (IDs, endpoints, ARNs) feed later steps — keep a scratch file of them. Console paths are given where the console is genuinely easier; CLI where it's crisper. Everything is in `ap-south-1`.

### B.1 VPC

Console → VPC → **Create VPC → "VPC and more"**: name `hatch`, IPv4 `10.0.0.0/16`, **2 AZs, 2 public + 2 private subnets, 1 NAT gateway (single AZ is fine at launch), S3 gateway endpoint = yes**. This one wizard creates the VPC, subnets, IGW, NAT, route tables, and the S3 endpoint from §4.
**Record:** VPC id, 2 private subnet ids (→ `PRIVATE_SUBNET_IDS` repo variable), 2 public subnet ids.

### B.2 Security groups

Create the SGs in the VPC, then add the rules from §4 (create all first — rules reference each other). **v1 needs four** — `alb-sg`, `app-sg`, `rds-sg`, `redis-sg`. The loop below also creates `observability-sg`, which stays empty and unused until you deploy §11; drop it from the list if you'd rather not have a dangling group:

```bash
for SG in alb-sg app-sg rds-sg redis-sg observability-sg; do
  aws ec2 create-security-group --group-name $SG --description $SG --vpc-id <vpc-id>
done
aws ec2 authorize-security-group-ingress --group-id <alb-sg>  --protocol tcp --port 443  --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id <app-sg>  --protocol tcp --port 3000 --source-group <alb-sg>
aws ec2 authorize-security-group-ingress --group-id <app-sg>  --protocol tcp --port 9464 --source-group <observability-sg>
aws ec2 authorize-security-group-ingress --group-id <app-sg>  --protocol tcp --port 8000 --source-group <app-sg>   # worker → ai sidecar
aws ec2 authorize-security-group-ingress --group-id <rds-sg>  --protocol tcp --port 5432 --source-group <app-sg>
aws ec2 authorize-security-group-ingress --group-id <rds-sg>  --protocol tcp --port 5432 --source-group <rds-sg>   # REQUIRED: RDS Proxy → instance (both live in rds-sg; membership alone grants nothing — see §4 warning)
aws ec2 authorize-security-group-ingress --group-id <redis-sg> --protocol tcp --port 6379 --source-group <app-sg>
```

**Record:** `app-sg` id (→ `APP_SECURITY_GROUP_ID` repo variable).

### B.3 ECR

```bash
aws ecr create-repository --repository-name hatch-api
aws ecr create-repository --repository-name hatch-ai
```

### B.4 Secrets Manager

One secret per sensitive variable (matches the §9 table). Example:

```bash
aws secretsmanager create-secret --name hatch/database-url        --secret-string 'postgresql://…proxy…?sslmode=require'
aws secretsmanager create-secret --name hatch/direct-database-url --secret-string 'postgresql://…instance…?sslmode=require'
aws secretsmanager create-secret --name hatch/redis-cache-url     --secret-string 'rediss://…'
aws secretsmanager create-secret --name hatch/redis-queue-url     --secret-string 'rediss://…'
aws secretsmanager create-secret --name hatch/clerk-secret-key    --secret-string 'sk_live_…'
aws secretsmanager create-secret --name hatch/clerk-webhook-secret --secret-string 'whsec_…'
aws secretsmanager create-secret --name hatch/ai-service-token --secret-string "$(openssl rand -hex 32)"
aws secretsmanager create-secret --name hatch/groq-api-key        --secret-string 'gsk_…'
aws secretsmanager create-secret --name hatch/fcm-sa              --secret-string file://service-account.json
```

(The two DB URL secrets can only be _filled_ after B.5 creates the endpoints — create them with placeholders now or come back.) **Record:** every ARN.

> ⚠ **Placeholders must satisfy the config schema's shape checks** (`src/lib/config/config.schema.ts`), or every task crash-loops at boot with a validation error: `CLERK_WEBHOOK_SECRET` must start with `whsec_` (use `whsec_placeholder` until the real one exists — the webhook endpoint is registered _after_ the API is live), `CLERK_SECRET_KEY` with `sk_`. A bare `changeme` placeholder takes the whole service down in a way that doesn't look secret-related.

### B.5 RDS PostgreSQL 16 + RDS Proxy

1. **DB subnet group:** `aws rds create-db-subnet-group --db-subnet-group-name hatch --subnet-ids <private-1> <private-2> ...`
2. **Instance:** console → RDS → Create database → PostgreSQL 16, `db.t4g.medium`, **Multi-AZ**, gp3 50 GB + autoscaling, VPC `hatch`, subnet group `hatch`, SG `rds-sg`, **master username `hatch`**, **initial database name `hatch`**, automated backups **7 days**, no public access. (Console is easier here — the CLI call has ~20 flags.)
3. **Proxy:** the proxy needs a secret holding the DB credentials in AWS's expected JSON shape (`{"username":"hatch","password":"…"}`) and an IAM role allowed to read it:
   ```bash
   aws secretsmanager create-secret --name hatch/rds-proxy-auth \
     --secret-string '{"username":"hatch","password":"<pw>"}'
   # IAM role: trust rds.amazonaws.com, policy = secretsmanager:GetSecretValue on that ARN
   aws rds create-db-proxy --db-proxy-name hatch-proxy --engine-family POSTGRESQL \
     --auth AuthScheme=SECRETS,SecretArn=<auth-secret-arn>,IAMAuth=DISABLED \
     --role-arn <proxy-role-arn> --vpc-subnet-ids <private-1> <private-2> \
     --vpc-security-group-ids <rds-sg> --require-tls
   aws rds register-db-proxy-targets --db-proxy-name hatch-proxy --db-instance-identifiers hatch
   ```
4. Fill in the two DB URL secrets (B.4): `DATABASE_URL` = proxy endpoint, `DIRECT_DATABASE_URL` = instance endpoint, both `?sslmode=require`.

### B.6 ElastiCache ×2

```bash
aws elasticache create-cache-subnet-group --cache-subnet-group-name hatch --subnet-ids <private-1> <private-2> ...
# queue cluster needs noeviction — custom parameter group:
aws elasticache create-cache-parameter-group --cache-parameter-group-name hatch-noeviction \
  --cache-parameter-group-family redis7 --description "BullMQ noeviction"
aws elasticache modify-cache-parameter-group --cache-parameter-group-name hatch-noeviction \
  --parameter-name-values ParameterName=maxmemory-policy,ParameterValue=noeviction
# two replication groups, TLS on, Multi-AZ failover:
aws elasticache create-replication-group --replication-group-id hatch-cache \
  --replication-group-description cache --engine redis --cache-node-type cache.t4g.small \
  --num-cache-clusters 2 --automatic-failover-enabled --multi-az-enabled \
  --transit-encryption-enabled --cache-subnet-group-name hatch --security-group-ids <redis-sg>
aws elasticache create-replication-group --replication-group-id hatch-queue \
  --replication-group-description queue --engine redis --cache-node-type cache.t4g.small \
  --num-cache-clusters 2 --automatic-failover-enabled --multi-az-enabled \
  --transit-encryption-enabled --cache-subnet-group-name hatch --security-group-ids <redis-sg> \
  --cache-parameter-group-name hatch-noeviction
```

Fill the two Redis URL secrets with the primary endpoints (`rediss://<endpoint>:6379`).

### B.7 S3 + CloudFront

1. Bucket: `aws s3api create-bucket --bucket hatch-uploads-prod --create-bucket-configuration LocationConstraint=ap-south-1`, then enable **Block Public Access** (on by default), **versioning** (`put-bucket-versioning --versioning-configuration Status=Enabled`), and a lifecycle rule expiring the `exports/` prefix after 7 days.
2. CloudFront: console → Create distribution → origin = the bucket with a **new Origin Access Control**; alternate domain `cdn.hatch.co.in`; the **us-east-1** ACM cert; redirect-to-HTTPS; default cache policy `CachingOptimized` (immutable UUIDv7 keys). CloudFront offers to write the bucket policy granting the OAC read access — accept it.

### B.8 Cloud Map (service discovery for the sidecars)

```bash
aws servicediscovery create-private-dns-namespace --name hatch.local --vpc <vpc-id>
# then (after the operation completes) services in that namespace:
aws servicediscovery create-service --name hatch-ai --namespace-id <ns-id> \
  --dns-config "NamespaceId=<ns-id>,DnsRecords=[{Type=A,TTL=10}]" \
  --health-check-custom-config FailureThreshold=1
```

`AI_SERVICE_URL=http://hatch-ai.hatch.local:8000`.

### B.9 IAM roles for ECS

- **Task execution role** (`hatch-task-execution`): trust `ecs-tasks.amazonaws.com`; attach managed `AmazonECSTaskExecutionRolePolicy` **plus** an inline policy allowing `secretsmanager:GetSecretValue` on the `hatch/*` secret ARNs (this role is what injects secrets at task start).
- **Task role** (`hatch-task`): trust `ecs-tasks.amazonaws.com`; inline policy allowing `s3:PutObject/GetObject/DeleteObject/HeadObject` on `arn:aws:s3:::hatch-uploads-prod/*` (+ `s3:ListBucket` on the bucket). This is what lets the app omit static S3 keys.

### B.10 ECS cluster + task definitions

`aws ecs create-cluster --cluster-name hatch`

Register `hatch-api` from this JSON skeleton (`aws ecs register-task-definition --cli-input-json file://hatch-api.json`):

```json
{
  "family": "hatch-api",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::<acct>:role/hatch-task-execution",
  "taskRoleArn": "arn:aws:iam::<acct>:role/hatch-task",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "<acct>.dkr.ecr.ap-south-1.amazonaws.com/hatch-api:<sha>",
      "portMappings": [{ "containerPort": 3000 }],
      "stopTimeout": 30,
      "environment": [
        { "name": "NODE_ENV", "value": "production" },
        { "name": "PORT", "value": "3000" },
        { "name": "PROCESS_ROLE", "value": "api" },
        { "name": "S3_BUCKET", "value": "hatch-uploads-prod" },
        { "name": "S3_REGION", "value": "ap-south-1" },
        { "name": "CLOUDFRONT_DOMAIN", "value": "cdn.hatch.co.in" },
        { "name": "CLERK_PUBLISHABLE_KEY", "value": "pk_live_…" },
        { "name": "PUSH_DRIVER", "value": "fcm" },
        { "name": "AI_SERVICE_URL", "value": "http://hatch-ai.hatch.local:8000" },
        { "name": "METRICS_PORT", "value": "9464" },
        { "name": "IMAGE_TAG", "value": "<sha>" }
      ],
      "secrets": [
        { "name": "DATABASE_URL", "valueFrom": "<arn hatch/database-url>" },
        { "name": "DIRECT_DATABASE_URL", "valueFrom": "<arn hatch/direct-database-url>" },
        { "name": "REDIS_CACHE_URL", "valueFrom": "<arn hatch/redis-cache-url>" },
        { "name": "REDIS_QUEUE_URL", "valueFrom": "<arn hatch/redis-queue-url>" },
        { "name": "CLERK_SECRET_KEY", "valueFrom": "<arn hatch/clerk-secret-key>" },
        { "name": "CLERK_WEBHOOK_SECRET", "valueFrom": "<arn hatch/clerk-webhook-secret>" },
        { "name": "AI_SERVICE_TOKEN", "valueFrom": "<arn hatch/ai-service-token>" },
        { "name": "FCM_SERVICE_ACCOUNT_JSON", "valueFrom": "<arn hatch/fcm-sa>" }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/hatch-api",
          "awslogs-region": "ap-south-1",
          "awslogs-stream-prefix": "api",
          "awslogs-create-group": "true"
        }
      }
    }
  ]
}
```

`IMAGE_TAG` is what `/health` reports as `"version"` (fallback: `"dev"`); the CD workflow (§13) overwrites it with the deployed git sha on every revision it registers, and its smoke check — plus the beginner guide's Phase 12 checkpoint — asserts `version == sha`. Set it manually here so the _first_, hand-registered revision verifies the same way.

Then three variants of the same file:

- **`hatch-worker`**: family `hatch-worker`, `PROCESS_ROLE=worker`, **no `portMappings`**, log group `/ecs/hatch-worker`.
- **`hatch-migrate`**: family `hatch-migrate`, **no `portMappings`**, `PROCESS_ROLE` irrelevant (the container command is overridden to `npx prisma migrate deploy` at run-task time). Never attached to a service.
- **`hatch-ai`**: family `hatch-ai`, image `hatch-ai:<sha>`, container name `ai`, port 8000, env `GROQ_MODEL_FAST`/`GROQ_MODEL_ANALYSIS`/`MAX_FILE_MB`/`MAX_TEXT_CHARS`/`CLONE_DEPTH`/`CLONE_TIMEOUT_S`/`CLONE_MAX_MB`/`PORT`, secrets `GROQ_API_KEY` + `SERVICE_TOKEN` (same ARN as `hatch/ai-service-token`), log group `/ecs/hatch-ai`.

### B.11 ALB

```bash
aws elbv2 create-load-balancer --name hatch-alb --subnets <public-1> <public-2> --security-groups <alb-sg>
aws elbv2 modify-load-balancer-attributes --load-balancer-arn <alb-arn> \
  --attributes Key=idle_timeout.timeout_seconds,Value=120        # long-lived WebSockets (§1)
aws elbv2 create-target-group --name hatch-api-tg --protocol HTTP --port 3000 \
  --vpc-id <vpc-id> --target-type ip \
  --health-check-path /api/v1/health --health-check-interval-seconds 15
aws elbv2 create-listener --load-balancer-arn <alb-arn> --protocol HTTPS --port 443 \
  --certificates CertificateArn=<ap-south-1-cert-arn> \
  --default-actions Type=forward,TargetGroupArn=<tg-arn>
```

### B.12 ECS services

```bash
NETCFG="awsvpcConfiguration={subnets=[<private-1>,<private-2>],securityGroups=[<app-sg>],assignPublicIp=DISABLED}"
aws ecs create-service --cluster hatch --service-name hatch-api --task-definition hatch-api \
  --desired-count 2 --launch-type FARGATE --network-configuration "$NETCFG" \
  --load-balancers targetGroupArn=<tg-arn>,containerName=api,containerPort=3000 \
  --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true},maximumPercent=200,minimumHealthyPercent=100" \
  --health-check-grace-period-seconds 60 --enable-execute-command
aws ecs create-service --cluster hatch --service-name hatch-worker --task-definition hatch-worker \
  --desired-count 1 --launch-type FARGATE --network-configuration "$NETCFG" \
  --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}" --enable-execute-command
aws ecs create-service --cluster hatch --service-name hatch-ai --task-definition hatch-ai \
  --desired-count 1 --launch-type FARGATE --network-configuration "$NETCFG" \
  --service-registries registryArn=<cloud-map-ai-service-arn> \
  --deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}" --enable-execute-command
```

### B.13 Route 53 + API autoscaling

- Alias records per §3 (`api.` → ALB, `cdn.` → CloudFront).
- API autoscaling (worker stays manual — §10):

```bash
aws application-autoscaling register-scalable-target --service-namespace ecs \
  --resource-id service/hatch/hatch-api --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 --max-capacity 10
aws application-autoscaling put-scaling-policy --service-namespace ecs \
  --resource-id service/hatch/hatch-api --scalable-dimension ecs:service:DesiredCount \
  --policy-name hatch-api-cpu --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration \
  '{"TargetValue":60.0,"PredefinedMetricSpecification":{"PredefinedMetricType":"ECSServiceAverageCPUUtilization"}}'
```

### B.14 CloudWatch alarms (launch minimum)

Create an SNS topic (`hatch-alerts`, subscribe your email), then alarms on: ALB `HTTPCode_Target_5XX_Count`, target group `UnHealthyHostCount` > 0, RDS `CPUUtilization` > 80% / `FreeStorageSpace` below ~10 GB, both ElastiCache `DatabaseMemoryUsagePercentage` > 80 (the queue one is the `noeviction` early warning).

⚠ `HTTPCode_Target_5XX_Count` is a **count**, not a rate — you cannot set "> 1%" on it directly. Use an absolute threshold you can live with (e.g. **> 10 in 5 minutes**) for the launch alarm; the true 1%-of-requests rate is expressible as a CloudWatch **metric math** expression (`m5xx / mrequests * 100`) over `RequestCount`, or as the Prometheus `ApiErrorRate` rule in §11 once that stack exists. Console → CloudWatch → Alarms is the fastest path; pick the metric, threshold, and the SNS topic.

**Done.** Resume at §12 step 3 (build & push), or just configure §13's repo variables and let `cd.yml` do steps 3–6.

---

## Appendix C — gap-fix log (2026-07-12)

An audit of this doc against the repo found claims that weren't true yet. The following changes were made so the doc and system agree; anything still outstanding is marked ⚠ in place above.

**Code (`src/`):**

- `main.ts`: added `app.enableShutdownHooks()` (SIGTERM now drains BullMQ workers within ECS `stopTimeout`), `helmet()`, a 1 MB JSON body cap, and `CORS_ORIGINS`-driven CORS (allowlist when set; open in dev; disabled in production when unset).
- `config.schema.ts`: `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` now optional (task-role auth works; still required whenever `S3_ENDPOINT`/MinIO is set); added `CORS_ORIGINS`; production boot guards reject the dev resume token, localhost resume URL, `*` CORS origin, and `fcm` push without the FCM JSON.
- `storage.service.ts`: falls back to the SDK default credential chain (ECS task role) when static keys are absent.
- `health.controller.ts`: `/health` now returns `version` (= `IMAGE_TAG`, the deployed git sha); `/ready` now also pings the **queue** Redis (new `QUEUE_REDIS` provider in `redis.provider.ts`).
- `main.ts` (audit pass 2026-07-18): `trust proxy = 1` — behind the ALB, Express otherwise reports the ALB node's private IP as `req.ip`, so every unauthenticated request (Clerk webhook deliveries, public routes) shared one rate-limit bucket in the IP-fallback path of `rate-limit.interceptor.ts`. One hop (`1`) is correct for ALB → app; do not use `true` (trusting arbitrary depth lets clients spoof `X-Forwarded-For`).

**Pipeline (`.github/workflows/cd.yml`):**

- Now builds + pushes the `hatch-ai` image (previously nothing delivered it to ECR).
- Registers task-def revisions for **worker** and **ai** too, and rolls **api + worker + ai** (previously only api — workers would have run old code against a migrated schema indefinitely).
- Smoke check now verifies `/health`'s `version` equals the deployed sha, not just `status: ok`.

**Build/tooling:**

- `infra/docker/Dockerfile.api`: `CMD` is now `node dist/main.js` (npm no longer sits between ECS and the app's SIGTERM handling).
- Added `.dockerignore` (a local build no longer drags `.git`/`frontend`/host `node_modules` into the image).
- `package.json`: added the `prisma.seed` config so `npx prisma db seed` works in the container; added `helmet` dependency.

**Still open at the time of that pass:** Terraform modules, `infra/observability/` configs, `docs/slo.md` + `docs/runbooks/`, the queue-depth → CloudWatch publisher, upload virus scanning (§17). See Appendix D for what has since landed.

---

## Appendix D — what changed since the gap-fix pass (2026-07-27)

**Now shipped (the ⚠ warnings above were updated in place):**

- **Terraform modules** — seven working modules + staging/production roots (§11a). Provisions Neon rather than RDS; §6 covers the divergence.
- **`infra/observability/`** — `prometheus.yml`, `alerts.yml` (14 rules), `alertmanager.yml`, `tempo.yml`, Grafana provisioning + 4 dashboards (§11). Runnable locally via the `observability` compose profile.
- **Counter-drift metric** — `counter_drift_corrections{counter}`, set by the nightly reconcile, backing the drift alert and the DB & Drift dashboard.
- **Dead-letter store + replay** — `dead_letter_jobs` table, `DlqService`, `scripts/replay-dlq.ts` (§15a).
- **Load-test suite** — `test/load/` (k6, no npm dependency) + `scripts/seed-load-users.ts`, gated in CI as a smoke profile (§12 step 7).
- **Query-plan pins** — `test/integration/query-plans.test.ts` asserts the six hot reads use their indexes at volume.
- **Chaos suite** — `test/integration/event-chaos.test.ts` proves duplicate/out-of-order/retry/poison-job behaviour, including DLQ capture and replay.
- **`docs/disaster-recovery.md`** — restore, rollback, and P1/P2/P3 incident runbook.

**Two fixes that affect deployment directly:**

- **`dist/main.js` did not exist.** `tsconfig.build.json` inherited `rootDir: "./"` from the base config, so the build emitted `dist/src/main.js` while both `npm run start` and the Dockerfile `CMD ["node","dist/main.js"]` pointed at `dist/main.js` — **the production image could not start at all**. Fixed by pinning `rootDir: "./src"` and excluding `prisma`/`scripts` in `tsconfig.build.json`. If you ever edit that file, rebuild and confirm `dist/main.js` exists before pushing an image; a `docker run <image> ls /app/dist/main.js` in CI would have caught it.
- **`tsBuildInfoFile` must stay inside `dist/`.** With `rootDir` overridden, tsc's incremental cache defaulted to the repo root, where nest-cli's `deleteOutDir` cannot clear it — so the second consecutive build concluded everything was current and emitted **nothing** into the directory it had just deleted. Pinned back into `dist/`. Symptom to recognise: a green `npm run build` followed by an empty `dist/`.

**Still open:** `docs/slo.md` + `docs/runbooks/` (§14 — alert annotations currently link to paths that do not exist), queue-depth → CloudWatch publishing for worker autoscaling (§10), CloudWatch alarms as IaC (§14, Appendix B.14 is manual), and upload virus scanning (§17).

---

## Appendix F — consistency audit (2026-08-03)

This document and `deployment_aws_beginner_guide.md` were re-audited against the repo. Two of the findings were **defects in `infra/terraform/modules/ecs`, not just doc drift** — the Terraform path could not have completed a deploy:

- **The api and worker containers health-checked with `curl`, which is not in `node:22-alpine`.** Only busybox `wget` is. Every task would have gone `UNHEALTHY`, ECS would have replaced it, and the deployment circuit breaker would have rolled every deploy back — with `/health` answering fine from the *old* tasks the whole time, so the symptom would have read as "deploys mysteriously never take". Now a `wget` probe. (The `hatch-ai` container already avoided this: its comment explicitly notes curl is absent from `python:3.12-slim`. The Node containers were simply missed.)
- **Both probes used `localhost`, which can resolve to `::1` before IPv4.** Observed live while verifying the fix: `wget http://localhost:8000/health` failed with "connection refused" against a healthy server, while `http://127.0.0.1:8000/health` returned 200. Both probes now use `127.0.0.1`.
- **The ALB had no `idle_timeout`, so it defaulted to 60 s.** §1 and Appendix B.11 both say 120 s, and Appendix E documents "WebSockets connect, then drop after ~60 seconds" as a known failure — the Terraform path shipped exactly that bug. Now pinned to 120.

Doc corrections in the same pass: §4 no longer claims the VPC has no Terraform module (it has had one since 2026-07-27); §12 step 6b's version check no longer assumes a short sha (`cd.yml` deploys the full 40-char `github.sha`, so the old snippet reported MISMATCH on every pipeline deploy); §9's sidecar table gained the five variables it was missing (`CODE_TARBALL_MAX_MB`, `PINECONE_API_KEY`, `PINECONE_EMBED_MODEL`, `EMBED_DIMENSION`, `GOOGLE_API_KEY`); §10 and §16 no longer claim worker queue-depth autoscaling exists; §2 lists both ECR repos; and the path-divergence table at the top now states the four places Terraform and the manual path legitimately differ (database, log groups, security groups, sha length).

---

## Appendix E — deployment troubleshooting

Real failure modes, ordered by how often they bite. Each starts with the symptom you will actually see.

### Task starts, then stops seconds later, repeatedly

Almost always a **config boot guard**. The app validates every env var at startup and refuses to run rather than serve traffic misconfigured.

```bash
# Terraform path: ONE log group per environment. Manual path: /ecs/hatch-api
# (see the path-divergence table at the top of this doc).
aws logs tail /ecs/hatch-production --since 10m --filter-pattern "ZodError"
```

Look for the offending key. Common ones: `CLOUDFRONT_DOMAIN` missing or carrying a scheme/trailing slash; `AI_SERVICE_TOKEN` still the dev default; `CORS_ORIGINS` containing `*`; `S3_ENDPOINT` set (that selects MinIO); `PUSH_DRIVER=fcm` without the service-account JSON. All are listed in §9.

### Task hangs on start — no logs at all, never becomes healthy

`main.ts` uses `bufferLogs: true`, so anything that blocks during `NestFactory.create` produces **zero output**. The usual cause is **queue Redis being unreachable**: BullMQ connects with `maxRetriesPerRequest: null`, which makes ioredis retry forever *without ever erroring*.

Check the security group first — the app SG must reach the ElastiCache SG on 6379. A wrong `REDIS_QUEUE_URL` (or a cluster still creating) looks identical. Note that cache Redis can be fine while queue Redis hangs, which makes it look like an application bug.

*(Locally on Windows the same symptom comes from `wslrelay.exe` claiming `[::1]:6380`; use `127.0.0.1` instead of `localhost`.)*

### Deploys "succeed" but the new build never serves — tasks cycle forever

If ECS keeps starting tasks that go `UNHEALTHY` and get replaced, suspect the **container** health check (distinct from the ALB target-group one) before the app. A probe that names a binary the image doesn't have fails identically to a dead app.

```bash
aws ecs describe-tasks --cluster hatch --tasks <task-id> \
  --query 'tasks[0].containers[0].healthStatus'
```

Two traps, both fixed in `modules/ecs` on 2026-08-03 (Appendix F) — check yours if you hand-wrote a task definition:

- **`curl` is not in `node:22-alpine`** (nor in `python:3.12-slim`). Use busybox `wget -q -O -` for the Node containers and `python -c "import urllib.request…"` for the sidecar.
- **Use `127.0.0.1`, not `localhost`.** `localhost` can resolve to `::1` first and fail with "connection refused" against a perfectly healthy IPv4 listener.

### `/health` is ok but `version` is the old sha

The deployment circuit breaker rolled you back. The new tasks failed their health checks and ECS reverted to the last good revision — the deploy "succeeded" from the CLI's perspective.

```bash
aws ecs describe-services --cluster hatch --services hatch-api \
  --query 'services[0].events[:10]'
aws logs tail /ecs/hatch-production --since 15m   # or /ecs/hatch-api on the manual path
```

### Everything healthy, but notifications/counters never update

The **worker did not roll**, or is running with the wrong `PROCESS_ROLE`. The API produces events regardless, so the request path looks perfect while nothing consumes the queues.

```bash
aws ecs describe-services --cluster hatch --services hatch-worker \
  --query 'services[0].{taskDef:taskDefinition,running:runningCount}'
```

Then check `queue_jobs{state="waiting"}` — climbing with `active` at zero confirms it. This is exactly what the `WorkerDown` alert (§14) exists to catch.

### Queue Redis memory climbing toward the ceiling

Queue Redis is `noeviction` **by design** — at the ceiling, writes fail loudly rather than silently dropping jobs. Confirm the parameter group is right (an LRU policy here means silent job loss, which is far worse), then find whether the cause is a backlog (scale the worker out) or retention (Stage 10 set `removeOnComplete`/`removeOnFail` defaults — verify they are actually applied on the queue).

### Images return 403 through the CDN

The uploads bucket is private with CloudFront OAC. Either `CLOUDFRONT_DOMAIN` is unset — in which case the app falls back to direct S3 URLs, which 403 for every asset (the boot guard should have caught this) — or the bucket policy is not scoped to the distribution's `AWS:SourceArn`. Verify with §8's policy.

### WebSockets connect, then drop after ~60 seconds

The ALB idle timeout is shorter than the client heartbeat. Raise the ALB idle timeout above the Socket.IO ping interval (the app pings every 25 s; 120 s of idle timeout is comfortable). Also confirm the client uses `transports: ['websocket']` — polling fallback behind an ALB without stickiness will flap.

### Migration task exits 0, app still reports a schema mismatch

The migration ran against a **different database** than the app uses. `DIRECT_DATABASE_URL` (migrations) and `DATABASE_URL` (runtime) point at the same database through different hosts — if you swapped Neon/RDS or edited one and not the other, they can legitimately diverge. Confirm both resolve to the same instance and database name.

### Writes hang for minutes during a deploy

An index migration on a populated table. See the `CREATE INDEX CONCURRENTLY` note in §15 — a plain `CREATE INDEX` blocks every write to that table until it completes.

### First request after a deploy is very slow, then fine

Normal cold start: Prisma opens its pool, Clerk fetches JWKS (unless `CLERK_JWT_KEY` is set for networkless verification), and the ALB is still warming targets. If it persists beyond the first few requests, look at the RED dashboard per route rather than assuming cold start.
