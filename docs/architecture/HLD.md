# Hatch — High-Level Design

Status: current as of 12 October 2026. Describes the system **as built and as exercised by the dev stack** ([dev-stack runbook](../DEVELOPMENT.md#full-local-stack)). Where the design relies on something that has not been proven, it says so. Companion documents: [LLD](LLD.md) (component-level design), [PRD](../PRD.md) (product scope), [QUALITY](../QUALITY.md) (release gates), [audit](../audit/AUDIT-2026-10.md).

## 1. Purpose and scope

Hatch is a mobile-first professional network: profiles and a social graph, a feed of posts/blogs/portfolio "works", communities, events, a jobs marketplace with a lightweight ATS, direct messaging, and **proof-of-work verification** (an AI-assisted pipeline that scores a user's claimed work against evidence). Clients: a React web app and an Expo (React Native) app, both talking to one API.

This document covers the runtime architecture, the non-functional design (scalability, reliability, security, observability), the deployment topology and how the development stack mirrors it. It does not specify screens or product rules.

## 2. Design principles

1. **Modular monolith, split by role not by domain.** One codebase and one image; `PROCESS_ROLE=api|worker|all` selects what a process does. HTTP load and queue backlog scale independently without paying for a service mesh.
2. **State lives in three durable places only:** PostgreSQL (truth), object storage (blobs), and the queue Redis (in-flight work). The cache Redis is disposable by design.
3. **Every side effect is derived from a committed fact.** Writes commit domain rows and an outbox record in one transaction; consumers are replay-safe (receipts, guarded writes, or leases). Redis may lose data; SQL may not.
4. **Fail fast, degrade deliberately.** Every dependency call has a deadline; each dependency has a stated failure policy (§7.3). A slow dependency must never become a hung request.
5. **One image, one config contract.** Environment is validated at boot (Zod); unsafe production combinations refuse to start.
6. **The dev stack is the production topology at small scale**, not a different system.

## 3. System context

```mermaid
flowchart LR
  subgraph Clients
    Web[Web SPA<br/>React + Vite]
    Mob[Mobile app<br/>Expo / RN]
  end
  Edge[Edge / LB<br/>ALB + CloudFront in prod<br/>nginx in dev]
  subgraph Compute[Stateless compute]
    API[api replicas<br/>HTTP + Socket.IO]
    WRK[worker replicas<br/>BullMQ consumers + scheduler]
    AI[AI sidecar<br/>FastAPI, private]
  end
  subgraph Data[State]
    PGB[Connection pooler<br/>PgBouncer (dev) / direct RDS with Prisma pool cap]
    PG[(PostgreSQL 16<br/>+ pgvector)]
    RC[(Redis — cache<br/>LRU, disposable)]
    RQ[(Redis — queue<br/>AOF, noeviction)]
    S3[(Object storage<br/>S3 / MinIO)]
  end
  Ext[External: Groq LLM, Pinecone embeddings,<br/>GitHub/Medium/Dribbble, SMTP, FCM, Google Sign-In]

  Web -->|HTTPS /api, WSS /socket.io| Edge
  Mob -->|HTTPS /api, WSS /socket.io| Edge
  Edge --> API
  API --> PGB --> PG
  WRK --> PGB
  API --> RC
  API --> RQ
  WRK --> RQ
  WRK --> RC
  API -. presign .-> S3
  Web -. direct PUT/GET .-> S3
  Mob -. direct PUT/GET .-> S3
  WRK --> AI --> Ext
  WRK --> Ext
  API --> Ext
```

Trust boundaries: (1) internet ↔ edge, (2) edge ↔ application network, (3) application ↔ data stores, (4) application ↔ third-party providers. The AI sidecar and the metrics port are reachable only on the private network; the sidecar additionally requires a shared service token.

## 4. Logical architecture

| Layer | Responsibility | Technology |
|---|---|---|
| Clients | Rendering, local state, optimistic UI, session handling | React 19 + TanStack Query; Expo Router; shared `@hatch/api` client/hooks |
| Edge | TLS, routing, coarse rate limit, static assets, WebSocket upgrade, request id | ALB + CloudFront (prod); nginx (dev) |
| API | AuthN/Z, validation, domain logic, synchronous reads/writes, realtime gateway | NestJS 11, Zod, Prisma, Socket.IO (+ Redis adapter) |
| Workers | Async effects: fan-out, counters, search/vector indexing, résumé parse, verification, push, exports, link previews, scheduled jobs | BullMQ consumers in the same image |
| AI sidecar | LLM calls, repo/document extraction, embeddings — stateless, no DB | FastAPI + Groq + Pinecone Inference |
| Data | System of record, search projection, vectors, outbox, receipts | PostgreSQL 16 + pgvector |
| Cache | Hot reads, rate-limit counters, presence, unread badges | Redis (LRU) |
| Queue | Durable job transport, delayed jobs, repeatable schedules | Redis (AOF, `noeviction`) via BullMQ |
| Storage | Media, résumés, exports, backups | S3 (CloudFront OAC in prod) / MinIO |

### 4.1 Process roles

| Role | Serves | Runs consumers | Scales on |
|---|---|---|---|
| `api` | HTTP + WebSocket | no | request rate / p95 latency / WS connections |
| `worker` | health + metrics only | yes (15 queues) | queue depth / age |
| `all` | both | yes | dev, CI, Testcontainers only |

A separate one-shot `migrate` task applies SQL migrations before any replica starts (ECS task family in prod; `migrate` service in the dev stack).

## 5. Key flows

### 5.1 Read path (e.g. home feed)
Client → edge → any `api` replica → auth guard (JWT + `user_sessions` lookup) → onboarding guard → rate-limit interceptor (cache Redis) → controller → service → Prisma through the pooler → JSON. No state is held in the replica, so any replica serves any request.

### 5.2 Write path with asynchronous effects
```mermaid
sequenceDiagram
  participant C as Client
  participant A as api replica
  participant D as PostgreSQL
  participant Q as Queue Redis
  participant X as DispatcherWorker
  participant W as Consumer worker
  C->>A: POST /posts (Idempotency-Key)
  A->>D: BEGIN; insert post; insert outbox row; COMMIT
  A-->>C: 201 (latency excludes all side effects)
  A->>D: claim outbox row (FOR UPDATE SKIP LOCKED)
  A->>Q: add job (jobId = event_id → de-duplicated)
  A->>D: mark delivered
  Note over A,D: a 1 s relay in every process re-drives rows<br/>whose delivery failed
  Q->>X: domain-events
  X->>Q: fan out to per-consumer queues (routing table)
  Q->>W: activity-log, search-indexer, notifications, counters…
  W->>D: effect + receipt / guarded write
```
Delivery is **at-least-once**; correctness comes from idempotent consumers (LLD §6), not from exactly-once transport.

### 5.3 Media upload
`POST /media/presign` returns a signed PUT URL → the client uploads **directly** to object storage (the API never proxies bytes) → `POST /media/:id/complete` re-validates type and size with a `HEAD` before the asset becomes usable. Storage outages surface as a retryable 503 and the asset stays `pending`.

### 5.4 Realtime
Socket.IO, WebSocket transport only. A socket joins `user:{id}` at handshake (token verified, session id recorded); conversation rooms are joined only after a membership check. The Redis adapter makes `emit` cluster-wide, so replicas are interchangeable and **no sticky sessions are required**. Logout, session revoke and account deletion disconnect the user's sockets across all replicas.

### 5.5 Work verification (the expensive path)
`work.submitted` → verification worker creates a `processing` row and the `requested` event atomically → worker calls the AI sidecar (classify → analyse → score skills; 3 LLM calls) → guarded terminal write → `work.published` or a visible `failed/unverifiable` state. Bounded by a per-user daily rate class, a per-call token cap and token-usage telemetry.

## 6. Scalability design

### 6.1 Scaling axes

| Component | Scale-out unit | Coordination | First limit | Mitigation / next step |
|---|---|---|---|---|
| `api` | replica (stateless) | none; Redis adapter for WS | CPU on ranked feeds | add replicas; cache ranked pools ([DECISIONS](../DECISIONS.md#open-decisions)) |
| `worker` | replica; per-queue `concurrency` | BullMQ locks; outbox `SKIP LOCKED` | queue age on `verification` (LLM-bound, concurrency 2) and `search-indexer` | raise concurrency, add replicas, split hot queues to dedicated worker services |
| PostgreSQL | vertical + read replicas (not yet used) | — | connections → mitigated by pooler; then feed visibility predicate (`EXISTS` on connections) | pooler, covering indexes, read replica for feeds/search, denormalised follower sets |
| Cache Redis | instance size / cluster | — | memory (LRU evicts safely) | none needed; it is disposable |
| Queue Redis | single primary + AOF | — | memory under `noeviction`; job payload size | managed Redis with persistence; shard by queue group if needed |
| Object storage | effectively unbounded | — | — | CDN in front |
| AI sidecar | replica (stateless) | — | provider rate limits / cost, not CPU | per-user caps, content-hash result cache |

### 6.2 Capacity model (derived from measurements, not guesses)
Measured on one developer laptop with the whole stack co-located (so these are **lower bounds per core**, dominated by the load generator and Docker sharing the CPU). Host-run API, single endpoint: home feed p50 16–23 ms and ~110 rps at concurrency 10; `/works/feed` p50 40 ms (~23 rps/core) because it scores a 500-row pool per request. Through the full containerised path (edge → 2 api at 1 CPU → PgBouncer → Postgres), a mixed 6-endpoint load of 10 VUs gave **median 82 ms, p95 332 ms, 0 % errors** — above the 300 ms target on this hardware, so the target is *unconfirmed*, not met or missed. The rule of thumb used for sizing: **one api replica ≈ 100 sustained feed rps; add replicas until Postgres CPU, not API CPU, saturates.** Ranked feeds are the first CPU limit; the visibility predicate is the first database limit.

### 6.3 Known ceilings and what removes them
| Ceiling | Why | Removal |
|---|---|---|
| Outbox relay ≈ 25 events/s **per process** from the 1 s timer (one row per transaction) | simple `LIMIT 1` loop | batch claim (`LIMIT n`), or LISTEN/NOTIFY wake-ups; the immediate `deliver(id)` after commit already covers the hot path |
| `domain_event_outbox` growth | delivered rows used to be kept forever (3 079 rows after a day of test traffic) | **fixed**: daily retention sweep, 7-day window, batched (LLD §6.5) |
| Feed pool scoring per request | O(pool size) per call | per-(viewer, scope) ranked-id cache, 30–60 s |
| Single queue-Redis primary | BullMQ uses one connection target | managed HA Redis; accept brief enqueue stalls (the outbox absorbs them) |
| WebSocket fan-out per `emit` | one Redis PUBLISH per room emit | acceptable to ~10⁴ concurrent sockets per replica set; shard rooms beyond |

### 6.4 Statelessness checklist (verified)
No in-process session or cache that affects correctness; rate limits and presence are in Redis; WS rooms are adapter-backed; scheduled jobs are BullMQ repeatables (one execution regardless of replica count); outbox claiming is `SKIP LOCKED`; ids are UUIDv7 generated app-side.

## 7. Reliability design

### 7.1 Targets (proposed SLOs; not yet contractually measured)
| Signal | Target |
|---|---|
| API availability (non-5xx, excluding 503 by dependency outage) | 99.9 % monthly |
| Read latency p95 | ≤ 300 ms at the edge |
| Write latency p95 | ≤ 500 ms |
| Async effect freshness (outbox → consumer) | p95 ≤ 5 s; alert when queue age > 60 s |
| RPO (acknowledged data) | ≤ 5 min with PITR; 0 for committed rows on a healthy primary |
| RTO (single-AZ loss) | ≤ 30 min (managed failover; unproven) |

### 7.2 Mechanisms
| Concern | Mechanism |
|---|---|
| No lost side effects | transactional outbox + at-least-once consumers with receipts / guarded writes / leased claims |
| Safe retries | `Idempotency-Key` records in SQL; edge only retries idempotent methods on another replica |
| Worker death | lease + completion marker (recovered a SIGKILLed worker after ≈ 60 s in a drill); BullMQ stalled-job recovery |
| Graceful deploys | `enableShutdownHooks`, 35 s stop grace (ECS stopTimeout 30 s), circuit-breaker rollback, migrate-before-deploy |
| Overload protection | per-user rate classes, edge per-IP limit, BullMQ concurrency caps, pooler `max_client_conn`, bounded payloads (1 MB JSON) |
| Poison events | 3 attempts with exponential backoff → DLQ capture → alert on failed-job increase |
| Data safety | PITR (managed), logical dump + restore drill in the dev stack, object versioning in prod |

### 7.3 Dependency failure policy (verified by `chaos` drills on the dev stack)
| Dependency down | Behaviour | Verified result |
|---|---|---|
| One `api` replica | edge retries on another replica; in-flight requests on the dead one fail | 99.6 % success, 0 downtime |
| One `worker` replica | other replica consumes; lease expiry re-drives in-flight job | 100 % success |
| Cache Redis | rate limiter fails **open** (credential routes fail **closed** 503); caches miss | 100 % success |
| Queue Redis | writes still succeed (events held in the SQL outbox, ~3 s enqueue deadline); `/ready` 503 | 100 % success, events delivered after recovery |
| PostgreSQL | reads/writes return **503 within the pooler wait bound** (not hangs); sessions are not invalidated (503 ≠ 401) | 503 at ~40/s, 0 hard failures; recovered 1–2 s after the DB returned |
| Object storage | upload completion returns retryable 503; feeds unaffected | 100 % success on read/write path |
| AI sidecar | verification ends `failed/sidecar_unavailable`, retryable; everything else unaffected | 100 % success |
| Groq / providers | per-call deadline, corrective retry once, terminal state visible to the user | covered by worker tests |

## 8. Security design

| Area | Design |
|---|---|
| Authentication | Local HS256 JWT (Web Crypto), 7-day **sliding** session bound to a server-side `user_sessions` row (revocable, enforced per request **and on live sockets**); email+OTP signup; Google ID-token exchange; 5 attempts/15 min per IP **and** per account on credential routes |
| Authorization | Object-level checks in services; one shared visibility predicate for post reads **and** engagement writes; block-aware profile/DM/connection paths; moderation roles per community/company |
| Transport | TLS at edge; HSTS/nosniff/frame/CSP headers (helmet on API, nginx on web); CORS allowlist, wildcard refused in production |
| Input | Zod at every boundary, 1 MB JSON cap, upload type/size re-validated after direct upload |
| Outbound | SSRF guard with connect-time DNS validation, redirect re-validation, byte/time caps; AI sidecar behind a service token |
| Secrets | env/Secrets Manager only; config schema refuses dev defaults, the load-test auth bypass and local endpoints in production |
| Data lifecycle | soft delete → 30-day grace → purge job; export job; session purge on deletion |
| Supply chain | lockfile-pinned images; dependency audit tracked in QUALITY (build-tooling highs only) |

Sessions last 7 days and slide (D3); profile privacy audiences are enforced on profile, timeline and search (D8). Residual risks are tracked, not hidden: private-community preview, feeds follow each post's own visibility rather than the author's profile audience, media is not malware-scanned — see [DECISIONS](../DECISIONS.md#open-decisions).

## 9. Observability design

The app still emits every signal below (metrics, traces, logs); what is gone is the local consumer stack (Prometheus, Alertmanager, Tempo, Grafana and the dashboards/alert rules in `infra/observability/`), removed on 25 Oct 2026 along with other dormant tooling (git tag `tooling-cleanup-2026-10-25`). Point an external OTEL collector or scraper at the app (`/metrics` on `METRICS_PORT`, `OTEL_EXPORTER_OTLP_ENDPOINT`) to consume them again.

| Signal | Source | Consumer |
|---|---|---|
| RED metrics per route class | `http_request_duration_seconds` | Grafana "API RED", alerts on error rate / latency |
| Queue health | `queue_jobs{state}` per queue, counter drift gauge | "Queues" dashboard; alerts at waiting > 1 000 / > 10 000, failed increase |
| Realtime | `ws_connections` | "Realtime" dashboard, alert near capacity |
| Runtime | Node event-loop lag, heap | alert on p99 lag > 200 ms |
| Database / Redis | postgres_exporter, redis_exporter (dev stack), CloudWatch (RDS metrics) in prod | "DB & drift" dashboard |
| Traces | OpenTelemetry → OTLP → Tempo/ADOT | Grafana Explore; `X-Request-Id` correlates edge ↔ API logs |
| Logs | Pino JSON (auth headers redacted), edge JSON access log | `docker compose logs` / CloudWatch |
| LLM spend | `hatch.llm.usage` lines (tokens, latency, finish reason) | cost model input |

## 10. Deployment topology

| Concern | Production (design; the Terraform is archived under the git tag `aws-infra-archive-2026-10-25`) | Dev stack (`infra/docker`) |
|---|---|---|
| Edge | CloudFront (custom domain, WAF) → ALB over HTTPS; the ALB answers 403 to requests without CloudFront's `X-Origin-Verify` header | nginx `edge` (DNS-based round-robin, WS upgrade) |
| `api` / `worker` | ECS Fargate services, autoscaling, circuit-breaker | compose services, `--scale`, healthchecks, read-only rootfs, no-new-privileges |
| `migrate` | one-off ECS task before deploy | `migrate` job, `service_completed_successfully` gate |
| DB | RDS PostgreSQL 16 (pooled-by-Prisma + direct URLs) | pgvector Postgres + PgBouncer (pooled + direct URLs) |
| Cache / queue | ElastiCache ×2 | Redis ×2 (LRU vs AOF/noeviction) |
| Storage | S3 + CloudFront OAC | MinIO, public-read bucket |
| AI | ECS service, Cloud Map DNS | compose service |
| Secrets | Secrets Manager | env defaults (dev-only values) |
| Observability | Prometheus/Grafana/Tempo or managed (designed; the local stack is archived, tag `tooling-cleanup-2026-10-25`) | point an external collector at the app; local dashboards removed |
| Deploy | (designed; the Terraform is archived) CodePipeline: CI batch → approval → `:<sha>` images, migrate → api+worker+ai, then web (`modules/cicd`) | `stack up` builds the same Dockerfile |
| Email | SES (DKIM, custom MAIL FROM) over SMTP | MailHog |

Intentional differences: single AZ, no TLS in dev, MinIO instead of S3 (so `NODE_ENV=staging`, not `production`, because production refuses a custom S3 endpoint), no WAF/CDN.

## 11. Architecture decisions and trade-offs
| Decision | Why | Cost |
|---|---|---|
| Modular monolith, role-split | one deploy unit, shared types, cheap local stack | blast radius is the whole codebase; needs discipline on module boundaries |
| Transactional outbox over direct publish | no dual-write loss | extra table + relay; needs retention and batch relay (§6.3) |
| At-least-once + idempotent consumers | simplest honest guarantee | every consumer needs a replay story |
| Two Redis instances | cache can be flushed/evicted without touching jobs | two things to operate |
| Direct-to-storage uploads | API bandwidth stays flat | needs completion validation and public-host correctness |
| JWT + server-side session | stateless verify path + revocation | one indexed lookup per request |
| Postgres for vectors (pgvector) | joins feed filters with similarity | not a dedicated vector engine; fine at current scale |

## 12. Risks and open items
1. Single queue-Redis primary (HA is a managed-service decision, not code).
2. No read replica or cache layer for ranked feeds yet; measured need is modest.
3. Outbox batch relay not implemented (§6.3); retention is implemented.
4. **Media is not malware-scanned or re-encoded** (the post-processing worker is a stub) — required before serving user uploads to other users in production.
5. Provider dependence (Groq, Pinecone): degraded modes exist, but no second provider.
6. The production topology is infrastructure **source**. Staging has applied it since 15 Oct 2026; production has not, and neither environment has been drilled (backup/restore, regional failover, load/soak at target scale).
