# Hatch end-to-end reliability and stability plan

Prepared 2026-10-04. This is an execution plan grounded in the current repository, not a declaration of production readiness. It covers the Expo app on web and physical devices, the separate Vite frontend, shared API package, NestJS API, database, queues, object storage, realtime, AI sidecar and operations.

## Scope and decisions

- Test through web and physical-device Expo Go; no emulator. Keep checks for platform capabilities explicit. Any capability that cannot be exercised in Expo Go remains unverified until a physical-device development/release build is available.
- Preserve completed design work and existing dirty changes. Avoid feature expansion until critical supported journeys are reliable.
- Maintain NestJS as a modular monolith and the existing infrastructure. Introduce architecture changes only when a measured failure or correctness gap requires them.
- Backend changes are a proposed implementation phase, separate from the earlier backend-frozen design work. This planning task changes documentation only.
- Existing previews are not implemented features. Classify each as implement for release, defer behind a flag, or remove from the release journey. Unsupported name/record editing and other Profile controls need explicit scope decisions.
- Run integration, load, failure and restore tests against isolated disposable data, never the user's working database. Publishing, external alerts and production changes are separate actions.

## Evidence and current gaps

| Area | Inspected evidence | Next action |
| --- | --- | --- |
| Clients | `mobile/`, `frontend/`, `packages/api/` coexist; Expo uses shared API | Identify canonical release client and a parity matrix for supported journeys; keep both clients checked while both remain supported. |
| Recent validation | Profile review reports 89 frontend tests, mobile typecheck, web/Android exports and seven live Profile routes | Preserve these as prior evidence; rerun the full baseline in phase 0. Exports are not device acceptance tests. |
| CI | Root `.github/workflows/ci.yml` runs backend unit/lint/type checks, frontend checks, mobile and design-system type checks | Add isolated integration, AI, production-bundle and browser journey gates. Nested backend workflows do not establish active root CI coverage. |
| HTTP client | `packages/api/src/client.ts` uses fetch without a default timeout or automatically attached mutation idempotency keys | Define request cancellation, deadlines, authentication expiry and safe retry policy. Check the separate Vite client for parity. |
| Idempotency | Backend interceptor accepts optional keys; Redis storage keys use the supplied key alone; lock has a 10-second TTL; persistence uses async `tap` callbacks | Verify actor/route/payload isolation, concurrent replay, lock ownership/duration and awaited completion. Redis cache eviction must not be the only safeguard against duplicate business writes. |
| Health | API `/health` and `/ready` exist; readiness checks PostgreSQL and both Redis instances; shutdown hooks enabled | Test bounded probe latency, degraded dependencies, worker drain and recovery. Storage/AI need separate checks without making optional AI failures take down unrelated core journeys. |
| Queues | BullMQ defaults, dispatcher workers, dead-letter service/replay tools and notification-idempotency tests exist | Verify event durability, duplicate processing and replay behavior; inspect transaction-to-enqueue boundaries before deciding whether a transactional outbox is needed. |
| Docker | Separate cache/queue Redis; queue uses `noeviction`; PostgreSQL and MinIO have volumes; Redis queue has no volume configured in local compose | Test queue restart/recreation survival; define persistence, startup checks and worker supervision. Keep local and production guarantees distinct. |
| Operations | Prometheus, Grafana, Tempo, Alertmanager, Terraform and deployment documents exist | Verify deployment wiring and actionable alerts; infrastructure files do not prove a deployed, recoverable environment. |
| Documentation | Some setup/testing/deployment docs still describe Clerk or obsolete paths while current auth uses local JWT | Reconcile executable setup instructions, active CI and authentication model. |

## Delivery sequence

Each phase produces committed-to-workspace evidence and a pass/fail gate. Estimates follow the initial audit; no arbitrary calendar deadlines are assumed.

### Phase 0 — reproducible baseline and release inventory

1. Record versions, configuration names, running dependencies, routes, API contracts, migrations, worker queues and external providers without recording secrets.
2. Create a capability matrix per screen: real API, permissions, error/empty/loading states, platform support, preview status and automated/manual coverage.
3. Reconcile the product specification, design manifest and live contracts. Identify unsupported release journeys and frontend/backend differences.
4. Document clean startup for Docker, schema migration, test fixtures, API, Expo web and LAN-accessible Expo Go. Check API, socket and presigned storage URLs on a physical device.
5. Run mobile/design-system checks, frontend suite/build, backend checks/unit/integration suites, AI tests and web/Android exports. Record failures as failures rather than silently skipping them.

**Gate:** a clean isolated environment starts reproducibly; every release feature has a status and owner role; baseline checks have recorded results and unresolved failures enter the backlog.

### Phase 1 — authentication, client lifecycle and request safety

1. Exercise signup/OTP/resend, login, Google if configured, password recovery, onboarding resume, logout and authenticated cold startup.
2. Define expiry behavior for HTTP and sockets. Do not invent refresh-token support: verify the server contract, then implement deliberate reauthentication or an explicitly designed renewal flow.
3. Distinguish expired credentials from temporary network/server failure. Prevent recurring 401 loops, stale account data after logout and old in-flight requests repopulating a new user's cache.
4. Add bounded deadlines and cancellation to JSON, text and binary requests. Ensure navigation, query cancellation and app backgrounding do not leave indefinite loaders.
5. Retry reads only on transient failures with bounded backoff/jitter. Respect `Retry-After`; do not retry validation/authorization failures. Retry writes only with a stable operation key or verified business idempotency.
6. Scope server idempotency to actor, method, route and payload fingerprint; reject same-key/different-payload reuse. Await response persistence and safe lock release. Verify crash, concurrent request and cache-eviction behavior.
7. Preserve drafts on errors and token expiry, with explicit local retention and cleanup rules. Disable duplicate taps as UX protection, backed by server correctness.

**Gate:** cold start, expiry, logout/login account switching, offline startup and repeated submissions recover without blank screens, private-cache leakage or duplicate business records.

### Phase 2 — core journeys and data integrity

| Domain | Required end-to-end journeys and invariants |
| --- | --- |
| Identity/Profile/Connections | Complete onboarding; view/edit supported fields; clear text; upload avatar/cover; add/remove records/skills/links; request/accept/decline/withdraw/remove/block; privacy redaction and self/stranger boundaries. |
| Home/Content/Search | Create supported text/media/blog posts; react/comment/repost/save; edit/delete if supported; feed pagination/filtering; deleted/private content disappears from search and caches; correct cross-account visibility. |
| Communities | Discover/create/join/leave; private invites and approvals; roles/moderation; members/feed/events; removed or blocked members lose access on both HTTP and sockets. |
| Events | Discover/filter/details; create supported event; RSVP/cancel/waitlist; calendar/timezone correctness; concurrent capacity changes; reminders/cancellation reach the correct users. |
| Work | Draft/upload/publish; blocks/links/covers; verification pending/success/failure; vouch/unvouch/save; comments/views/analytics; ownership and visibility rules. |
| Jobs/Company | Preferences/search/save/apply; résumé upload/parse/failure/retry; duplicate application handling; employer authorization; supported company/job/applicant administration; stale/closed job states. |
| Messages/Notifications/Settings | Start direct/group conversations; send/read/history/unread; reconnect; actual preferences control delivery; mark-read consistency; privacy/blocking; supported export/deletion and account controls. |

For each journey, verify UI outcome, API response, persisted state after reload, event effects and a second account's view. Test realistic multi-page data, empty states, deleted entities, denied permissions and concurrent changes. Assert unique keys and transaction boundaries for memberships, applications, RSVP capacity, vouches and message nonces. Specify semantics for toggles versus explicit desired-state operations.

**Gate:** all supported critical journeys pass with at least two independent accounts; denied actions cannot mutate data; pagination does not silently lose/duplicate items; cached and persisted states converge.

### Phase 3 — uploads, AI and background processing

1. Trace presign → direct upload → completion → processing → attachment/display for avatar, cover, post media, Work and résumé. Verify MIME/size validation, upload ownership, signature expiry, denied permission and LAN reachability.
2. Recover from upload-success/attachment-failure without re-uploading; identify abandoned upload cleanup, processing status and stale-version results.
3. Classify terminal provider errors versus transient errors; bound retries, processing time and concurrency. Treat provider credentials/availability as explicit dependencies.
4. Audit database-commit/event-enqueue boundaries. If writes can commit without durable side effects, implement a transactionally recorded event and replay mechanism with deduplicated consumers.
5. Test job duplication, worker crash mid-job, delayed jobs across restarts, partial fan-out, dead-letter inspection and safe replay. Preserve stable event/job IDs and a reconciliation path.
6. Verify queue persistence and capacity alarms; do not apply cache eviction to queue storage. Document what is durable in each environment.

**Gate:** no acknowledged operation loses required effects during tested restarts; retries/replay do not duplicate notifications or writes; AI failure leaves a useful visible state and does not block unrelated core features.

### Phase 4 — realtime and device lifecycle

1. Verify socket authentication, room access, reconnect authorization and blocked/removed membership enforcement.
2. Reconcile from persisted message history after reconnect; verify ordering, stable message IDs/nonces, acknowledgements, read receipts and unread counts across multiple devices/tabs.
3. Exercise Wi-Fi/mobile-data changes, offline periods, app background/foreground, process restart, keyboard, permissions, file pickers and deep links on actual devices.
4. Validate supported notification delivery and preference behavior. Mark push/background features unverified if the chosen Expo Go environment cannot exercise them; schedule a physical-device build for those checks, with no emulator.

**Gate:** network loss/reconnect and device restarts produce no lost acknowledged messages, duplicate display entries, unauthorized room access or permanently stale unread counts.

### Phase 5 — security, observability and performance

1. Run an authorization matrix for every read/write/upload/socket path: guest, owner, stranger, member, moderator, company recruiter/admin and blocked user.
2. Check OTP/reset abuse, JWT configuration, production development-bypass rejection, CORS, secret handling, rate limits, log redaction, media privacy and account deletion/export retention behavior.
3. Trace request IDs through HTTP, enqueue, worker and provider calls. Record client crashes, API error/latency, queue age/failures, database saturation and realtime delivery failures without logging sensitive content.
4. Verify existing dashboards and alert rules against induced failures. Each release alert needs severity, owner role, recovery action and runbook; connect external notifications only when authorized.
5. Measure representative feeds, search, messages, event RSVP, jobs and uploads. Use isolated seeded data and existing k6 scripts; investigate query plans, connection pools, payload sizes and memory before scaling changes.
6. Exercise dependency outages, provider timeouts, concurrent bursts and a sustained soak. Readiness failure must prevent routing new traffic; bounded shutdown must finish or safely requeue work.

**Gate:** no unresolved critical security/correctness findings; performance meets agreed targets at measured load; induced failures produce useful diagnostics and controlled recovery.

### Phase 6 — deployment, backup and release acceptance

1. Extend root CI with isolated integration and AI tests, migration-from-empty and upgrade-from-prior-schema checks, browser critical journeys and Expo exports. Keep credentials and test auth bypass out of production configurations.
2. Promote an immutable artifact through staging. Document configuration, secrets rotation, health checks, worker process layout and deployment identity.
3. Use backward-compatible migrations; validate old/new application overlap. Define application rollback separately from database recovery; do not assume a destructive migration can be undone.
4. Back up database and required objects, define queue recovery/reconciliation and encryption/access controls, then restore into a clean isolated environment and verify real journeys.
5. Run staged acceptance and a monitored rollout with stop/rollback criteria. Capture build ID, migration version, checks and known limitations in release evidence.

**Gate:** restore and rollback drills pass; critical web/device journeys pass in staging; release diagnostics and owner roles are assigned; there are no unresolved P0/P1 defects in release scope.

## Proposed service targets

These are planning targets, not measurements or existing guarantees. Confirm the expected user population, hosting budget and traffic profile after phase 0.

| Measure | Initial target and measurement |
| --- | --- |
| Core API availability | 99.9% monthly valid-request success for critical journeys; exclude expected client validation/permission responses, report provider failures separately. |
| API latency | p95 ≤ 500 ms for ordinary reads and ≤ 1 s for ordinary writes, excluding direct file transfers and explicitly async processing; measure at the agreed load. |
| First useful screen | p95 ≤ 3 s under a defined device/network profile, including cold starts; publish that profile with results. |
| Messages | p95 ≤ 2 s sender acknowledgement-to-recipient delivery for connected clients; reconcile all acknowledged messages after reconnect. |
| Background work | p95 queue age ≤ 30 s for ordinary notifications; separate budgets for résumé parsing and verification based on measured provider behavior. |
| Device stability | ≥ 99.5% crash-free sessions during the acceptance/pilot window; automated smoke tests alone cannot establish this. |
| Recovery | Proposed RPO ≤ 15 minutes and RTO ≤ 60 minutes for core persisted data; validate against infrastructure capability and restore drills. Acknowledged data must not be lost in ordinary process restarts. |

Use telemetry to refine targets rather than publishing untested commitments. Define the load profile in evidence before any performance pass/fail decision.

## Test and evidence policy

- Unit tests: validation, permission rules, idempotency, date/time handling and deterministic state transitions.
- Integration tests: real isolated PostgreSQL/Redis/storage behavior, transactions, migration constraints, event delivery and consumer duplication.
- Contract tests: shared client/server payloads, error shapes and supported enums. Validate separate frontend services where they diverge.
- Browser tests: production web bundle against the real isolated API for critical journeys. Fixtures remain useful for deterministic error/visual states but do not prove integration.
- Device tests: explicit physical-device checklist with device/OS/build, steps and results; no emulator.
- Failure/load/restore tests: separate isolated environment; no destructive experiments against working data.
- Promote useful `.local` browser checks to versioned test tooling with fixtures and documented commands. CI must preserve logs/reports/screenshots on failure.
- Every defect records reproduction, affected journey, severity, proposed fix, regression coverage and verification evidence. Never mark a skipped/unavailable check as passed.

## Prioritized implementation backlog

| ID | Priority | Work item | Depends on | Owner role |
| --- | --- | --- | --- | --- |
| E2E-01 | P1 | Capability inventory, reproducible baseline and corrected setup docs | None | Full-stack |
| E2E-02 | P1 | Root CI integration/AI gates and reusable isolated test fixtures | E2E-01 | Backend/QA |
| E2E-03 | P1 | HTTP deadlines, cancellation, session-expiry recovery and cache isolation | E2E-01 | Client |
| E2E-04 | P1 | Scoped mutation idempotency and concurrency/crash regressions | E2E-01 | Backend/client |
| E2E-05 | P1 | Real API browser journey suite and permission matrix | E2E-02–04 | Full-stack/QA |
| E2E-06 | P1 | Queue persistence, commit/enqueue audit, consumer replay/reconciliation | E2E-01, 04 | Backend/operations |
| E2E-07 | P1 | Upload/attachment and AI failure recovery across web/device | E2E-03, 06 | Full-stack |
| E2E-08 | P1 | Messaging reconnect, socket authorization and unread reconciliation | E2E-03, 06 | Full-stack |
| E2E-09 | P1 | Physical-device acceptance checklist and capability gaps | E2E-05, 07, 08 | Client/QA |
| E2E-10 | P1 | Observability verification, security checks and actionable runbooks | E2E-05, 06, 08 | Backend/operations |
| E2E-11 | P1 | Measured load/soak and dependency-failure drills | E2E-10 | QA/operations |
| E2E-12 | P1 | Migration, backup/restore, deployment and rollback drills | E2E-02, 06, 10 | Backend/operations |
| E2E-13 | P2 | Remaining approved API/features and visual refinements | Scope decision; critical stability gates | Product/full-stack |

P0 means demonstrated data loss, unauthorized access or widespread critical outage and interrupts this sequence. P1 blocks release for affected critical scope; P2 does not block unless required for a declared release journey. The table prioritizes investigations; it does not assert that every potential failure is currently occurring.

## Completion and next step

Release readiness requires baseline checks, supported end-to-end journeys, authorization boundaries, restart/retry recovery, measured performance, device acceptance, migration/restore/rollback evidence and observable operation. Assign real owners and a support procedure before external release.

Start with E2E-01: produce the capability matrix and run the isolated baseline. Then establish CI and fix authentication/request/idempotency gaps before expanding test coverage across all domains. Resolve release client scope, unsupported features, traffic assumptions, provider access and hosting recovery budget during that baseline; useful local work does not need to wait for those decisions.
