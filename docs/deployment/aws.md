# AWS deployment — runbook and readiness

## Status (25 Oct 2026): torn down

**Nothing is deployed.** Production and staging were live from 15 Oct (staging) and 18 Oct (production) and were destroyed on 25 Oct 2026 because the app is not ready for users and the two environments cost about $20 a day. All data was discarded on purpose (QA test data only). The Terraform code in `infra/terraform` is intact, so everything below is still the way to bring it back.

What is left in the AWS account (account 756148745844, ap-south-1), all from the bootstrap:

| Item | Cost | Note |
|---|---|---|
| KMS key `alias/hatch-audit` | about $1 a month | CloudTrail encryption. Root-only to delete |
| CloudTrail trail `hatch-audit` and bucket `hatch-audit-756148745844` | pennies | One trail's management events are free. The bucket policy denies deletes to everyone except root |
| GuardDuty | under $1 a month | 30-day free trial ends about 12 Nov 2026 |
| S3 `hatch-tfstate-756148745844`, DynamoDB `hatch-terraform-locks` | pennies | Terraform state and lock for the environments (the state files are now empty) |
| SNS `hatch-security-alerts`, budget `hatch-monthly`, IAM user `vinden-admin` and group | $0 | |
| Old role `hatch-github-deploy` and the GitHub OIDC provider | $0 | Removed from the code (PR #42) but never applied; still in AWS |

Expected total: about $1 to $2 a month. The promotional credits stay available while the account is open (check their expiry date in Billing, Credits). Releasing the rest needs the root user: see the end of "Tearing an environment down".

**Bringing it back (checklist)**
1. Sign in as `vinden-admin` (the bootstrap resources and the KMS key still exist, so the first apply does not need root). If the account was emptied further, run the bootstrap as root first.
2. `node scripts/aws/tf.mjs init|plan|apply staging`, then production, as in "First deployment" below. Pass `TF_VAR_api_image_digest` and `TF_VAR_ai_image_digest` once images are pushed (apply `-target=module.ecr` first).
3. On a brand-new environment apply once with `-var origin_verify_enforced=false` until the CloudFront header exists, then leave it on. Both environments now default it to `true`.
4. Refill the app secret (`secret-set.mjs`; `.local/prod-ops/fill-production-secret.sh` is a model): `JWT_SECRET`, the database and Redis URLs from the outputs, SES SMTP URL, provider keys, `CORS_ORIGINS`. The old secret values are gone.
5. Push images, run the migration task, deploy web, publish the DNS records from `terraform output dns_records` at GoDaddy, then approve the CodeConnections link to GitHub.
6. SES production access is an account setting and survived. The `vindenapp.com` identity was destroyed with staging, so publish the new DKIM records again.
7. Pull-request CI is no longer on AWS (it lived in `hatch-staging-pr-ci`): it is GitHub Actions now (`.github/workflows`, with `scripts/ci/local.sh` as the local equivalent).

**Things to remember for the next deploy**
- `api.<domain>` is CloudFront's origin only. No client may call it. The web app uses relative `/api/v1`; the Android app must use `https://app.<domain>/api/v1`.
- `VITE_GOOGLE_CLIENT_ID` in the deploy-web CodeBuild project comes from the Terraform variable `google_web_client_id` (default empty). If it is empty, Google sign-in on the web build does not work. It was never configured.
- ECS Container Insights is the biggest CloudWatch cost (about $55 a month) but the `no_running_tasks` alarms and the worker backlog autoscaling read `RunningTaskCount` from it. Do not switch it off before moving them to other metrics.
- Measured sizes (24 Oct, no users): ECS 1 to 3% CPU, RDS 4 to 5% CPU, Redis under 1%. The leaner defaults in the code (Redis `t4g.micro`, staging api and worker 0.25 vCPU) reflect that; resize in steps once real traffic exists.
- **iOS is unverified.** The WebSocket `Origin` behaviour has only been confirmed for React Native on Android (it sends `https://<API host>`).

The sections below are the repeatable runbook, still ordered as a first-deployment checklist. Design context: [HLD](../architecture/HLD.md) §10. Local equivalent: [dev stack](../DEVELOPMENT.md#full-local-stack).

## Topology

```
Browser, Mobile ─HTTPS/WSS─▶ CloudFront app.<domain> + WAF [modules/web, modules/waf]
                               ├─ /            ─▶ S3 (private, OAC)
                               ├─ /api/*       ─HTTPS + X-Origin-Verify─▶ ALB api.<domain> ─▶ ECS api ×N   [modules/ecs]
                               └─ /socket.io/* ─HTTPS + X-Origin-Verify─▶ ALB ─▶ ECS api ×N
                                  (ALB: anything without the header ─▶ 403)
ECS worker ×N ─▶ ECS ai (Cloud Map DNS) ─▶ Groq / Pinecone  (or Bedrock via the task role: LLM_PROVIDER / EMBED_PROVIDER)
api, worker ─▶ RDS PostgreSQL 16 (TLS) ─▶ ElastiCache cache / queue (TLS)
Media: client ─▶ S3 presigned PUT;  reads via CloudFront media.<domain> (OAC)   [modules/s3]
Email: SES <domain> (DKIM) + MAIL FROM mail.<domain>                   [modules/ses]
Certificates: ACM, DNS-validated at GoDaddy                            [modules/certs]
Alarms: CloudWatch ─▶ SNS                                              [modules/alarms]
```

| Module | What it creates |
|---|---|
| `vpc` | VPC, public/private subnets, NAT, security groups |
| `ecr` | `hatch-api`, `hatch-ai` repositories (lifecycle) |
| `secrets-manager` | one JSON secret injected into tasks |
| `rds` | PostgreSQL 16 (pgvector, pg_trgm, citext), encrypted gp3, TLS-only, private subnets, PITR; Multi-AZ + deletion protection in production |
| `ses` | Optional: SES domain identity, DKIM and an SMTP-only IAM user; emits `SMTP_URL` |
| `elasticache` | cache (LRU) and queue (noeviction) replication groups, TLS, failover when ≥ 2 nodes |
| `s3` | uploads bucket + CloudFront (OAC) |
| `web` | **new** — SPA bucket + CloudFront with `/api/*` and `/socket.io/*` routed to the ALB; SPA fallback via a CloudFront Function scoped to the S3 behaviour |
| `ecs` | cluster, ALB (TLS 1.3 policy, drops invalid headers), api / worker / ai / migrate task definitions, autoscaling |
| `alarms` | **new** — SNS topic + CloudWatch alarms |

## First deployment — in order

You run steps 1-3 from your own machine with your own credentials; nothing here is stored in the repository. The wrapper `scripts/aws/tf.mjs` runs Terraform in Docker (no local install); see **Authentication** below for how credentials reach it.

### Authentication

**Prerequisites:** Docker, and an AWS CLI v2 with `aws login` support on your machine (tested with 2.37.12, the version pinned in the runner image). Sign in with `aws login --profile vinden-admin`, choosing **IAM user** `vinden-admin` with its MFA, never the root user, for staging work.

**Why a profile, not exported keys.** `aws login` hands out credentials that live **15 minutes**; the AWS CLI renews them silently from the login session. A copy exported into `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_SESSION_TOKEN` does not renew, and Terraform 1.9 cannot read an `aws login` profile itself. A staging apply takes 15–25 minutes (RDS, ElastiCache, CloudFront), so exported keys would expire part-way through: resources half-created, and possibly a failed final state write.

**How the wrapper does it.** With `AWS_PROFILE` set, the wrapper runs Terraform in a local runner image built from two digest-pinned images (Terraform 1.9.8 and AWS CLI 2.37.12), and writes a git-ignored config overlay to `.local/tf-aws/config`: your own profiles plus

```ini
[profile hatch-tf]
credential_process = aws configure export-credentials --profile <AWS_PROFILE> --format process
```

Terraform uses `hatch-tf`; whenever its credentials near expiry the AWS SDK runs the process again and the AWS CLI renews the login session (your `~/.aws` is mounted read-write for its login cache). `hatch-tf` calls your profile, never itself. In this mode exported `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_SESSION_TOKEN` are **ignored**, so stale keys in the terminal cannot override the profile.

**Provider cache.** The wrapper keeps one shared Terraform provider cache at `~/.cache/hatch-terraform/plugin-cache`, mounted as `TF_PLUGIN_CACHE_DIR`. Each provider version is downloaded once for every environment directory and worktree; `hashicorp/aws` alone is about 675 MB. Each `.terraform/providers/…` entry is a link into that cache.
- The lock files still decide versions and checksums: a cached package that doesn't match is rejected.
- State, plans and the rest of `.terraform/` stay per directory.
- `init` holds a lock in the cache, so concurrent inits wait.
  - The lock is released on success, failure, early exit and Ctrl+C.
  - A lock older than 30 minutes is treated as stale and taken over.
  - A run only ever removes its own lock.
- `HATCH_TF_CACHE_IT=1 node --test scripts/aws/tf.cache.integration.test.mjs` runs an opt-in check with real Terraform and no AWS access. It covers cache reuse, links, lock-file checksum enforcement and isolation.
- `HATCH_TF_PLUGIN_CACHE=<dir>` moves the cache, and `HATCH_TF_PLUGIN_CACHE=off` disables it. After moving or disabling it, run `init` again, because existing links point into the old cache.
- Directories initialised before this change keep their own provider copies until their next `init`.

**Before every staging command** (`init`, `plan`, `apply`, `output`) the wrapper checks the caller through the same credential path: account `756148745844`, `arn:aws:iam::756148745844:user/vinden-admin`, region `ap-south-1`. Anything else stops the run before Terraform starts. Production has no expected identity yet (it needs its own account); set `HATCH_TF_EXPECTED_ARN` when it does.

```powershell
$env:AWS_PROFILE = "vinden-admin"
node scripts/aws/tf.mjs whoami              # account, ARN, UserId; never credentials
node scripts/aws/tf.mjs output staging      # read-only: reads the staging state
node --test scripts/aws/tf.test.mjs         # wrapper tests (no AWS access)
node scripts/aws/tf.mjs refresh-check       # read-only, ~21 min (see below)
```

`refresh-check` runs one `terraform plan` of a throwaway configuration (local backend, no resources) in which the same AWS provider reads the caller identity, waits 21 minutes (`--minutes N`), and reads it again. It logs only the times at which credentials were fetched, which shows the renewal happening inside one Terraform process. Run it after changing the runner image or the CLI version.

**When the login session ends** (it has a maximum length, and signing out ends it), the identity check fails with "AWS authentication failed … sign in again with `aws login --profile …`" and nothing runs. Sign in again and repeat the command. If it ends in the middle of an apply, Terraform reports the failed operations: sign in again, run `plan` to see what is left, and review it before applying.

**Static mode** (no `AWS_PROFILE`, exported keys only) still works for short commands, with a warning; do not use it for applies.

**Saved plans.** Apply only a plan you reviewed, from the same state and configuration. Never apply an old or stale plan file: if anything changed since it was made, Terraform refuses it ("Saved plan is stale"); if it was made from different inputs (an earlier image digest, say), it still applies those. Re-plan instead.

**Naming:** ECR repositories, the ECS cluster and task-definition families are account-wide names. Staging uses `hatch`, `hatch-api`, …; production, in the same account, uses `hatch-prod`, `hatch-prod-api`, … (`name_prefix` in `modules/ecr` and `modules/ecs`). Use `staging` first.

1. **Credentials.** `aws login --profile <profile>`, then `export AWS_PROFILE=<profile>` (PowerShell: `$env:AWS_PROFILE`); see **Authentication** above. Confirm the account: `node scripts/aws/tf.mjs whoami`. There is no third-party database or API key to create for the data layer: Postgres is RDS in the same account. Set `TF_VAR_ses_domain` if you want Terraform to create the SES sending identity.
2. **Bootstrap once per account** (state bucket `hatch-tfstate-<account-id>`, lock table, monthly budget alerts, account security baseline):
   ```sh
   node scripts/aws/tf.mjs bootstrap plan  --var budget_email=you@example.com
   node scripts/aws/tf.mjs bootstrap apply --var budget_email=you@example.com   # reads the plan first
   ```
   CI/CD roles are created per environment by `modules/cicd` (the old GitHub OIDC provider and `hatch-github-deploy` role were removed on 17 Oct 2026). Keep `infra/terraform/bootstrap/terraform.tfstate` (git-ignored, no secrets).
3. **Staging environment.**
   ```sh
   node scripts/aws/tf.mjs init staging
   node scripts/aws/tf.mjs plan staging -var alarm_email=you@example.com -out=tfplan
   node scripts/aws/tf.mjs apply staging tfplan                      # after reading the plan
   ```
   Without a domain, leave `acm_certificate_arn` / `api_origin_domain` empty: the ALB serves HTTP, CloudFront terminates HTTPS for users and reaches the ALB over HTTP inside AWS (`https_enabled` output = false). That is acceptable for staging only; production refuses an empty certificate. Image digests (`api_image_digest`, `ai_image_digest`) need a pushed image first: apply once with the ECR module (`-target=module.ecr`), push, then apply the rest.
4. **Secrets Manager JSON** — keys are listed in `modules/ecs/variables.tf: secret_keys` (the list was stale: it still named the removed Clerk keys and omitted `JWT_SECRET`, `SMTP_URL`, `MAIL_FROM`, so tasks would not have started). Every key must exist (ECS fails the task at start otherwise); optional ones hold an empty string. Required values: `DATABASE_URL` (= `module.rds.pooled_url`), `DIRECT_DATABASE_URL`, `REDIS_CACHE_URL`/`REDIS_QUEUE_URL` (`rediss://…`), `S3_BUCKET`, `S3_REGION`, `CLOUDFRONT_DOMAIN` (bare host), `JWT_SECRET` (≥ 32 random chars), `AI_SERVICE_URL` (module output), `AI_SERVICE_TOKEN` **and** `SERVICE_TOKEN` (same value), `SMTP_URL` (not localhost), `MAIL_FROM`, `PUSH_DRIVER` (`fcm` + `FCM_SERVICE_ACCOUNT_JSON` for real push; `log` silently drops pushes), plus `GROQ_API_KEY`, `PINECONE_API_KEY`, `GOOGLE_API_KEY` for the AI sidecar. `CORS_ORIGINS` (comma-separated exact origins, never `*`): **required in production**, where it must include the API's public origin (the mobile app's React Native WebSocket sends it as `Origin`, and realtime is websocket-only) plus any web origins; staging uses its CloudFront origin, which covers both. An empty or invalid list keeps CORS and browser/mobile socket handshakes closed (production refuses to boot). Optional/empty: `GOOGLE_CLIENT_ID`. The production config guard refuses dev defaults, localhost URLs and a custom S3 endpoint — a misconfigured secret fails at boot, not at runtime.
5. **DNS**: `api.<domain>` → ALB; `app.<domain>` → CloudFront (`web_domain_name` output).
6. **Deploy**: the `hatch-<env>-release` pipeline (see [CI/CD on AWS](#cicd-on-aws)). Staging releases every push to `main`, production every `v*` tag, both after a manual approval.
7. **Verify**: `STACK_URL=https://app.<domain> node scripts/stack/stack.mjs smoke` (the CLI works against any base URL; the presign/PUT step requires the storage host to be reachable from where it runs).
8. **Drills before launch** (§ below).

Rollback: API/worker — redeploy the previous sha (task definition revisions are kept; the circuit breaker already rolls back failed health checks). Web — S3 versioning is on; restore the previous `index.html` version and invalidate. Database — forward-only migrations with expand/contract; restore from an RDS snapshot or point-in-time (new instance, then repoint `DATABASE_URL`) for data incidents.

## CI/CD on AWS
*Removed with the environments on 25 Oct 2026. Pull-request CI is GitHub Actions now (`.github/workflows`); `scripts/ci/local.sh` runs the same checks locally. The section stays as the design for the AWS pipeline when it comes back.*

CodeBuild and CodePipeline replace GitHub Actions (`infra/terraform/modules/cicd`, wired into both environments).

| Piece | What it does |
|---|---|
| `hatch-<env>-github` connection | CodeConnections link to `vindenapp-afk/Vinden-app`; created **PENDING** |
| `hatch-staging-pr-ci` project | Runs the [`infra/codebuild/ci.yml`](../../infra/codebuild/ci.yml) batch on every pull request and on pushes to `main`/`development`; reports one combined status to GitHub. Staging account only |
| `hatch-<env>-release` pipeline | Source → CI (same batch, `hatch-<env>-ci`) → Approve → Deploy API ([`deploy-api.sh`](../../scripts/aws/deploy-api.sh): build/push `:<sha>` images, register task definitions, run the migration task, roll api+worker+ai, smoke-check `/health` version == sha) → Deploy web ([`deploy-web.sh`](../../scripts/aws/deploy-web.sh): build, S3 sync, invalidate the shell). Staging: pushes to `main`. Production: `v*` tags. Queued, one release at a time |
| Roles | `-codebuild-ci` (PR code: own logs, reports and artifacts only), `-codebuild-deploy` (ECR push, ECS, web bucket, this distribution), `-codepipeline` |

**First setup (per account):**
1. Plan and apply the environment as usual. The connection, projects and pipeline are created; the PR webhook is not (`cicd_pr_webhook_enabled` defaults to `false`).
2. Console → Developer Tools → Settings → Connections → `hatch-<env>-github` → **Update pending connection**, and install the AWS Connector GitHub app on the repository. The `cicd_github_connection_status` output becomes `AVAILABLE`.
3. Staging only: plan and apply again with `-var cicd_pr_webhook_enabled=true`. This creates the webhook; pull requests then show an `AWS CodeBuild` check.
4. In GitHub branch protection, replace the old Actions checks with the CodeBuild check.

**Optional, Docker Hub rate limit:** CodeBuild shares egress IPs, so the compose stack and integration jobs can hit anonymous pull limits. Store `{"username": "...", "token": "..."}` in a Secrets Manager secret and pass its ARN as the module's `dockerhub_secret_arn`; `scripts/ci/docker-login.sh` logs in when it is set.

**Approvals and re-runs:** approve in the pipeline console (or `aws codepipeline put-approval-result`). Re-running a release of the same commit reuses the pushed images, because ECR tags are immutable.

**Cost:** CodeBuild bills per build-minute by compute size. A full CI batch is about 11 builds, and the three LARGE ones (integration, mobile, compose stack) take the most time; check the first runs in Cost Explorer.

## Staging rollout: domain, email, edge security
DNS for `vindenapp.com` stays at GoDaddy (the mailbox MX/SPF/DMARC and the Vercel `www` site are untouched). Every record comes from `terraform output dns_records`.

| Name | Purpose |
|---|---|
| `app-staging.vindenapp.com` | web app **and** API for browsers and the mobile app (CloudFront, WAF) |
| `api-staging.vindenapp.com` | ALB; CloudFront's TLS origin only, clients never call it |
| `media-staging.vindenapp.com` | uploads CDN (`CLOUDFRONT_DOMAIN`) |
| `vindenapp.com` (SES) + `mail-staging.vindenapp.com` | DKIM-signed mail from `no-reply@vindenapp.com`; MAIL FROM with its own MX/SPF so SPF aligns without touching the root SPF |

**Phase A: request certificates, SES, WAF, logs, CI/CD.** No user-visible change: the ALB still accepts direct traffic and CloudFront still serves `*.cloudfront.net`; CloudFront already starts sending `X-Origin-Verify`.
1. `node scripts/aws/tf.mjs plan staging -out=tfplan`, read it (creates only, plus in-place updates to the ALB access logs, CloudFront web ACL and origin header), `apply staging tfplan`, back up the state.
2. `node scripts/aws/tf.mjs output staging` → publish every `dns_records` entry at GoDaddy (CNAME/TXT/MX; GoDaddy appends the zone, so enter the name without `.vindenapp.com`).
3. SES console → request production access (sandbox mail reaches verified addresses only). Confirm the SNS subscription emails.
4. Developer Tools → Connections → `hatch-staging-github` → **Update pending connection**.

**Phase B: switch on** (ACM shows all three certificates ISSUED; `dig` resolves the CNAMEs):
1. `plan staging -var custom_domain_enabled=true -var cicd_pr_webhook_enabled=true -out=tfplan`: HTTPS listener (+ HTTP→HTTPS redirect), CloudFront aliases and certificates, CloudFront → ALB over HTTPS, uploads CORS gains the app origin, PR webhook. Apply.
2. App secret (then roll api and worker):
   ```sh
   node scripts/aws/tf.mjs output staging -raw ses_smtp_url     # copy; paste at the hidden prompt below
   node scripts/aws/secret-set.mjs --dry-run CORS_ORIGINS=https://app-staging.vindenapp.com,https://drz54yqbiwoeg.cloudfront.net MAIL_FROM="Vinden <no-reply@vindenapp.com>" CLOUDFRONT_DOMAIN=media-staging.vindenapp.com SMTP_URL
   node scripts/aws/secret-set.mjs CORS_ORIGINS=https://app-staging.vindenapp.com,https://drz54yqbiwoeg.cloudfront.net MAIL_FROM="Vinden <no-reply@vindenapp.com>" CLOUDFRONT_DOMAIN=media-staging.vindenapp.com SMTP_URL
   ```
3. Verify through `https://app-staging.vindenapp.com` (health, smoke, sign-in by email).
4. **Phase C, enforce origin verify:** `plan staging -var custom_domain_enabled=true -var cicd_pr_webhook_enabled=true -var origin_verify_enforced=true`. Apply. A direct request to the ALB now gets 403.
5. After that, set those three variables' defaults to `true` in `environments/staging/main.tf` so later plans need no flags.

**WAF:** rate limit, IP reputation and known-bad-inputs block from phase A; the Common rule set only counts. Review its hits after a week (WAF console → sampled requests, or the `aws-waf-logs-hatch-staging-web` log group in us-east-1) and enforce with `-var waf_common_rules_block=true`.

**tfsec** scans staging with `environments/staging/tfsec-target.hcl` (the phase-C values), so CI checks the intended state, not the phase-A defaults.

## Production: first apply
*Applied 18 Oct 2026; kept as the repeatable procedure. Step 6 (origin verify) was applied on 24 Oct 2026.*

Production runs in the **same AWS account** as staging (`756148745844`). Its account-wide names carry the `hatch-prod` prefix (ECR `hatch-prod-api`/`-ai`, cluster `hatch-prod`, families and services `hatch-prod-*`); everything else is already named `hatch-production-*`. Staging keeps its `hatch-*` names. Production reuses the `vindenapp.com` SES identity that staging created (its own SMTP user only), so **destroying staging would break production mail**.

Trade-off accepted: one account means one blast radius (an admin or a leaked staging deploy credential can reach production) and one budget. Separate accounts remain the stronger option later (`HATCH_TF_EXPECTED_ARN`).

1. Certificates only, then publish their three validation CNAMEs at GoDaddy (`app`, `api`, `media`):
   ```sh
   node scripts/aws/tf.mjs init production
   node scripts/aws/tf.mjs plan production -target=module.certs -var custom_domain_enabled=false -out=tfplan.certs
   node scripts/aws/tf.mjs apply production tfplan.certs
   node scripts/aws/tf.mjs output production   # dns_records
   ```
2. ECR first, then copy the release images into it (same digests as staging's current release):
   `plan production -target=module.ecr -out=tfplan.ecr`, apply; `docker pull` the staging `hatch-api`/`hatch-ai` images by digest, tag them for `hatch-prod-api`/`hatch-prod-ai` with the commit sha, push.
3. Once ACM shows ISSUED: full `plan production -out=tfplan` with `TF_VAR_api_image_digest` / `TF_VAR_ai_image_digest` set to the pushed digests and `TF_VAR_alarm_email`; read it; apply. Then publish the `app`/`api`/`media` CNAMEs from `dns_records`.
4. Secret `hatch/production/app`: every key (see step 4 of the first deployment): new `JWT_SECRET`, `AI_SERVICE_TOKEN` = `SERVICE_TOKEN`, DB/Redis URLs from the outputs, `SMTP_URL` from `ses_smtp_url`, `MAIL_FROM`, `CORS_ORIGINS=https://app.vindenapp.com`, `CLOUDFRONT_DOMAIN=media.vindenapp.com`, `AI_SERVICE_URL` output, provider keys. Run the migration task, then roll the services.
5. Approve the `hatch-production-github` connection (same steps as staging). Releases: push a `v*` tag; the pipeline runs CI, waits for approval, deploys.
6. One apply later: `-var origin_verify_enforced=true`.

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

## Not done / unproven (state on 24 Oct, before the teardown)
| Gap | Notes |
|---|---|
| Origin verify default | Both environments now default `origin_verify_enforced` to `true`, matching what is live, so a plain `plan` shows no change. On a brand-new environment, apply once with `-var origin_verify_enforced=false` until the CloudFront header exists, then leave it on |
| **Old GitHub deploy role** | Removal is in code (PR #42) but **not applied**: the local bootstrap state (last changed 13 Oct) still lists `aws_iam_openid_connect_provider.github`, `aws_iam_role.deploy` and `aws_iam_role_policy.deploy`. Run `bootstrap plan`, confirm only those 3 are destroyed, then apply |
| Staging and production in one account | Supported via `name_prefix` (production = `hatch-prod`); shared blast radius and budget, shared SES identity owned by staging |
| WAF | `modules/waf` (rate limit, IP reputation, bad inputs; Common rules count-only until reviewed). Applied state not verified; review sampled hits before enforcing |
| DNS records | At GoDaddy, published by hand from `dns_records`; ACM certificates are in Terraform (`modules/certs`) |
| VPC flow logs, ALB access logs | In code; CloudFront access logs still off. Applied state not verified |
| Media malware scanning | Worker is a stub (see LLD §10) |
| Load / soak on Fargate sizes | Laptop numbers are not capacity (p95 332 ms vs 300 ms target) |
| Backup/restore drill on RDS | Local dump drill exists; RDS snapshot/PITR restore not rehearsed |
| Alarm delivery, on-call routing, RTO/RPO | Not confirmed |
| Cost estimate | Not produced (no usage data) |

Resolved since 15 Oct: `terraform plan/apply` has run for staging and production; CloudFront to ALB is HTTPS with ACM certificates on both custom domains; `rediss://` to ElastiCache is in use by both live environments.

## Cost — measured 24 Oct 2026

Cost Explorer, gross usage before credits, 20 to 23 Oct (four full days, both environments live, no real users yet): **about $20 a day, roughly $600 a month**. CodeBuild is extra and varies with pull-request activity. The account had $1,180 of credits left on 25 Oct (check their expiry in Billing, Credits); the monthly budget `hatch-monthly` is $300.

| Item | About $/month | What drives it |
|---|---|---|
| ElastiCache | 147 | production: 4 x `t4g.small` (two groups, two nodes each); staging: 2 x `t4g.micro` |
| Fargate | 140 | about 3.75 vCPU running 24/7 (production api x2, worker x2, ai; staging api, worker, ai) |
| RDS | 91 | production `t4g.small` Multi-AZ, staging `t4g.micro` |
| NAT gateway | 82 | two, one per environment |
| CloudWatch | 72 | ECS Container Insights (196 metrics) plus the 63 `Hatch/Queues` metrics and 50 alarms |
| ALB, public IPv4, WAF | 73 | two ALBs, six public IPv4 addresses, one web ACL |

Utilisation over six days was tiny: ECS 1 to 3% CPU and 6 to 16% memory, RDS 4 to 5% CPU, Redis 0.3 to 0.5% CPU and 1 to 2% memory. Staging RDS is the exception: only about 0.16 GB of its 1 GB is free, so do not shrink it. Staging api and worker hit about 98% CPU while booting, so test smaller sizes there first. Six days without users is not a load test; resize in steps.

**Do not switch ECS Container Insights off without a replacement.** The `no_running_tasks` alarms and the worker backlog-per-task autoscaling policy read `RunningTaskCount` from `ECS/ContainerInsights`. It is the biggest CloudWatch cost (about $55 a month) and the next candidate once those two are rebuilt on other metrics.

Done in cost batch 1: production Redis `small` to `micro` (about $60 a month) and staging api/worker to 0.25 vCPU / 0.5 GB (about $19 a month). Apply with `.local/prod-ops/cost-batch-1.sh <staging|production>`.

Other levers, by risk: stop staging when idle (`scripts/aws/hibernate.mjs`, about $53 a month, the ALB, NAT and Redis keep billing); production api/worker to one task and RDS to single-AZ (about $75 a month, no failover); Fargate Spot for the worker (about $25 a month); heavy CI jobs on `main` only. Do not destroy staging without first moving the SES identity, which production reuses.

## Cost — original assumptions (15 Oct), kept for reference

No AWS price was queried and no measured bill is recorded in this repo. The monthly cost is dominated by always-on items regardless of traffic: NAT gateway (hourly + per-GB processed), the ALB, Fargate tasks (api ×2, worker ×2 minimum, ai ×1, scaling up on load), two ElastiCache nodes (cache, queue Multi-AZ), CloudWatch logs/metrics and CloudFront/S3 (small at low traffic). Expect a low-traffic staging stack in the low hundreds of USD per month; confirm with the AWS Pricing Calculator using the sizes in `environments/staging/main.tf` before applying. The bootstrap budget (`budget_limit_usd`, default 300) emails at 50/80/100 % actual and 100 % forecast; AWS credits are applied automatically and some services (e.g. marketplace, some support plans) are not credit-eligible — check the credit terms in Billing.

Stopping a trial: `node scripts/aws/tf.mjs plan staging -destroy -out=destroy.tfplan`, read it, then `apply destroy.tfplan`. The bootstrap state bucket has `prevent_destroy` and is not part of the environment. Check afterwards that nothing (NAT gateway, ALB, ElastiCache, RDS instance or snapshot) is still running.

## Database, email and AI providers (all-AWS)

- **Database.** `modules/rds` replaces the former Neon project. Staging: `db.t4g.micro`, single AZ, 7-day PITR. Production: `db.t4g.small` (raise via `db_instance_class`), Multi-AZ, deletion protection with a final snapshot, 14-day PITR. There is no PgBouncer in front: `DATABASE_URL` carries a per-process Prisma `connection_limit` (default 8). Keep `(api + worker tasks at max) × 8` under the instance's `max_connections` (~80–100 on micro, ~200 on small); the `db-connections` alarm fires at the threshold set in the environment. Add RDS Proxy if scale-out outgrows that. Read the URLs with `terraform output -raw db_pooled_url` / `db_direct_url` (sensitive) and put them in Secrets Manager; do not paste them anywhere.
- **Email.** Set `ses_domain` and apply, publish the verification TXT and three DKIM CNAMEs (outputs `ses_verification_txt`, `ses_dkim_tokens`), request SES production access (the sandbox only delivers to verified recipients), then set `SMTP_URL` from `terraform output -raw ses_smtp_url`.
- **AI providers.** `llm_provider` and `embed_provider` default to `groq` / `pinecone`. `bedrock` uses the task role (no API key). Before flipping: confirm the model ids in `backend/ai-service/app/config.py` exist in the region (Bedrock console), and re-embed stored vectors when changing `embed_provider` (Titan and Pinecone vectors are not comparable; the `model` column records which produced each row). Quality of the Llama prompts under Bedrock is untested: run the verification/resume suites against it before cutting over.

## Tearing an environment down

Done on 25 Oct 2026 with throw-away scripts kept on the operator machine (`.local/prod-ops/aws-teardown.sh`, `aws-sweep.sh`; not in git). The lessons, so it can be repeated or avoided:
- **Order:** production first, then staging. Staging owns the `vindenapp.com` SES identity and, today, the only pull-request CI project. If staging must go while production stays, drop the three `module.ses[0]` identity resources from staging state first (`tf.mjs state-rm staging <address>`), or production mail stops.
- **RDS:** production has deletion protection and a final snapshot. Apply `-var db_deletion_protection=false` first (a one-resource change), then destroy. Without a snapshot the data is gone.
- **Things Terraform cannot delete while they hold data:** the ECR repositories (`force_delete = false`; untagged child manifests can need a second pass) and the versioned S3 buckets (empty every version and delete marker; pass the delete list to the CLI as a file, a long list overflows the Windows command-line limit).
- **Not managed by Terraform, so sweep them:** CloudWatch log groups the services created, ACTIVE ECS task-definition revisions, and Secrets Manager secrets (a deleted secret keeps its name for 30 days in production unless force-deleted).
- **Plan with the digests held in state** (`api_image_digest`, `ai_image_digest`) and `origin_verify_enforced=true`, otherwise the plan shows task-definition replacements and a reopened ALB.
- **Outside AWS:** remove the DNS records at GoDaddy (ACM validation, app, api, media, the staging names and the SES DKIM, `_amazonses` and `mail-staging` records) so no dangling CNAME can be claimed, keep the mailbox MX, SPF and DMARC and the Vercel `www`, and uninstall the AWS Connector GitHub app.
- **The audit trail is tamper-proof against `vinden-admin`.** The trail bucket and the KMS key can only be deleted as root: delete the bucket policy, empty and delete `hatch-audit-<account>`, schedule key deletion (a key pending deletion is not billed). Delete `vinden-admin` last, after which only root can sign in.
- **While the Terraform plugin cache (`~/.cache/hatch-terraform`) is missing,** `tf.mjs` cannot run `output` or `plan`; `node scripts/aws/tf.mjs bootstrap state list` re-downloads it.

## Hibernating an environment

`node scripts/aws/hibernate.mjs staging stop` scales the three ECS services to zero (autoscaling floors included), mutes alarm actions and stops the RDS instance; `start` restores the saved bounds and waits for the database. RDS auto-restarts after 7 stopped days, so repeat `stop` weekly if you stay hibernated. The ALB, NAT gateway and ElastiCache keep billing (no pause); destroy them with Terraform for the lowest floor, and `apply` recreates them. `production` requires `--yes-production`.

## Staging sign-in: the bootstrap admin

On 15 Oct staging had no other way to sign in: email OTP was off (no SES) and Google Sign-In was not configured. SES is now in Terraform, but email flows were skipped in the 18 Oct QA, so end-to-end OTP mail is **not verified**. QA signs in as the **bootstrap admin** (`backend/src/modules/identity/local-auth.service.ts`).

- **What it is.** Login is enabled only when `ADMIN_EMAIL` **and** `ADMIN_PASSWORD_HASH` are both set and the email matches. The first successful login creates one ordinary, active user with the fixed id `clerk_id = local_admin` (`username: admin`). It has no platform-wide privileges (every `admin` role in the code is per community, company or chat), it is never updated by later logins (`update: {}`), and it cannot take over another account: signup refuses `ADMIN_EMAIL`, and an existing email account with that address keeps its own password. A blank value means unset; a malformed hash fails boot.
- **Where it is injected.** `modules/ecs` adds the two keys to the **api** task only, and only when `bootstrap_admin_enabled = true` (staging sets it; the module refuses it in production). Worker, migrate and ai never receive them, and `secret_keys` rejects `ADMIN_*` names. `infra/terraform/modules/ecs/tests/secrets.tftest.hcl` checks all of this in CI. The execution role can still read the whole secret JSON, as it can for every key; the split is per container.
- **Provisioning, in order.** ECS cannot start an api task whose secret lacks a referenced key, so the secret comes first:
  1. `node scripts/aws/staging-admin.mjs --email <qa-address> --dry-run` (read-only: identity, current secret, what would change).
  2. `node scripts/aws/staging-admin.mjs --email <qa-address>`. It prompts for the password twice (hidden; 14+ characters with upper, lower, number and symbol), hashes it exactly like `password.util.ts`, adds only the two keys, reads the secret back and verifies the password against the stored hash. It prints neither the password nor the hash, and refuses to replace an existing admin unless you pass `--rotate`.
  3. Plan and apply staging (the api task definition gains the two secret references), then the api service rolls onto the new revision.
- **Rotating or removing.** `--rotate` replaces the password (re-roll the api service afterwards; existing sessions stay valid until they expire or are revoked). To remove the login, apply with `-var bootstrap_admin_enabled=false` first, then delete the two keys from the secret.
