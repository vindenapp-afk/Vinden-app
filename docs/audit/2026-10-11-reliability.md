# Reliability — pre-effect Redis claims (QUALITY.md High blocker)

Date: 11 October 2026.

## Problem (VERIFIED by source and by the drill below)
`IdempotentEventHandler.process()` wrote `event:processed:<consumer>:<event_id>` (7-day TTL) **before** running the handler. A worker that died mid-handle (OOM, SIGKILL, deploy cut-off) left the key behind; BullMQ re-delivered the job; the retry saw the key and silently returned. The effect was lost permanently with no error, no DLQ entry and no metric.

## Scope (inventory of consumers)
| Consumer | Mechanism | Status |
|---|---|---|
| activity-log, analytics-rollup, notification-fan-out, post-counters | SQL receipt committed with the effect (`event_consumer_receipts`), `process()` overridden | already correct |
| ats-scoring, resume-parse, search-indexer | own `process()` overrides | not in scope of this change |
| **export, match-index, push, verification** | base-class Redis claim | **affected → fixed** |

Replay safety, checked per consumer: match-index (rebuild/upsert of derived state — safe); verification (`requested` handler's terminal write is guarded `WHERE status='processing' AND source_ref=…` — safe, at worst re-spends the LLM calls); export (a replay writes a second object and emits a second `export_ready` — duplicate, versus today's lost export plus a stuck `export:inflight` lock); push (a narrow duplicate window, versus a lost nudge — the durable notification row is unaffected).

## Fix (`backend/src/lib/queue/idempotent-handler.ts`)
At-least-once with duplicate suppression:
- **lease** `event:lease:*` (`SET NX PX 60000`), renewed every 20 s by the running worker, owner-checked on renew/release (Lua), lapses on its own when the worker dies; renewal stops after 10 min so a hung handler cannot park an event forever;
- **completion marker** `event:processed:*` written only after `handle()` succeeds — same key as before, so markers written by the old code keep suppressing (no mass replay on rollout);
- a delivery that finds a live lease is **deferred** with `job.moveToDelayed(now + remaining lease + 0.5 s)` + `DelayedError` (does not consume an attempt; the queues' 3 × 2 s exponential retry would otherwise exhaust long before a 60 s lease lapses).

## Verification
- 8 new unit tests (`idempotent-handler.spec.ts`): success marks after effect; duplicate dropped; failure leaves no marker and the retry runs; **dead-worker regression** (live lease → deferred ≥ 55 s, then runs after lapse); concurrent duplicate deferred then skipped; legacy marker honoured; foreign lease never deleted; no-token fallback.
- The Lua scripts were run against the real cache Redis (owner renew/release succeed, stranger renew/release are no-ops).
- **Crash drill against real Redis/BullMQ:** worker A (separate OS process) claims the event and is `SIGKILL`ed inside `handle()`; worker B starts: `handle() COMPLETED` after **62 s** (≈ lease expiry). Before the change B would have returned silently.
- Backend suite after the change: 984/986 then the 2 push-worker specs that pinned the old mechanism were updated to the new contract (3 tests; `src/workers` + `src/lib/queue` 95/95).

## Residual risk / follow-ups
- **At-least-once means duplicates are possible** for export/push (crash between effect and marker). Acceptable by the analysis above; a consumer that cannot tolerate it should use an SQL receipt like `post-counters`.
- Recovery time after a crash ≈ lease length (60 s) plus BullMQ's stalled-job interval; lower `LEASE_MS` trades faster recovery for more renewal traffic.
- `verification.submitted`: a crash *between* creating the `processing` row and emitting `work.verification.requested` still parks the work, because the handler's "already processing → return" guard fires on replay. Unchanged from before (not a regression); needs the row creation and the emit in one transaction/outbox write.
- The other pre-effect keys in the codebase are intentional short rate/collapse guards (`push:collapse:*` 30 s, cache stampede locks), not delivery claims.
- Total queue loss, outbox cutover and ambiguous external writes (QUALITY.md Medium rows) are untouched.

---

# Failure drills (E2) — dependency outages on the local stack

Method: stop the container, probe `GET /ready`, `GET /feed/home`, `GET /auth/me` and `POST /posts` (valid session), restart, probe again. Timeout per probe 15 s. Dev API under `nest --watch`.

## Redis (cache) down

| | `/ready` | feed | `/auth/me` | create post | login |
|---|---|---|---|---|---|
| **Before** | timeout > 15 s | timeout > 15 s | timeout > 15 s | timeout > 15 s | hangs |
| **After** | 503 in 1.6–3.1 s | 200 in 36–104 ms | 200 in 11–23 ms | 201 in 45–80 ms | **503 in 7 ms** (fail closed) |
| Recovery | full service ≤ 6 s after restart (both runs) | | | | |

Three defects were stacked, found one after another because each fix revealed the next:
1. **No command deadline** on the cache client (`maxRetriesPerRequest: null`, no `commandTimeout`) → every command waited in ioredis' offline queue, so one Redis blip hung *every* request. Fix: `commandTimeout: 1500` on `CACHE_REDIS` (reconnection still retries in the background).
2. **Rate limiter had no failure policy.** Fix: non-auth routes fail **open**, credential routes fail **closed** with 503, plus a 5 s circuit so only the first request after an outage pays the deadline; one log line per 10 s.
3. **`pipeline.exec()` swallows command errors.** With a command deadline ioredis resolves with `[error, null]` tuples; the limiter read `null` as a count and silently allowed everything — which also meant the login brute-force limiter was *off* during an outage without any signal. Fix: `check()` throws on any failed pipelined command.

Tests: `rate-limiter.spec.ts` (4, includes the regression), `rate-limit.interceptor.spec.ts` (7: pass-through, 429, fail-open, circuit, fail-closed ×2).

## Postgres down

| | `/ready` | feed | `/auth/me` | create post |
|---|---|---|---|---|
| **Before** | 503 | **401** | **401** | **401** (some after 2 s) |
| **After** | 503 in 81–95 ms | 503 in 12–14 ms | 503 in 8–17 ms | 503 in 11–17 ms |
| Recovery | full service ≤ 5 s | | | |

- **Defect (P1):** `ClerkAuthGuard` mapped *every* non-401 error to `UnauthorizedException`. A database outage therefore produced **401**, which the SPA treats as "session invalid" and clears the stored token — a DB blip would have signed every active user out. Fix: infrastructure errors (`Prisma` initialization/unknown/panic errors, codes P1000/P1001/P1002/P1008/P1017/P2024, and `ECONNREFUSED/ECONNRESET/ETIMEDOUT/EPIPE/ENOTFOUND`) are answered **503**; real credential failures remain 401.
- New `lib/db/infrastructure-error.ts`; `auth.guard.spec.ts` (7 tests, includes the regression and a negative control for a non-infrastructure Prisma error).

## Also found
- **Dev log volume:** the console span exporter printed ~50 lines per span per request (240 MB in under an hour). It is now opt-in (`OTEL_TRACES_CONSOLE=true`). A before/after latency run showed **no reliable p50 change**; the benefit is log size, not speed.

## Not drilled / residual
- WebSocket gateway on DB/Redis loss: the handshake maps *any* error to "invalid token" and disconnects (`io server disconnect` does not auto-reconnect in socket.io-client) — same class of problem as the HTTP guard, **not fixed**.
- Queue Redis down, MinIO down, AI service down/slow, SMTP down, worker death during DB outage: **NOT VERIFIED**.
- `Idempotency-Key` store and the cache helper's stampede lock were not exercised under Redis loss (the idempotency store no longer uses cache Redis per its source).
- Fail-open on the limiter is a policy choice: during a Redis outage non-auth abuse limits are not enforced.

---

# Follow-ups closed after the first pass

## `work.submitted` crash window — fixed
- **Defect:** `autoRequest` (and the manual `POST /works/:id/verification`) wrote the `processing` row, *then* emitted `work.verification.requested`. A crash between the two left a row in `processing` with no event behind it, and the handler's own "already processing → return" guard then skipped every redelivery: the work stayed unverified permanently.
- **Fix:** the row and `dispatcher.record(tx, event)` now commit in **one transaction**; `emit` (delivery) happens after commit and is idempotent. A crash before commit leaves nothing (replay creates it); a crash after commit leaves the durable outbox record, which the relay delivers. `startVerificationRun` accepts a transaction client.
- **Tests:** ordering (`tx:begin → upsert → record → tx:commit → emit`) and rollback-on-record-failure in `verification.worker.spec.ts`; 172 verification-related tests pass.

## WebSocket handshake — fixed
- **Defect:** any error during the handshake (including an unreachable database) was logged as "invalid token" and the socket closed with no explanation.
- **Fix:** infrastructure errors emit `ERROR {code:'service_unavailable'}` and are logged as a dependency failure; combined with the client's new bounded retry after a server-initiated disconnect, a database blip no longer leaves the browser permanently without realtime. Session id is also pinned on `client.data` (tested).

## Consumers with their own `process()` — reviewed, no change needed
| Consumer | Why replay is safe |
|---|---|
| `search-indexer` | Every case re-reads current state and upserts/deletes a projection row; no counters, no external effect |
| `resume-parse` | Supersession guard (`resumeMediaId` still current) and `status === 'processing'` guard; writes are `updateMany … WHERE status='processing'` |
| `ats-scoring` | Deterministic function of current rows → one idempotent `update`; a deleted application is skipped |

## Remaining dependency drills — executed

## Queue Redis, storage and AI-service outages (E2, second pass)

| Dependency down | Before | After |
|---|---|---|
| **Queue Redis** | `/ready` hung > 15 s (no probe deadline); writes 201 in ~3 s; event delivered after recovery | **`/ready` 503 in 2.0 s** (probes have a 2 s deadline for DB and both Redis); writes unchanged — 201 in ~3 s, **outbox delivered the event after recovery** (notification arrived) |
| **Object storage unreachable** | `POST /media/:id/complete` took **63 s**, then answered **400 "Object not found"** (client would re-upload a good file) | **6 s → 503** "Storage is temporarily unavailable. Your upload was kept — try again"; asset stays `pending`; a truly missing object is still 400 |
| **AI service** | — | verification ends in ~8 s as `failed` / `sidecar_unavailable` (visible, retryable); not stuck in `processing` |

Fixes: probe deadlines in `health.controller.ts`; S3 client `connectionTimeout 3 s / requestTimeout 15 s / maxAttempts 2`; `headObject` returns `null` only for a missing object and throws otherwise; `MediaService.completeUpload` maps a storage failure to 503. Tests: `health.controller.spec.ts` (5), `storage.service.spec.ts` (+4), `media.service.spec.ts` (+2).

## Integration suite (Testcontainers) — run
First run 12/22 suites (10 failures): caused by editing `verification.worker.ts` while ts-jest was compiling, not by the code. Clean re-run with no edits: **21/22 suites, 191/194 tests (2 skipped)**; the one failing suite (`reliability-journeys`) was serving a stale Expo web export from 30 September (`.local/reliability/web`, no `/posts/:id/edit` route). After re-exporting, that suite passes: **9 passed, 2 skipped**, including both full browser signup → onboarding → profile → posting journeys. The export directory is gitignored and not rebuilt automatically — rebuild it before running that suite (`expo export --platform web --output-dir .local/reliability/web`).
