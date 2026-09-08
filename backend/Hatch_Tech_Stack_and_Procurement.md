# Hatch — Technology Stack & Procurement Guide

> **Companion to** `Hatch_Architecture.md` (blueprint) and `Hatch_Development_Plan.md` (build sequence). This document answers two questions for every technology in the stack: **(1) where is it used in Hatch**, and **(2) where do you get it / what does it cost**.
> **Cross-references** like "(arch §4.3)" point to the architecture document; "(plan Stage 1)" points to the development plan.
> **Pricing note:** all figures are **as of mid-2026** and change frequently — every number here links to its source; treat them as "verify before you commit," not contractual. Open-source components are free; the spend is concentrated in a handful of hosted services flagged below.

---

## 1. How to read this document

- **Section 2** is the **master bill of materials** — one table, every technology, what layer it's in, where it's used, where to get it, and its cost model. Skim this first.
- **Sections 3–12** are the **detailed entries**, grouped by layer. Each entry says what the thing is, exactly which Hatch modules/subsystems use it, where to obtain it (official site + package registry or hosted provider), the cost model with current numbers, and any procurement caveat.
- **Section 13** is a **procurement quick-reference** (get-it-from URLs + whether an account/payment is required).
- **Section 14** is the **cost posture** — what's free vs. paid to run the MVP, and the few line items that actually cost money.
- **Section 15** covers **licensing watch-outs** and the **India/Bengaluru region** note.

A framing point: Hatch's stack is **mostly free, open-source software** (NestJS, Prisma, Zod, Passport, BullMQ, Socket.IO, PostgreSQL, Redis, OpenTelemetry). Those cost nothing to acquire — you `npm install` them or run them in a container. **Money is spent on five categories of hosted/managed services:** the managed database, managed Redis, object storage + CDN, mobile distribution (Apple/Google developer accounts + build service), and operational SaaS (error monitoring). Everything else is $0 until real scale.

---

## 2. Master bill of materials

| # | Technology | Layer | Where used in Hatch | Where to get it | License / cost model |
|---|---|---|---|---|---|
| 1 | **NestJS** | App framework | The entire API monolith + module structure + guards/interceptors (arch §2, plan all stages) | `nestjs.com` · npm `@nestjs/*` | MIT · **free** |
| 2 | **TypeScript / Node.js** | Runtime/language | All backend code; workers; WS gateway | `nodejs.org` · `typescriptlang.org` | MIT / OSS · **free** |
| 3 | **Zod + `nestjs-zod`** | Validation | Every request/response schema → runtime validation + OpenAPI (arch §3.1, plan §1) | npm `zod`, `nestjs-zod` | MIT · **free** |
| 4 | **Passport.js + JWT** | Auth library | Google ID-token verification + first-party token validation (arch §4.1, plan Stage 1) | `passportjs.org` · npm `passport`, `passport-jwt`, `google-auth-library` | MIT · **free** |
| 5 | **PostgreSQL** | Primary database | Every module's tables; the system of record (arch §5) | `postgresql.org` (software) — but **run it via a managed host**, see #6 | PostgreSQL License · software free; **hosting costs** |
| 6 | **Managed Postgres host** | DB hosting | Where PostgreSQL actually runs in staging/prod | **AWS RDS/Aurora** (`aws.amazon.com/rds`) · **Neon** (`neon.com`) · **Supabase** (`supabase.com`) | Pay-as-you-go / tiered — **see §4** |
| 7 | **Prisma** | ORM / migrations | Schema source of truth, migrations, CRUD across all modules (arch §3.1, plan §C4) | `prisma.io` · npm `prisma`, `@prisma/client` | Apache 2.0 · **free** |
| 8 | **Redis 7** (×2 instances) | Cache + queue store | (a) cache/presence/counters/idempotency/rate-limit/WS pub-sub; (b) BullMQ backing store (arch §4.3/§4.4/§4.7, plan §2.1) | `redis.io` (software) — run via managed host #9 | RSALv2/SSPL (Redis 7.4+) · software free; **hosting costs** · *(Valkey = BSD fork, see §15)* |
| 9 | **Managed Redis host** | Redis hosting | Where the two Redis instances run | **AWS ElastiCache** (`aws.amazon.com/elasticache`) · **Redis Cloud** (`redis.io/cloud`) · **Upstash** (`upstash.com`) | Pay-as-you-go / tiered — **see §5** |
| 10 | **BullMQ** | Background jobs | Notification dispatch, feed fan-out, ATS scoring, media post-processing, scheduled posts/reminders (arch §3.1, plan all stages) | `bullmq.io` · npm `bullmq` | MIT · **free** (needs Redis #9) |
| 11 | **Socket.IO** | Realtime transport | Messaging + live notification push (arch §4.4, plan Stage 1/4) | `socket.io` · npm `socket.io` | MIT · **free** |
| 12 | **AWS S3** | Object storage | All media: avatars, post images, portfolio assets, posters, logos, chat attachments, résumés (arch §4.2, plan Stage 1) | `aws.amazon.com/s3` | Pay-as-you-go — **see §6** |
| 13 | **AWS CloudFront** | CDN | Delivery layer in front of S3 for all media | `aws.amazon.com/cloudfront` | Pay-as-you-go — **see §6** |
| 14 | **Google Cloud Console (OAuth)** | Identity provider | Google sign-in — the only MVP auth method (arch §4.1, plan Stage 1) | `console.cloud.google.com` | **free** to create OAuth credentials |
| 15 | **Firebase Cloud Messaging (FCM)** | Push (Android) | Push for messages/notifications to Android (arch §4.3/§4.4) | `firebase.google.com` | **free** |
| 16 | **Apple Push Notification service (APNs)** | Push (iOS) | Push to iOS; requires Apple Developer account #18 | via Apple Developer | included with #18 |
| 17 | **Expo / EAS** | Mobile build & OTA | Building/submitting the React Native app, OTA updates (if RN chosen) | `expo.dev` | SDK free; **EAS tiered** — see §7 |
| 18 | **Apple Developer Program** | Mobile distribution | Publishing to the iOS App Store; APNs certs | `developer.apple.com` | **$99 / year** — see §7 |
| 19 | **Google Play Console** | Mobile distribution | Publishing to the Android Play Store | `play.google.com/console` | **$25 one-time** — see §7 |
| 20 | **Postgres FTS + `pg_trgm`** | Search (MVP) | Global search: posts/people/communities/blogs/jobs (arch §4.5, plan Stage 3) | built into PostgreSQL #5 | **free** |
| 21 | **OpenSearch** | Search (V2) | Search at scale when FTS is outgrown (arch §4.5, plan Stage 10) | `aws.amazon.com/opensearch-service` or self-host (`opensearch.org`) | Apache 2.0 software free; **hosting costs** |
| 22 | **OpenTelemetry** | Observability (instrumentation) | Distributed tracing across HTTP→queue→worker (arch §; plan §C6) | `opentelemetry.io` · npm `@opentelemetry/*` | Apache 2.0 · **free** |
| 23 | **Sentry** | Error/perf monitoring | Backend + mobile error tracking, performance (plan §C6, Stage 9) | `sentry.io` (cloud) or self-host | **free Developer tier** → paid — see §8 |
| 24 | **GitHub + Actions** | Source control + CI/CD | Repo, PR pipeline, deploy automation (plan §C2) | `github.com` | free tier + included minutes — see §9 |
| 25 | **Docker** | Containerization | Local dev compose + container images for deploy (plan Stage 0) | `docker.com` | Engine free (OSS); Desktop has paid tiers for big orgs |
| 26 | **Terraform / OpenTofu** | Infrastructure as code | Provisioning all cloud infra per environment (plan Stage 0) | `terraform.io` / `opentofu.org` | Terraform BSL; **OpenTofu = MPL fork** — see §15 |
| 27 | **React Native (or Flutter)** | Mobile client | The app itself (frontend; out of backend scope) | `reactnative.dev` / `flutter.dev` | MIT/BSD · **free** |
| 28 | **Email provider** | Transactional email (V2) | Email-OTP login + notification emails (arch §4.1 V2, plan Stage 10) | **AWS SES** · **Resend** · **Postmark** · **SendGrid** | usage-based — see §10 |
| 29 | **Payment processor** | Billing (V2) | Hatch Pro subscriptions / payments (arch §8.4, plan Stage 10) | **Stripe** · **Paddle** (Merchant-of-Record) · **Razorpay** (India) | % per transaction — see §10 |

---

## 3. Application & language layer

**NestJS** (#1) is the backbone — every module in `apps/api` is a Nest module, and the request-lifecycle spine (auth guard, rate-limit interceptor, idempotency interceptor, validation pipe) is built from Nest's guards/interceptors/pipes (arch §2.3). **Get it** from `nestjs.com`; install the `@nestjs/*` packages from npm. MIT-licensed, free. Runs on **Node.js + TypeScript** (#2) — get Node from `nodejs.org` (use an LTS release), TypeScript from npm. All free.

**Zod + `nestjs-zod`** (#3) is the validation layer. One Zod schema per request/response becomes runtime validation *and* the generated OpenAPI entry via `nestjs-zod`'s `ZodValidationPipe` (arch §3.1). This is used in every module's controller. **Get it** from npm (`zod`, `nestjs-zod`); both MIT, free.

**Passport.js + JWT** (#4) handles auth mechanics: a strategy verifies the Google ID token (via `google-auth-library`), and the JWT strategy validates Hatch's own first-party access tokens (arch §4.1). Used by the Identity module (plan Stage 1). **Get it** from `passportjs.org` / npm (`passport`, `passport-jwt`, `google-auth-library`); MIT, free. *Reminder (arch §3.1 item 4): the refresh-token rotation + denylist is custom Redis code, not a Passport feature.*

---

## 4. Database — PostgreSQL & where to host it

**PostgreSQL** (#5) is the system of record for every module (arch §5). The **software** is free and open-source from `postgresql.org`, but in staging/prod you don't run it yourself — you use a **managed host** (#6). All three options below are *plain Postgres* to Prisma; the needed features (`pg_trgm`, FTS, partitioning, advisory locks, `FOR UPDATE`) work on all of them. They differ on price model and operational fit.

> The host-specific connection rules (Prisma `directUrl`, no-RLS-on-Supabase, Prisma-only migrations) are in **arch §3.1 item 6** — apply them whichever host you pick.

**Option A — AWS RDS / Aurora** (recommended default). Why: your object storage is already AWS S3, so RDS keeps the database in the **same VPC/private network** as the app (lower latency, one security boundary). **Get it** at `aws.amazon.com/rds`. Cost model: you rent a fixed instance billed per hour. A bare `t4g.micro` RDS instance runs on the order of ~$12/month on-demand, climbing with instance size; 1- and 3-year reserved instances cut compute cost substantially (roughly 30–60%). Predictable, but you pay whether or not the DB is queried. Use the **Mumbai region (`ap-south-1`)** for Bengaluru latency.

**Option B — Neon** (best if you want PR-branch previews / scale-to-zero). Neon is serverless Postgres that scales compute to zero when idle. **Get it** at `neon.com`. Cost model: the Free plan gives 100 compute-hours per project and 0.5 GB storage with no credit card, and scale-to-zero is mandatory on free; paid Launch compute is ~$0.106 per compute-unit-hour with storage at a flat $0.35/GB-month and no monthly minimum, and the Scale tier (~$0.222/CU-hour) adds SOC 2 / HIPAA, SSO, and a 99.95% SLA. Its standout feature is **database branching** — a throwaway branch per PR, which pairs well with the per-stage testing in the plan. Note: it has a separate pooled endpoint; long-lived workers + migrations use the direct connection (arch §3.1 item 6).

**Option C — Supabase** (acceptable as Postgres-only). It's a Firebase-style BaaS, but you'd use only its managed Postgres (you're building Auth/Storage/Realtime yourself). **Get it** at `supabase.com`. Cost model: the Free plan is $0 with 500 MB database, 50,000 monthly active users, and 1 GB file storage, but free projects pause after 7 days of inactivity and have no automated backups; Pro is $25/month plus usage-based overages (most small production apps land around $35–75/month), and Team is $599/month. Apply the **no-RLS** rule (arch §3.1) since only NestJS touches the DB. Caveat to know: some users report unexpected compute or per-project charges on Pro, so enable the spend cap.

**Decision:** default to **RDS** (co-located with S3); choose **Neon** if branch-per-PR previews are attractive; **Supabase** is fine if the team already likes it. The choice changes nothing else in the architecture.

---

## 5. Cache, queue & realtime — Redis, BullMQ, Socket.IO

**Redis 7** (#8) does double duty, and per arch §3.1 item 2 must run as **two separate instances**:
- **Cache Redis (LRU eviction)** — rate-limit windows, idempotency keys, presence, unread counters, feed cache, WS pub/sub.
- **Queue Redis (`noeviction`)** — the BullMQ backing store.

The **software** is free from `redis.io`. **Where to host** (#9) — and this matters because **BullMQ has a hard requirement**: BullMQ's Redis must use `maxmemory-policy: noeviction`, or it cannot work properly because it depends on Redis not evicting keys arbitrarily. Compatible managed hosts: BullMQ is compatible with Redis, Valkey, DragonflyDB, ElastiCache (node-based clusters only, **not** serverless), and Upstash.

- **AWS ElastiCache** (`aws.amazon.com/elasticache`) — co-located with the rest of AWS; **use node-based clusters, not the serverless tier**, for BullMQ.
- **Redis Cloud** (`redis.io/cloud`) — the first-party managed Redis; has a free starter tier.
- **Upstash** (`upstash.com`) — serverless, pay-per-command. Works, but BullMQ polls Redis even when idle, which inflates per-request costs on Upstash's pay-as-you-go plan — Upstash recommends a Fixed plan for BullMQ use. Fine for the *cache* Redis; for the *queue* Redis prefer a Fixed plan or ElastiCache/Redis Cloud.

**BullMQ** (#10) — the job/async engine (notifications dispatch, fan-out, ATS scoring, media post-processing, delayed jobs for scheduled posts/reminders). Free from npm (`bullmq`). Remember it's a **job queue, not a pub/sub bus** — the dispatcher pattern is in arch §3.1 item 1.

**Socket.IO** (#11) — the WebSocket transport for messaging + live notification push (arch §4.4). Free from `socket.io` / npm. Stateless nodes coordinate via the cache Redis's pub/sub.

---

## 6. Storage & delivery — AWS S3 + CloudFront

**AWS S3** (#12) stores every binary in the system — avatars, cover images, post media, portfolio assets, event/company posters and logos, chat attachments (image/audio/document), and résumés (arch §4.2). Clients upload **directly** via presigned URLs; bytes never transit the app servers. **Get it** at `aws.amazon.com/s3`. Cost model: pay-as-you-go per GB stored + per request + egress; the AWS Free Tier covers a meaningful amount for the first 12 months. Standard storage is roughly a few cents per GB-month.

**AWS CloudFront** (#13) is the **delivery layer** in front of S3 — S3 is the origin, CloudFront serves media to users at low latency (arch §3 note). **Get it** at `aws.amazon.com/cloudfront`. Cost model: pay-as-you-go per GB transferred + per request, with a perpetual free-tier allowance. Use it for all media URLs rather than serving from S3 directly.

> Local development uses **MinIO** (S3-compatible, free, `min.io`) in docker-compose so you don't hit real AWS while developing (plan Stage 0).

---

## 7. Mobile — push, distribution & build

These are the line items with **mandatory, non-negotiable fees** to ship a mobile app.

**Apple Developer Program** (#18) — required to publish on the iOS App Store and to issue APNs push certificates. **Get it** at `developer.apple.com`. Cost: $99 per year (Enterprise is $299/year, not needed here). It's recurring — if you don't renew, your apps are removed from the App Store.

**Google Play Console** (#19) — required to publish on the Android Play Store. **Get it** at `play.google.com/console`. Cost: a one-time $25 USD registration fee, with no annual renewal. In India this is the same $25 (converted to INR at payment, plus applicable GST). Note: new Google Play personal accounts must complete 14 days of closed testing with at least 12 testers before production access — budget for that in the launch step.

**FCM** (#15) and **APNs** (#16) — the push transports. FCM (`firebase.google.com`) is **free**. APNs is included with the Apple Developer membership. Hatch's notification worker (arch §4.3) enqueues to both for offline recipients.

**Expo / EAS** (#17) — if the client is React Native, EAS handles cloud builds, store submission, and OTA updates. **Get it** at `expo.dev`. Cost model: the Expo SDK and CLI are free forever; EAS has a Free tier ($0/month, ~15 Android + 15 iOS builds), a Starter plan at $19/month, and a Production plan at $199/month with build credits. The free tier is enough to validate; teams shipping continuously move to Starter/Production. (Flutter is the alternative client and uses its own free tooling; no EAS equivalent needed.)

> **App-store commissions** only apply if you sell digital goods in-app (Hatch Pro, V2). For free apps with no in-app digital sales, neither store takes a commission. When billing arrives, both stores offer reduced ~15% rates under their small-business programs for revenue under $1M/year, and India/Korea have separate alternative-billing rules — relevant only at the V2 billing stage (§10).

*(Sections 8–15 continue below.)*

## 8. Observability & error monitoring

**OpenTelemetry** (#22) is the **instrumentation standard** — the SDK you add to NestJS, the workers, and the WS gateway so a single request can be traced across HTTP → BullMQ → worker (plan §C6). Free from `opentelemetry.io` / npm (`@opentelemetry/*`), Apache 2.0. OTel only *produces* traces/metrics; you send them to a backend (Sentry below, or Grafana Cloud / Datadog / a self-hosted Grafana+Tempo+Prometheus stack — all optional and swappable since OTel is vendor-neutral).

**Sentry** (#23) is the recommended **error + performance monitoring** SaaS for both the backend and the mobile client (plan §C6; full SLO/alerting at Stage 9). **Get it** at `sentry.io` (cloud) — or self-host the open-source version. Cost model: the **Developer plan is free forever** (5,000 errors/month, 1 user) — fine for a solo developer in early stages; the **Team plan is $26/month** (annual) and adds unlimited users, 50K errors, and 14-day retention; **Business is $80/month** for SSO/compliance. Billing is event-based (errors, traces, replays), so use sampling and inbound filters to control volume. Worth knowing: Sentry runs a **startup program offering up to $50,000 in credits** for qualifying early-stage companies — apply if eligible.

> For MVP, start on Sentry's free Developer tier; move to Team the moment more than one person needs dashboard access.

---

## 9. Build, ship & run — CI/CD, containers, compute, IaC

**GitHub + Actions** (#24) — source control + the PR/deploy pipeline (lint → typecheck → unit → integration → contract → migration dry-run → container build → deploy; plan §C2). **Get it** at `github.com`. Cost model: free for public repos; private repos include a monthly free allotment of Actions minutes and storage, then pay-as-you-go. For a small team this is typically $0–low.

**Docker** (#25) — containerizes the API, WS gateway, and workers; runs the local docker-compose stack. **Get it** at `docker.com`. The Docker Engine and CLI are free/open-source; **Docker Desktop** is free for individuals and small businesses but requires a paid subscription for larger organizations — on Linux CI/servers you use the free Engine directly, so this rarely costs anything.

**Cloud compute** (where the API, WS nodes, and worker fleet actually run) — not yet a line item elsewhere, so decide it here. Two paths:
- **AWS ECS on Fargate** (recommended, AWS-native) — serverless containers in the same VPC as S3/RDS/ElastiCache. `aws.amazon.com/ecs`. Pay per vCPU/GB-hour; an MVP footprint (a couple of small API tasks + one WS task + one worker task) is modest. Use **Mumbai `ap-south-1`** for Bengaluru latency. EKS (managed Kubernetes) is the heavier alternative for later scale.
- **A managed PaaS** — **Render** (`render.com`), **Railway** (`railway.app`), or **Fly.io** (`fly.io`) — simpler to operate for an MVP, with free/low starter tiers and straightforward scaling; good if you want to avoid AWS operational overhead early. Fly.io in particular suits the WS workload (global, persistent connections).

**Terraform / OpenTofu** (#26) — infrastructure as code to provision all of the above reproducibly per environment (plan Stage 0). **Get Terraform** at `terraform.io`; **OpenTofu** (the open-source fork) at `opentofu.org`. Licensing differs — see §15; functionally interchangeable for this project.

---

## 10. Deferred / V2 services (seams already cut, not bought yet)

Don't procure these for the MVP — they light up at plan Stage 10.

**Email provider** (#28) — for V2 email-OTP login and notification emails (arch §4.1 V2). Options and where to get them: **AWS SES** (`aws.amazon.com/ses`, cheapest at volume, ~$0.10 per 1,000 emails, AWS-native), **Resend** (`resend.com`, best developer experience, generous free tier), **Postmark** (`postmarkapp.com`, strong deliverability), **SendGrid** (`sendgrid.com`). The OTP delivery reuses the BullMQ worker fleet.

**Payment processor** (#29) — for Hatch Pro / billing (arch §8.4; Stage 10). **This must be a PCI-compliant processor; never store raw card data.** Options: **Stripe** (`stripe.com`, ~2.9% + fixed fee per charge, the default), **Paddle** (`paddle.com`, a Merchant-of-Record that handles global sales tax/VAT for ~5%, less accounting overhead), or **Razorpay** (`razorpay.com`, India-focused, relevant given the Bengaluru base and India's in-app billing rules). Mobile in-app purchases additionally incur Apple/Google's commissions (§7).

**OpenSearch** (#21) — for V2 search at scale (arch §4.5). **Get it** as **AWS OpenSearch Service** (`aws.amazon.com/opensearch-service`, managed, pay per instance-hour + storage) or self-host the Apache-2.0 software from `opensearch.org`. Only the search *indexer* changes when you swap from Postgres FTS; the event contract is stable.

---

## 11. Local development stack (all free)

The docker-compose stack for local dev (plan Stage 0) mirrors production with free, local equivalents so nobody touches paid cloud while building:

| Production service | Local equivalent | Where to get it |
|---|---|---|
| Managed Postgres | `postgres` container | Docker Hub `postgres` |
| Cache Redis (LRU) | `redis` container (LRU config) | Docker Hub `redis` |
| Queue Redis (`noeviction`) | second `redis` container (`noeviction` config) | Docker Hub `redis` |
| AWS S3 | **MinIO** (S3-compatible) | `min.io` / Docker Hub `minio/minio` |
| Email provider (V2) | **Mailhog** (catches outbound mail) | Docker Hub `mailhog/mailhog` |

All free. The app reads the same env-var contract locally and in cloud; only the connection strings differ.

---

## 12. Client / frontend technologies (for completeness — outside backend scope)

The mobile app is built with **React Native** (`reactnative.dev`) or **Flutter** (`flutter.dev`) — both free and open-source (arch §3). If React Native, **Expo/EAS** (§7) handles builds/OTA. A future web client would use **Next.js** (`nextjs.org`, free) talking to the same NestJS API. These are listed so the procurement picture is complete; their detailed build is out of this document's backend scope.

---

## 13. Procurement quick-reference

Where to obtain each thing and whether it needs an account/payment. "Account" = sign-up required; "Card" = payment method required to start.

| Technology | Get it from | Account? | Card to start? |
|---|---|---|---|
| NestJS, Node, TS, Zod, Passport, Prisma, BullMQ, Socket.IO, OpenTelemetry | npm + official sites | No | No |
| PostgreSQL software | `postgresql.org` | No | No |
| **Managed Postgres** | RDS `aws.amazon.com/rds` · Neon `neon.com` · Supabase `supabase.com` | Yes | Neon/Supabase free w/o card; AWS needs card |
| Redis software | `redis.io` | No | No |
| **Managed Redis** | ElastiCache `aws.amazon.com/elasticache` · Redis Cloud `redis.io/cloud` · Upstash `upstash.com` | Yes | Redis Cloud/Upstash free tier w/o card; AWS needs card |
| **AWS S3 + CloudFront** | `aws.amazon.com` | Yes | Yes |
| **Cloud compute** | ECS `aws.amazon.com/ecs` · Render `render.com` · Railway `railway.app` · Fly.io `fly.io` | Yes | AWS yes; PaaS often free tier first |
| **Google OAuth** | `console.cloud.google.com` | Yes (Google) | No |
| **FCM** | `firebase.google.com` | Yes (Google) | No |
| **Apple Developer Program** | `developer.apple.com` | Yes (Apple ID) | **Yes — $99/yr** |
| **Google Play Console** | `play.google.com/console` | Yes (Google) | **Yes — $25 one-time** |
| **Expo / EAS** | `expo.dev` | Yes | Free tier w/o card |
| **Sentry** | `sentry.io` | Yes | Free Developer tier w/o card |
| **GitHub + Actions** | `github.com` | Yes | Free tier w/o card |
| Docker | `docker.com` / Docker Hub | Optional | No |
| Terraform / OpenTofu | `terraform.io` / `opentofu.org` | No | No |
| **Email (V2)** | SES · Resend · Postmark · SendGrid | Yes | Varies; several free tiers |
| **Payments (V2)** | Stripe · Paddle · Razorpay | Yes | Yes (KYC/bank) |
| OpenSearch (V2) | `aws.amazon.com/opensearch-service` / `opensearch.org` | AWS: yes | AWS: yes |

---

## 14. Cost posture — what's free vs. what you pay

**$0 to acquire (open-source software + free tiers):** NestJS, TypeScript/Node, Zod/`nestjs-zod`, Passport, Prisma, BullMQ, Socket.IO, OpenTelemetry, PostgreSQL software, Redis software, Postgres FTS, the full local docker-compose stack (incl. MinIO/Mailhog), Google OAuth setup, FCM, GitHub Actions (free allotment), Docker Engine, OpenTofu, React Native/Flutter. **The bulk of the stack costs nothing to obtain.**

**The line items that actually cost money to run the MVP** (indicative ranges — usage-based, **verify current pricing**, and most have free tiers to start):

| Line item | MVP cost (indicative) | Notes |
|---|---|---|
| Managed Postgres | ~$0–80 / month | $0 on Neon/Supabase free tiers (with limits); ~$12/mo RDS t4g.micro; ~$25/mo Supabase Pro |
| Managed Redis ×2 (cache + queue) | ~$0–40 / month | One free-tier instance + one small paid `noeviction` instance; co-locate on ElastiCache to save |
| Cloud compute (API + WS + workers) | ~$20–60 / month | Small Fargate footprint or a PaaS starter tier; scales with traffic |
| S3 + CloudFront | ~$0–20 / month | AWS Free Tier covers much of year 1; usage-based after |
| Sentry | $0 (Developer) → $26/mo (Team) | Free until >1 user needs access; apply for the $50K startup credits |
| Expo EAS | $0 (Free) → $19/mo (Starter) | Free tier covers MVP validation builds |
| **Apple Developer Program** | **$99 / year** | Mandatory to ship iOS; recurring |
| **Google Play Console** | **$25 one-time** | Mandatory to ship Android; one-time |

**Bottom line:** an MVP can run on roughly **$70–250/month** of cloud infrastructure (heavily dependent on host choices and traffic), plus the **$99/year Apple** fee and **$25 one-time Google** fee, with several components sitting on $0 free tiers until you grow. The two unavoidable hard costs from day one of *shipping* are the Apple ($99/yr) and Google ($25) developer accounts.

---

## 15. Licensing watch-outs & India/Bengaluru region

**Licensing watch-outs** (all avoidable; none block the build):
- **Redis 7.4+** moved to a source-available license (RSALv2/SSPL), not OSI-open-source. For Hatch this is a non-issue because you consume Redis as a *managed service* (ElastiCache/Redis Cloud/Upstash) rather than redistributing it. If you ever want a strictly-BSD, drop-in alternative, **Valkey** (`valkey.io`, the Linux Foundation fork) is fully compatible and BullMQ supports it.
- **Terraform** moved to the Business Source License (BSL). If a permissive OSS license matters to you, use **OpenTofu** (`opentofu.org`, MPL-2.0) — a drop-in fork. Functionally identical for this project.
- Everything else core (NestJS, Prisma, Zod, Passport, BullMQ, Socket.IO, OpenTelemetry, PostgreSQL) is permissively licensed (MIT/Apache/PostgreSQL) — no concerns.

**India / Bengaluru region notes:**
- Host AWS resources (RDS, S3, CloudFront edge, ElastiCache, ECS) using the **Mumbai region `ap-south-1`** (and Hyderabad `ap-south-2` as a second option) to minimize latency for an India-based team and user base; CloudFront has Indian edge locations regardless.
- **Google Play** registration in India is the same **$25 USD** (billed in INR at payment, plus applicable GST). **Apple Developer** is **$99/year** globally.
- If/when in-app billing arrives (V2), India's regulatory regime allows third-party billing on Play at a reduced commission, and **Razorpay** is a strong India-native processor option — relevant only at the billing stage.

---

## 16. Sources & verification

Pricing and plan details change often. The figures in this document were verified mid-2026 against the providers' own pricing pages — re-check these before committing budget:

- Supabase pricing — `supabase.com/pricing`
- Neon pricing — `neon.com/pricing`
- AWS (RDS/S3/CloudFront/ElastiCache/ECS/SES/OpenSearch) pricing — `aws.amazon.com/pricing`
- Redis Cloud — `redis.io/cloud` · Upstash — `upstash.com/pricing` · Valkey — `valkey.io`
- BullMQ production/Redis requirements — `docs.bullmq.io/guide/going-to-production`
- Apple Developer Program — `developer.apple.com/programs` · Google Play Console — `play.google.com/console`
- Expo / EAS pricing — `expo.dev/pricing`
- Sentry pricing — `sentry.io/pricing` · startup program — `sentry.io/for/startups`
- GitHub Actions pricing — `github.com/pricing`
- Stripe — `stripe.com/pricing` · Paddle — `paddle.com` · Razorpay — `razorpay.com/pricing`

> **Caveat:** treat every dollar figure as indicative. Usage-based services (databases, Redis, compute, storage, error monitoring) bill on consumption, so your actual cost depends on traffic, data volume, and configuration. Confirm against the live pricing pages above and model your expected usage before committing.

---

*End of technology stack & procurement guide. Pairs with `Hatch_Architecture.md` (system design) and `Hatch_Development_Plan.md` (build sequence).*
