# Hatch capability inventory and baseline — 2026-10-04

First execution milestone for [the reliability plan](end-to-end-stability-plan.md). Existing source and tests are evidence of implementation, not blanket end-to-end acceptance. Expo web is the current design-review client; the Vite frontend remains in the baseline because it uses the shared API and has regression coverage. Physical-device testing remains required; no emulator is used.

**Execution update, 2026-10-04:** the earlier account usage-limit block has cleared. Backend unit tests pass 887/887. The earlier integration sweep verified 169 checks, with two infrastructure-sensitive checks passing on retry; this was not one completely green 171-test run. Subsequent focused suites verify real two-account Expo-web signup/onboarding/profile/posting, edits and deletion, upload retries, socket history recovery, durable idempotency across restart/cache eviction, and local SQL/object restore. AI tests previously passed 165/165; frontend regression tests pass 106/106. See [release acceptance](reliability-release-acceptance.md) and [the ongoing application hard-test report](application-hard-test-report.md) for scope and remaining gates. Local exports and builds are evidence of compilation, not full-device or production acceptance. Additive reliability migrations have been applied without resetting the working database.

Session expiry, offline startup, stale responses, private-cache isolation and account-bound sockets are implemented. The historical baseline and pending list below describe the previous run, and are superseded by this update. Remaining release gates are physical-device acceptance, representative performance/soak, provider-backed restore/rollback and operational commit/enqueue reconciliation. See the acceptance document for exact scope, commands and evidence limits.

## Reproducible source inventory

Run `node scripts/reliability/inventory.cjs` from the repository root. It reads source paths only and regenerates [capability-inventory.json](capability-inventory.json), including each Expo route's source file and preliminary access category.

Current inventory: 65 Expo route files, 24 backend controllers, 65 backend unit suites (including the new logging regression), 21 backend integration suites, 24 frontend test files (including the new request-reliability suite), 12 AI test files and 22 migration files. Public versus authenticated routing is a static classification; domain authorization still needs explicit acceptance checks.

## Capability matrix

| Domain / route family | Implemented source scope | Permission boundaries to verify | Existing evidence / remaining gap |
| --- | --- | --- | --- |
| Auth `/login`, `/create-account`, `/verify-otp`, `/reset-password` | Local JWT, email OTP, reset, Google exchange | Guest, expired session, production dev bypass | Identity unit tests pass; full signup/reset/device and stale-request account switching still need dedicated end-to-end tests. |
| `/onboarding` | Profile base, roles, interests, community selection | Incomplete versus completed account | Onboarding integration suite in baseline; interruption/resume and client/server role validation need acceptance. |
| `/profile/*`, `/connections` | About/Work/Posts/Activities, supported edits, uploads, social graph | Owner, stranger, connected, blocked, private fields | Profile/connections integration and design checks exist; name and existing-record edits remain unavailable. |
| `/home`, `/posts/*`, `/search` | Feed, supported composer, comments, reactions, saves, search | Owner, visibility, community access, blocked/deleted users | Content integration and frontend coverage exist; cross-account visibility/cache/search convergence needs browser journeys. |
| `/community/*` | Discovery, creation, membership, member list, supported administration/event links | Public/private member, inviter, moderator, removed member | Communities integration suite; unsupported reference controls remain previews, not release guarantees. |
| `/events/*` | Discovery/filtering, event details, supported create/edit, RSVP/calendar | Host, attendee, stranger, capacity/waitlist | Events and event-chaos integration suites; device/calendar/timezone and concurrent UI acceptance outstanding. |
| `/work/*` | Composer, library/details, vouches, comments, analytics, async verification | Author, private/submitted/public work, blocked viewer | Works integration passes; verification baseline has one timing race being corrected. AI tests pass with providers mocked. |
| `/jobs/*` | Search/preferences/save/apply and résumé workflow | Applicant, recruiter, closed/duplicate application | Jobs integration and frontend alignment tests; provider/attachment failure and real-device acceptance outstanding. |
| `/company/*` | Company creation/details, job dashboard, applicants/interviews | Company owner/admin/recruiter versus applicant/stranger | Company integration and frontend component tests; employer journeys on Expo require dedicated acceptance. |
| `/messages/*` | Direct/group conversations, history, send/read/unread, sockets | Participant, blocked user, removed member | Messaging, messaging-events and realtime suites exist; reconnect/account switching/multiple-device tests outstanding. |
| `/notifications` | Notification list, unread and read state | Recipient, notification preferences | Notification-idempotency and event-bus suites; full preference-to-delivery browser journey outstanding. |
| `/settings/*` | Supported account/privacy/notification/data controls | Owner, redaction, deletion/export | Settings integration passes; several reference categories are development previews. Verify retention and restore behavior separately. |
| `/dev/*` | Explicit sample/design layouts | Development-only; excluded from release journeys | Never count these as working end-to-end features. |
| Media / AI / queues | Presigned storage, workers, parse/verify, dispatcher, dead letters | Upload ownership, service token, worker idempotency | AI unit/endpoint tests pass; storage, queue persistence and crash/replay drills remain open. |
| Health / ops | Health/readiness, metrics/tracing, Docker and Terraform source | Public health response safety, production secret separation | Health/canary/migration integration suites pass; deployment/restore/rollback has not been exercised in this milestone. |

## Baseline results

Executed using the existing installed workspace and Docker Desktop. Integration suites create disposable PostgreSQL/cache/queue containers and apply the real migrations; the working database was not used for integration mutations.

| Check | Result |
| --- | --- |
| Backend typecheck | Passed, including after the deterministic test-gate and log-redaction edits. |
| Backend lint | Baseline passed with 495 existing warnings, zero errors, before the final edits. Warnings remain tracked debt. |
| Backend unit tests | 875 tests / 64 suites passed before the final logging/test edits. |
| Backend integration tests | 163 passed, 1 failed / 21 suites. Failure: verification publish-gate test observed publication before finishing pending-state assertions. Correction added; rerun pending. |
| AI tests | 165 passed in a disposable container, current app/tests mounted read-only, provider credentials cleared; two dependency deprecation warnings. Production image omits tests, so an unmounted test invocation initially failed and was corrected. |
| Mobile typecheck | Passed before and after shared-client deadline changes. |
| Design-system typecheck | Passed. |
| Frontend lint | Passed with existing warnings. |
| Frontend tests | 89 tests / 23 files passed before the new deadline regression suite was added. New suite has five additional tests; they are not yet validated. |
| CI workflow | YAML parses and includes six jobs. New jobs have not run on GitHub. |
| Current frontend build / Expo exports | Not rerun after the deadline changes. Prior Profile-pass builds do not establish this milestone's bundle result. |
| Physical device / browser failure drills | Not yet run for the new client changes. |

## Changes made in this milestone

- Shared API requests now have configurable 30-second deadlines; direct uploads have a separate 120-second deadline. The bound includes token retrieval and response-body consumption. Read/text/upload methods accept caller cancellation; successful operations clear timers/listeners. The client does not automatically replay mutations.
- Five regression tests cover stalled requests/bodies/tokens, explicit cancellation, upload deadlines/auth separation, and HTTP/empty-success behavior. Execution is pending.
- Root CI now includes isolated backend integration/migration tests, mocked-provider AI tests and Expo web/Android bundles, with integration/AI result artifacts. Frontend tests run serially with an explicit timeout.
- The failing verification integration test now holds the stubbed verifier until it has asserted pending/private access, then releases it in `finally`. This tests both states without relying on relative worker/network speed.
- Request logger configuration now redacts authorization, cookies, AI service-token headers and set-cookie headers. Baseline test output previously included synthetic bearer tokens; the same logger configuration could expose real credentials. Added a regression using the actual Pino logger to check sensitive values disappear while request IDs/status remain. Runtime redaction verification is pending.

## Historical next-work list from the usage-blocked baseline

1. Restore execution availability and run the five new client tests, verification regression, logger-redaction regression and current builds/exports. Do not mark this milestone complete until these results exist.
2. Harden server idempotency scope/locking/payload handling and add concurrency/crash tests before enabling mutation retries.
3. Fix auth bootstrap/refresh behavior for transient outages, stale in-flight responses and account switching. Wire cancellation into query functions and define retry classes.
4. Promote useful local browser checks into versioned real-API end-to-end tests with isolated fixtures and multiple accounts.
5. Audit commit/enqueue boundaries, queue persistence/replay, upload recovery and device behavior; then execute load, restore and rollout gates from the plan.

Automatic approval review could not complete the elevated new-regression-test command because of an account usage limit. It was not executed; this was an approval-system availability failure, not an unsafe-action decision. Remaining privileged validation is pending rather than bypassed.
