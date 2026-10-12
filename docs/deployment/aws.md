# AWS deployment — runbook and readiness

Status as of 12 Oct 2026: **infrastructure is written, validated and security-scanned; it has never been applied.** The sections below are ordered as a first-deployment checklist. Everything below marked *(unproven)* needs a first real `terraform plan/apply` and deploy in a staging account. Design context: [HLD](../architecture/HLD.md) §10, local equivalent: [dev stack](../DEVELOPMENT.md#full-local-stack).

## Topology

```
Browser ──HTTPS──▶ CloudFront ─┬─ /            ─▶ S3 (private, OAC)   [modules/web]
                               ├─ /api/*       ─▶ ALB ─▶ ECS api ×N   [modules/ecs]
                               └─ /socket.io/* ─▶ ALB ─▶ ECS api ×N
Mobile ─────────HTTPS/WSS────▶ ALB (api.<domain>)
ECS worker ×N ─▶ ECS ai (Cloud Map DNS) ─▶ Groq / Pinecone
api, worker ─▶ Neon (pooled URL)   ─▶ ElastiCache cache / queue (TLS)
Media: client ─▶ S3 presigned PUT;  reads via CloudFront OAC            [modules/s3]
Alarms: CloudWatch ─▶ SNS                                              [modules/alarms]
```

| Module | What it creates |
|---|---|
| `vpc` | VPC, public/private subnets, NAT, security groups |
| `ecr` | `hatch-api`, `hatch-ai` repositories (lifecycle) |
| `secrets-manager` | one JSON secret injected into tasks |
| `neon` | Neon project + application role/database on the default branch (pooled + direct URLs) |
| `elasticache` | cache (LRU) and queue (noeviction) replication groups, TLS, failover when ≥ 2 nodes |
| `s3` | uploads bucket + CloudFront (OAC) |
| `web` | **new** — SPA bucket + CloudFront with `/api/*` and `/socket.io/*` routed to the ALB; SPA fallback via a CloudFront Function scoped to the S3 behaviour |
| `ecs` | cluster, ALB (TLS 1.3 policy, drops invalid headers), api / worker / ai / migrate task definitions, autoscaling |
| `alarms` | **new** — SNS topic + CloudWatch alarms |

## What changed in the readiness pass (12 Oct)
| Item | Before | Now |
|---|---|---|
| CI/CD location | `backend/.github/…` — never read by GitHub | all workflows in root `.github/` (`ci.yml`, `cd.yml`, `design-system.yml`, `CODEOWNERS`) |
| Web hosting | none | `modules/web` + `deploy-web` job (S3 sync, cache headers, CloudFront invalidation) |
| Terraform correctness | never validated; Neon module wrong for provider 0.6 (duplicate default branch/endpoint) | `fmt` + `validate` pass for both environments in CI; Neon module rewritten against the provider schema |
| Static scan | none | tfsec in CI (HIGH+ fails; exclusions documented in `infra/terraform/.tfsec/config.yml`) |
| Provider lock | none committed | `.terraform.lock.hcl` for linux/windows/darwin |
| Container hardening | root fs writable, no capability drop | `readonlyRootFilesystem`, `/tmp` volume, `capabilities.drop=ALL`, init process, `stopTimeout=30` |
| Migrate task | `npx prisma …` (needs a writable cache dir as non-root) | `node_modules/.bin/prisma migrate deploy` |
| Secret key list | named the removed Clerk keys, missing `JWT_SECRET` / `SMTP_URL` / `MAIL_FROM` / push keys → tasks would not start | matches `config.schema.ts` |
| Worker scaling | fixed count (default **1**) | min 2; scales on **backlog per task** (EMF metric) and CPU; max 6 |
| Alarms | none | ALB 5xx / latency / unhealthy hosts, ECS CPU/memory/no-tasks, queue backlog and failures, Redis memory/CPU |
| Queue metrics | 13 of 15 queues | all 15 (adds `verification`, `match-index`) |
| Queue-loss recovery | none | outbox replay tool + failover notifications (below) |
| Autoscaling vs apply | `apply` would reset `desired_count` | `desired_count` ignored (autoscaler owns it) |

## First deployment — in order

1. **Account prerequisites** (not in Terraform): S3 state bucket `hatch-terraform-state` (+ DynamoDB lock table is recommended), Route 53 hosted zone, ACM certificates — *ap-south-1* for the ALB (`acm_certificate_arn`), *us-east-1* for CloudFront (`web_certificate_arn`, `cdn_certificate_arn`), Neon API key.
2. **GitHub → AWS OIDC role** with permission for ECR push, `ecs:*` on the cluster, `s3:*` on the web bucket and `cloudfront:CreateInvalidation`; set repository variables `AWS_DEPLOY_ENABLED=true`, `AWS_DEPLOY_ROLE_ARN`, `PRIVATE_SUBNET_IDS`, `APP_SECURITY_GROUP_ID`, `API_BASE_URL`; create the `production` environment with required reviewers.
3. **Staging first.** In `infra/terraform/environments/staging`: `terraform init`, `terraform plan -var-file=…`, **read the plan**, `apply`. Needs variables: `neon_api_key`, `acm_certificate_arn`, `api_image_digest`/`ai_image_digest` (bootstrap with a pushed image), `api_origin_domain`.
4. **Secrets Manager JSON** — keys are listed in `modules/ecs/variables.tf: secret_keys` (the list was stale: it still named the removed Clerk keys and omitted `JWT_SECRET`, `SMTP_URL`, `MAIL_FROM`, so tasks would not have started). Every key must exist (ECS fails the task at start otherwise); optional ones hold an empty string. Required values: `DATABASE_URL` (= `module.neon.pooled_url`), `DIRECT_DATABASE_URL`, `REDIS_CACHE_URL`/`REDIS_QUEUE_URL` (`rediss://…`), `S3_BUCKET`, `S3_REGION`, `CLOUDFRONT_DOMAIN` (bare host), `JWT_SECRET` (≥ 32 random chars), `AI_SERVICE_URL` (module output), `AI_SERVICE_TOKEN` **and** `SERVICE_TOKEN` (same value), `SMTP_URL` (not localhost), `MAIL_FROM`, `PUSH_DRIVER` (`fcm` + `FCM_SERVICE_ACCOUNT_JSON` for real push; `log` silently drops pushes), plus `GROQ_API_KEY`, `PINECONE_API_KEY`, `GOOGLE_API_KEY` for the AI sidecar. Optional/empty: `CORS_ORIGINS`, `GOOGLE_CLIENT_ID`. The production config guard refuses dev defaults, localhost URLs and a custom S3 endpoint — a misconfigured secret fails at boot, not at runtime.
5. **DNS**: `api.<domain>` → ALB; `app.<domain>` → CloudFront (`web_domain_name` output).
6. **Deploy**: run the CD workflow (`workflow_dispatch`). Order is fixed: build/push → register task definitions (sha-tagged) → run migration task → roll api+worker+ai (circuit breaker) → smoke-check `/health` version == sha. Web is a separate job.
7. **Verify**: `STACK_URL=https://app.<domain> node scripts/stack/stack.mjs smoke` (the CLI works against any base URL; the presign/PUT step requires the storage host to be reachable from where it runs).
8. **Drills before launch** (§ below).

Rollback: API/worker — redeploy the previous sha (task definition revisions are kept; the circuit breaker already rolls back failed health checks). Web — S3 versioning is on; restore the previous `index.html` version and invalidate. Database — forward-only migrations with expand/contract; restore from Neon branch/PITR for data incidents.

## Queue durability — decision taken: option A (ElastiCache now, MemoryDB if it proves necessary)
ElastiCache has no AOF, so a failover or node loss can drop BullMQ jobs that were already handed to Redis. The SQL outbox keeps the record of every event, which makes the loss **recoverable**:

| Piece | What it does |
|---|---|
| Failover signal | ElastiCache events (failover, node replacement) publish to the alarm SNS topic (`notification_topic_arn`) — you are told *when* a loss window opened |
| Recovery tool | `backend/scripts/replay-outbox.ts --since <failover time − 5 min> [--apply]` re-delivers outbox rows delivered in that window. Dry run by default; paced by the relay (~25 rows/s/process); `src/lib/queue/outbox-replay.ts` |
| Why it is safe | relay and dispatcher use deterministic job ids (`event_id`, `event_id-queue`) so still-present jobs are no-ops; consumers are replay-safe (SQL receipts, guarded writes, 7-day completion markers). **Verified end to end:** workers stopped → 3 posts → `FLUSHALL` on the queue → activity rows 0 (lost) → replay → 3 → second replay → still 3 |
| Residual risk | work that was never recorded in the outbox (none by design); a replay window that is too narrow; push/export duplicates only if their 7-day markers were also lost (cache Redis flush) |

**Runbook after a queue failover notification:**
1. Note the event time `T` from the SNS message.
2. `npx ts-node scripts/replay-outbox.ts --since <T − 5 min>` (dry run; check the counts by event type).
3. Re-run with `--apply`; watch the *Queues* dashboard / `Hatch/Queues` backlog drain.

**Move production to MemoryDB when** failovers happen more than rarely, or a consumer is added whose effect cannot be re-derived or de-duplicated. **Prerequisite that is code, not just Terraform:** MemoryDB is always cluster-mode, so BullMQ needs an ioredis `Cluster` connection and a hash-tagged prefix (e.g. `{hatch}`) so each queue's keys share a slot; `QUEUE_REDIS` health pings and `QueueMetricsService` need the same. Test that against a local 1-shard cluster before changing Terraform.

## Not done / unproven
| Gap | Notes |
|---|---|
| `terraform plan/apply` never executed | needs your AWS and Neon credentials; first plan will surface account-specific issues |
| TLS from CloudFront to ALB | requires `api_origin_domain` with a matching ACM certificate; raw ALB DNS name fails |
| WAF | module accepts `web_acl_arn`; the ACL (rate rules, managed rule sets) is not defined |
| Route 53 records, ACM certificates | not in Terraform |
| VPC flow logs, S3/CloudFront access logs | tfsec MEDIUM; add before an audit |
| ALB accepts direct traffic | `origin_verify_secret` header exists in `web`; the matching ALB listener rule is not written |
| Media malware scanning | worker is a stub (see LLD §10) |
| `rediss://` with BullMQ/ioredis | TLS is standard in ioredis; **never exercised against ElastiCache** |
| Load / soak on Fargate sizes | laptop numbers are not capacity (p95 332 ms vs 300 ms target) |
| Backup/restore drill on Neon | local dump drill exists; Neon PITR not rehearsed |
| Cost estimate | not produced (no usage data) |
