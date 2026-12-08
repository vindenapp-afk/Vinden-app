# Hatch — Low-Level Design

Status: 11 October 2026. Component-level design of the backend and its runtime contracts. Read [HLD](HLD.md) first for topology and non-functional goals. Everything here is traceable to code; file paths are given so a statement can be checked.

## 0. Clients, shared code and domain modules

| Layer | Source | Responsibilities |
|---|---|---|
| Browser routes/screens | `apps/web/src/App.jsx`, `apps/web/src/features/` | React Router, lazy screens, Radix UI, responsive desktop shell |
| Expo routes/screens | `apps/mobile/app/`, `apps/mobile/src/features/` | Expo Router, native lifecycle, permissions, platform-specific screens |
| Auth state | each client's `src/state/AuthProvider` | session bootstrap, sliding-token storage, route decision, expiry/offline handling, account isolation |
| Shared networking | `packages/api-client/src/client.ts` | bearer tokens, cancellation/deadlines, operation keys, upload requests, `onSessionRenewed` |
| Shared data hooks | `packages/api-client/src/*.hooks.ts` | TanStack Query keys, pagination, response mapping, mutation invalidation |
| Native UI | `apps/mobile/src/ui/`, `apps/mobile/src/components/` | restyle theme and primitives, native components, exported SVG paths |
| Browser UI | `apps/web/src/components/` | web components; generated subset of the same reference SVG paths |

The fetch client takes token access by injection rather than owning storage (web: localStorage; native: SecureStore). Session scopes abort stale requests and stop a response from a former account updating current state. Fonts are bundled Inter fallbacks; licensed Graphik is not supplied, so exact design alignment cannot be inferred from font aliases or token checks.

| Domain | Main responsibility |
|---|---|
| Identity / onboarding / profile / connections / settings | accounts, sessions, onboarding, profile and social graph, preferences and lifecycle |
| Content / feed / search / works / verification | publishing, engagement, retrieval, work evidence and verification |
| Communities / events | membership, roles, moderation, community activity, hosting and capacity |
| Jobs / company | opportunities, applications, résumé parsing, recruiting and interviews |
| Messaging / realtime / notifications | conversation access, message persistence, sockets, delivery, unread state |
| Media / health / canary | upload lifecycle, operational probes, diagnostics |

Domain services must perform object-level ownership and membership checks themselves; the global guards authenticate but do not authorise resources. Cross-module imports should go through the module's public barrel; the remaining deep imports, the one module cycle and the domain code still in `lib/` are listed in [ARCHITECTURE.md](ARCHITECTURE.md) with the cleanup order.

Data families (authoritative schema: `services/api/prisma/schema.prisma`, 80 models, plus `migrations/`): account/social (users, sessions, role profiles, preferences, connections/blocks) · content/evidence (posts, blogs, portfolios, media, reactions/comments/saves/reposts, vouches, verification results/skills) · groups (communities, members, invites, moderation, events, attendees, waitlists) · recruiting (companies, jobs, preferences, applications, résumés, interviews) · communications (conversations, participants, messages, notifications, devices) · operational (domain outbox, idempotency records, consumer receipts, dead-letter records, search/vector projections). pgvector holds job/candidate vectors; Pinecone Inference only produces embeddings and is not the vector store.

External services: the private FastAPI sidecar (`X-Service-Token`, stateless, no DB) for résumé/verification/embedding; Groq, Pinecone Inference, GitHub/Medium/Dribbble/Google metadata as configured; SMTP and FCM for delivery. Swagger is generated at `/api/docs` outside production.

## 1. Repository and runtime layout

```
services/api/
  src/main.ts                    bootstrap: helmet, 1 MB JSON, /api/v1 prefix, CORS allowlist, shutdown hooks,
                                 Swagger (non-prod), private /metrics server on METRICS_PORT
  src/app.module.ts              global guards + interceptors (order matters), module graph
  src/common/{guards,interceptors,filters,decorators}
  src/infra/                     technical plumbing: config, db, redis, queue, events, storage, auth, mail, metrics,
                                 realtime, http
  src/domain/                    business rules shared by modules and workers (verification, assessment, github,
                                 evidence, content, community, work, ...)
  src/modules/<domain>/          controllers, services, Zod schemas, per-module specs
  src/workers/                   BullMQ consumers (+ modules/profile/activity-log.worker.ts)
  prisma/                        schema.prisma (80 models), migrations/ (28 applied)
services/ai/                     FastAPI sidecar (Python 3.12)
services/sandbox-runner/         sandbox prototype (compose profile `sandbox`)
apps/web/ (web)   apps/mobile/ (Expo, UI kit in src/ui)   packages/api-client (shared client + hooks)
infra/{docker,edge,observability,terraform}   scripts/stack/stack.mjs
```

## 2. Request pipeline (HTTP)

Order is fixed in `app.module.ts` and is part of the security design:

| # | Stage | Component | Notes |
|---|---|---|---|
| 1 | Request id + redacted logging | `RequestIdMiddleware`, `nestjs-pino` | `Authorization`, cookies redacted; edge `X-Request-Id` is propagated |
| 2 | Authentication | `SessionAuthGuard` (`common/guards/auth.guard.ts`) | `@Public()` bypass; verifies HS256 JWT, loads `user_sessions` row, rejects revoked/expired; loads user + `accountStatus` |
| 3 | Onboarding gate | `OnboardingGuard` | blocks users who have not finished onboarding unless the route opts out with `@SkipOnboardingCheck()` / `@Public()` (e.g. `/auth/me`, onboarding routes) |
| 4 | Rate limit | `RateLimitInterceptor` + `SlidingWindowRateLimiter` | Redis ZSET pipeline; class from `@RateLimit()`; key = user id, else IP; `auth` class also keys per-email |
| 5 | Idempotency | `IdempotencyInterceptor` + SQL `IdempotencyStore` | only when `Idempotency-Key` present on non-GET; scoped to user+method+URL; fingerprint of body |
| 6 | Metrics | `MetricsInterceptor` | RED histogram per route class |
| 7 | Validation | `ZodValidationPipe` | DTOs generated from Zod; 422 with issue list |
| 8 | Handler → service → Prisma | domain module | ownership/visibility enforced here |
| 9 | Error mapping | `HttpExceptionFilter` | RFC 7807-style problem JSON, `type: https://api.hatch.app/errors/<code>`, `request_id` echoed |

### 2.1 Failure classification (important, easy to get wrong)
| Condition | HTTP | Why |
|---|---|---|
| Missing/invalid/expired/revoked token | 401 | credential problem |
| Database or pool unreachable (`PrismaClientInitializationError`, P1000/1001/1002/1008/1017/2024, ECONN*) | **503** | `infra/db/infrastructure-error.ts`. A 401 here made clients drop valid sessions |
| Cache Redis unreachable | pass (open) / **503** on credential routes | limiter policy, §7.2 |
| Validation | 422 | Zod |
| Resource not visible to caller | **404** (not 403) | does not confirm existence |
| Rate limit | 429 + `Retry-After` | |
| Storage unreachable on upload completion | **503** | asset stays `pending`, retryable |

## 3. Authentication and sessions (`infra/auth`, `modules/identity`)

- **Token**: HS256 JWT via Web Crypto (`token.util.ts`), claims `sub, uid, email, jti, iat, exp`. `jti` is the `user_sessions.id`.
- **Lifetime**: `SESSION_TTL_DAYS` (default 7). `AuthTokenService.renewIfDue` slides the session: with < 25 % of the lifetime left, an authenticated **HTTP** request extends `user_sessions.expires_at` (guarded `UPDATE … WHERE revoked_at IS NULL AND expires_at < new`) and returns a fresh JWT for the same `jti` in `X-Session-Token`; clients replace the stored token in place. Not done on the WebSocket path (no way to deliver the token).
- **Verification** (`AuthTokenService.verify`): signature → `user_sessions` row exists, `userId` matches `uid`, `revokedAt` null, `expiresAt` future. One indexed PK lookup per request.
- **Issuance**: `LocalAuthService.login` (admin bootstrap), `EmailAuthService` (register → OTP → verify; reset invalidates all sessions), `GoogleAuthService` (JWKS-verified ID token → upsert `google_<sub>`).
- **Revocation**: `POST /auth/logout`, `DELETE /auth/sessions/:id`, reset/deletion. Revocation also calls `RealtimeEmitter.disconnectUser(userId, sessionId)` so live sockets die with the session.
- **Limits**: 5 attempts / 15 min per IP and per normalised email on credential routes.
- **Load-test bypass**: `loadtest:<clerk_id>` bearer accepted only when `LOAD_TEST_AUTH_BYPASS=true`; config refuses it under `NODE_ENV=production`.

## 4. Data layer

### 4.1 Conventions
UUIDv7 primary keys generated in the app (`infra/db/id.helper.ts`) → time-ordered, index-friendly; `timestamptz` everywhere; soft delete via `deletedAt` on user content; denormalised counters are *derived* and reconciled nightly (`counter.reconcile`).

### 4.2 Connection model
Apps use `DATABASE_URL` (pooled, `pgbouncer=true&connection_limit=10&pool_timeout=5&connect_timeout=5`); migrations use `DIRECT_DATABASE_URL`. PgBouncer is transaction-mode with bounded waits (`query_wait_timeout=3 s`, `server_connect_timeout=3 s`, `query_timeout=30 s`) — without bounds a database outage becomes minutes of hung requests.

### 4.3 Operational tables
| Table | Purpose | Key properties |
|---|---|---|
| `domain_event_outbox` | transactional outbox | PK `id`=event id (text, ≤300), `event jsonb`, `delivered_at`; index `(delivered_at, created_at)`; **retention sweep** deletes delivered rows > 7 days (daily 04:00, batches of 5 000) |
| `event_consumer_receipts` | consumer idempotency | PK `(consumer, event_id)`; inserted in the same transaction as the effect |
| `idempotency_records` | HTTP operation keys | state `reserved/completed/uncertain`, request fingerprint, stored response |
| `user_sessions` | revocable sessions | `expiresAt`, `revokedAt` |
| `search_documents` | search projection | FTS body per entity, rebuilt by `search-indexer` |
| job/candidate vectors | `vector(1024)` | model recorded per row; swap ⇒ re-embed |

### 4.4 Visibility predicate (`domain/content/visibility.ts`)
`postVisibilityPredicate(viewer, authorCol, visibilityCol, communityCol)` is the single SQL fragment for "can viewer see this post": author ∨ `visibility='everyone'` ∨ (connections ∧ accepted edge) ∨ community member, minus blocks. It is used by **feeds, search, `GET /posts/:id` and engagement writes** (`EngagementService.requirePost`). Anything that returns or mutates a post by id must go through it.

## 5. Domain events

```ts
interface DomainEvent<T> { event_id; type; occurred_at; actor_id: string|null; entity_type; entity_id; payload: T }
```
- Created by `createDomainEvent(type, entityType, entityId, actorId, payload)`.
- **Recorded** with `dispatcher.record(tx, event)` inside the domain transaction, **delivered** with `dispatcher.emit(event)` after commit. `record` is `ON CONFLICT DO NOTHING`, so the `record`+`emit` pair is safe to repeat.
- **Relay**: `EventOutbox.deliver` claims one undelivered row `FOR UPDATE SKIP LOCKED`, `queue.add(type, event, {jobId: event_id})` under a 3 s deadline, then stamps `delivered_at`. A timer in every process calls `flush()` each second (≤ 25 rows per tick). Failure is logged and retried by the next tick — a Redis outage can delay but not lose events.
- **Routing**: `DispatcherWorker` (queue `domain-events`) holds a static `Map<eventType, queue[]>` and `queue.add`s a copy to each target queue. An event type absent from the map is **silently dropped** — adding an event requires adding its route (covered by review, not by a test; see §10).

## 6. Consumers and delivery guarantees

### 6.1 Queue → worker → guarantee

| Queue | Worker | Concurrency | Replay safety mechanism |
|---|---|---|---|
| `domain-events` | DispatcherWorker | 1 | fan-out is `add` with deterministic ids per target |
| `activity-log` | ActivityLogWorker | 1 | SQL receipt in same tx |
| `analytics` | AnalyticsRollupWorker | 5 | SQL receipt + atomic `ON CONFLICT … +1` |
| `post-counters` | PostCountersWorker | 5 | SQL receipt in same tx |
| `notifications` | NotificationFanOutWorker | n | per-recipient SQL receipt; partial fan-out resumes |
| `search-indexer` | SearchIndexerWorker | 5 | pure re-read + upsert/delete of a projection |
| `ats` | AtsScoringWorker | 5 | deterministic function of current rows → idempotent update |
| `resume-parse` | ResumeParseWorker | 3 | supersession + `status='processing'` guards |
| `verification` | VerificationWorker | 2 | `WHERE status='processing' AND source_ref=…` terminal write; row + `requested` event in one tx |
| `match-index` | MatchIndexWorker | 3 | rebuild/upsert of derived vectors |
| `push` | PushWorker | 5 | lease + post-effect marker (at-least-once; collapse key 30 s) |
| `exports` | ExportWorker | 1 | lease + post-effect marker |
| `link-preview` | LinkPreviewWorker | 3 | guarded fetch; terminal-silent |
| `media-postprocessing` | MediaPostProcWorker | 2 | **stub** — logs only; no thumbnailing, dimension extraction or malware scan yet (see §10 known gaps) |
| `scheduler` | SchedulerWorker | 1 | delayed + repeatable jobs; delegates are WHERE-guarded |

### 6.2 `IdempotentEventHandler` (queue/idempotent-handler.ts)
```
process(job, token):
  if exists(processed:{consumer}:{event_id})        → return                (completed)
  if !SET lease:{consumer}:{event_id} NX PX 60000   → job.moveToDelayed(remaining TTL + 0.5 s); throw DelayedError
  renew lease every 20 s (Lua, owner-checked) until 10 min; try handle(); SET processed … EX 7d; finally release (owner-checked)
```
A worker that dies leaves only a lease that expires by itself; the redelivered job defers until then and runs. Drill result: a SIGKILLed worker's event completed on another worker after ≈ 62 s. The marker key is unchanged from the previous implementation, so markers written before the upgrade keep suppressing.

### 6.3 Retries and dead letters
`defaultJobOptions: attempts 3, backoff exponential 2 s`; `removeOnComplete {age: 3600}`, `removeOnFail {age: 7 d, count: 5000}`; `DlqService` listens on 15 queues, captures a job once it is in the failed set (last attempt, or failed early with `UnrecoverableError`) and drives the failed-job alert. Each worker replica runs its own listener, so with N worker replicas a final failure is captured N times.

**Verification queue.** Backoff type `verification` (registered by `VerificationWorker`): exponential from 2 s, stretched to the provider's `Retry-After` on a 429 (cap 60 s). Sidecar failures follow `domain/verification/sidecar-failures.ts`: `llm_auth_failed`, `llm_model_unavailable` and `llm_request_rejected` are recorded on the run and thrown as `UnrecoverableError` (1 attempt); `llm_invalid_output` gets 2 attempts; everything else 3, and the last reason is recorded. The sidecar's SDK clients make one attempt per call, so attempts do not multiply. `scripts/requeue-provider-failures.ts` (library `domain/verification/provider-recovery.ts`) requeues configuration failures after a fix: guarded `failed → processing` plus the outbox `requested` event in one transaction, dry run by default.

### 6.4 Schedules (`SchedulerWorker`)
`counter.reconcile` 03:00 · `work-analytics.rollup` 03:30 · `outbox.retention` 04:00 · `account.purge_reconcile` hourly · delayed: scheduled posts, event lifecycle/reminders, 30-day account purge. Repeatables are registered with fixed `jobId`s, so N worker replicas register once.

### 6.4a Recovering from a queue-Redis loss
`scripts/replay-outbox.ts --since <t> --apply` (library: `infra/queue/outbox-replay.ts`) resets `delivered_at` for rows delivered in the window; the relay re-adds them under their original ids. Safe because job ids are deterministic and consumers are replay-safe (§6.1–6.2). Dry run by default.

### 6.5 Outbox retention
`DELETE … WHERE id IN (SELECT id … WHERE delivered_at IS NOT NULL AND delivered_at < now() - 7d ORDER BY delivered_at LIMIT 5000)` looped ≤ 40 batches; plan verified as an index scan on `(delivered_at, created_at)`; undelivered rows are never deleted. 7 days ≫ BullMQ's 1 h `removeOnComplete`, so a swept id cannot collide with a remembered job.

## 7. Caching, rate limiting, presence (cache Redis)

### 7.1 Keys
| Key | Use | TTL |
|---|---|---|
| `ratelimit:{class}:{userId|ip}` (+ `:account:{sha256(email)}`) | sliding-window ZSET | window |
| `presence:{userId}` | online flag, refreshed by 30 s heartbeat | 60 s |
| unread/badge counters | notification + conversation unread | rebuildable from SQL |
| `event:processed:*`, `event:lease:*` | consumer markers/leases | 7 d / 60 s |
| `push:collapse:{user}:{conv}` | one push per burst | 30 s |
| `member:cache:{conv}:{user}` | typing-membership cache | 60 s |

### 7.2 Limiter policy and client deadline
The cache client has `commandTimeout: 1500 ms`. `SlidingWindowRateLimiter.check` throws if **any** pipelined command returned an error tuple (ioredis resolves `exec()` with per-command errors instead of rejecting). `RateLimitInterceptor` then: non-auth routes **fail open**; `auth` routes **fail closed** (503); a 5 s circuit skips Redis entirely so only the first request after an outage pays the deadline; one log line / 10 s.

Classes: `default` 100/min · `auth` 5/15 min · `messaging` 30/min · `engagement` 240/min · `vouch` 10/day · `verification` 5/day.

## 8. Realtime (`modules/realtime`)

| Aspect | Design |
|---|---|
| Transport | Socket.IO, `websocket` only, path `/socket.io`, Redis adapter (pub/sub on cache Redis) |
| Handshake | `auth.token` → `verifySessionToken` → user row; rejects missing user, `pending_deletion|suspended|deleted`, not onboarded; stores `userId`, `clerkUserId`, `sessionId`; joins `user:{id}`; sets presence. Dependency errors emit `ERROR {code:'service_unavailable'}` (client retries) |
| Rooms | `user:{id}` (all server→client pushes), `conversation:{id}` (typing only; joined after `resolveAccess`) |
| Client→server | `ping`, `CONVERSATION_OPEN/CLOSE`, `NEW_MESSAGE_SUBMIT` (shares REST limiter key), `MESSAGES_DELIVERED`, `TYPING_START/STOP` (membership cached 60 s, 1 frame/2 s) |
| Server→client | `MESSAGE_NEW/UPDATED`, `CONVERSATION_NEW/UPDATED`, `NOTIFICATION_BADGE`, `UNREAD_COUNTS`, `TYPING`, `ERROR` |
| Eviction | `RealtimeEmitter.disconnectUser(userId, sessionId?)` (cluster-wide via `fetchSockets`), `evictFromConversation` on member removal |
| Client | connects only once signed in **and** onboarded (`route !== "onboarding"`), so the handshake is not rejected and the socket comes up when onboarding finishes; bounded retry (5×, 5–30 s backoff) after a server-initiated disconnect; heartbeat bound to the connection; refetch on reconnect |

## 9. Media and storage (`modules/media`, `infra/storage`)

State machine: `pending → ready | failed`. `presign` validates kind/type/size caps and returns a signed PUT for key `{kind}/{userId}/{assetId}.{ext}`; `complete` checks ownership, `HEAD`s the object, rejects and **deletes** a wrong content type or oversize object, and is idempotent for `ready`. `headObject` returns `null` only for a missing object and throws otherwise; the S3 client has 3 s connect / 15 s request deadlines and 2 attempts. Public URLs are derived from `storage_key` at read time (`getCdnUrl`), never from a stored URL.

## 10. Other designs worth knowing

- **Feed**: `GET /feed/home` keyset on `(created_at, id)` with a partial index `posts_feed_keyset_idx`; `limit` up to 50; visibility predicate per row. **Works feed**: recommended sort scores a 500-row pool in TypeScript (`scoreWork`) then diversifies; `newest`/`most_vouched` are SQL keysets.
- **Verification pipeline** (`domain/verification`, `workers/verification.worker.ts`): source selection (GitHub/Medium/Dribbble/Docs/PDF/PPTX) → AI sidecar (`classify` 8B → `analyze_*` 70B → `score_skills` 70B), `temperature=0`, JSON mode, `max_tokens` 2048, one corrective retry, usage logged per call. Terminal states `verified | failed | unverifiable`; publish gate threshold decides `work.published`.
- **Job matching**: lexical + vector similarity (pgvector); embeddings from Pinecone Inference via the sidecar; degraded to lexical when unset.
- **Search**: FTS over `search_documents`; post results re-authorised against live visibility at read time (projection can lag, authorisation cannot).
- **Config contract**: `infra/config/config.schema.ts` is the single source of truth; unsafe production combinations are boot failures (dev JWT secret, dev AI token, wildcard CORS, localhost SMTP/AI, missing CDN domain, custom S3 endpoint, load-test bypass).
- **Known gaps (honest list)**:
  1. `MediaPostProcWorker` is a stub: uploaded files are type/size-checked on `complete` but **not malware-scanned or re-encoded**; production needs an AV/thumbnail step (S3 event → scanner, or an in-worker ClamAV) before media is served to other users.
  2. The routing table silently drops unknown event types; a missing route is caught only by review. A boot-time assertion that every `DomainEventType` is either routed or explicitly listed as terminal would close it.
  3. Outbox relay claims one row per transaction (≈ 25 events/s/process steady state); batch claiming is the scale-up path.
  4. `push:collapse` and `member:cache` are intentional Redis-only shortcuts, not delivery claims.

## 11. Observability contract

| Metric | Type | Labels | Alert |
|---|---|---|---|
| `http_request_duration_seconds` | histogram | method, route class, status | error rate, p95 |
| `ws_connections` | gauge | — | > 4 500 |
| `queue_jobs` | gauge | queue, state | waiting > 1 000 / 10 000; failed increase |
| `counter_drift_corrections` | gauge | — | > 100 or absent |
| `nodejs_eventloop_lag_p99_seconds` | gauge | — | > 0.2 s |
| `llm_usage` log line | log | operation, model, prompt/completion/reasoning/answer tokens, latency, finish_reason | cost model input |
| `llm_provider_error` log line | log | reason, retryable, provider_config, provider_status, error_type, path | configuration errors: ERROR in staging/production |
| `llm_models` log line | log | status (ok / degraded / unknown), app_env, reason | degraded: ERROR in staging/production |

Trace context: OpenTelemetry auto-instrumentation → OTLP (`OTEL_EXPORTER_OTLP_ENDPOINT`); console exporter is opt-in.

## 12. Testing strategy (what existed)

**All automated suites below were removed on 25 Oct 2026** while the app's workflow is redesigned (git tag `tests-archive-2026-10-25`; the k6 load suite separately under `tests-archive-load-2026-10-25`). The table describes the repository as of 11 Oct 2026; none of these paths exist in the current tree. What remains: typecheck, lint, builds, `services/api/test` (provider failure handling, `npm test`), the ai-service pytest suite, the `@hatch/api` tests, the mobile contrast check, the release-bundle guards and the secret scan (see [DEVELOPMENT](../DEVELOPMENT.md#commands-and-verification)).

| Layer | Where (historical) | Count (11 Oct) |
|---|---|---|
| Unit (services, guards, interceptors, workers) | `services/api/src/**/*.spec.ts` | 1 048 (82 suites) |
| Integration (real Postgres/Redis via Testcontainers, incl. browser journeys) | `services/api/test/integration` | 22 suites, 200 tests |
| AI sidecar | `services/ai/tests` | 168 |
| Frontend component/hooks | `apps/web/src/**/*.test.jsx` | 137 |
| E2E smoke (real stack) | `apps/web/e2e/smoke.spec.js`, `scripts/stack/stack.mjs smoke` | 4 + 13 checks |
| Load | `services/api/test/load/*.js` (k6) | smoke, feed, write, messaging, works, ws-storm |
| Fault injection | `stack.mjs chaos <fault>` | 7 scenarios |
| Recovery | `stack.mjs restore-drill` | backup → restore → row-count parity |

## 13. Change checklist for engineers

1. New write path with a side effect → `record(tx, event)` in the transaction, `emit` after; add the route to `DispatcherWorker`.
2. New consumer → choose and document its replay mechanism (receipt / guarded write / lease); extend `IdempotentEventHandler` only if replay is safe.
3. New endpoint returning or mutating an object by id → ownership **and** `postVisibilityPredicate` (or the module's equivalent) before touching data; return 404 for not-visible.
4. New external call → deadline, failure policy, and a terminal user-visible state; never let a dependency error become a 401/400.
5. New env var → add to the Zod schema, the stack compose env and, if sensitive, the production refusal list.
