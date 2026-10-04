# Reliability release acceptance

Execution began 2026-10-04. Use this alongside [the stability plan](end-to-end-stability-plan.md). No emulator is required or permitted for this acceptance pass.

## Executed evidence

| Check | Result |
| --- | --- |
| Previously usage-blocked checks | Execution restored; deadlines/cancellation, logger redaction and corrected verification tests passed |
| Backend unit regression | 887 tests / 69 suites passed again after durable consumer changes |
| Durable consumer / engagement recovery | 14 queue-chaos integration checks passed in the full focused run; both Node crash points passed in a subsequent selected run (15 distinct queue checks verified). Seven content integration checks passed. Includes real transaction connection termination, interrupted writes, concurrent replay, cache loss, and journal failure rollback |
| Backend integration regression | 169 passed in the full run; the two event-bus tests passed on isolated retry after a Docker port-binding timeout. All 171 functional checks passed across those runs; two opt-in checks are skipped by default |
| Final real-service journey repeat after upload fix | 7 tests passed, including both Expo-web accounts and unconfirmed-write restart protection |
| Frontend regression, including both auth/socket providers and native storage ordering | 106 tests / 26 files passed |
| AI service regression | 165 tests passed in a disposable container with network disabled |
| Builds | Nest backend, Vite frontend and Expo web/Android exports passed |
| Typechecks/lint | Backend/mobile/shared API/UI typechecks passed; full backend/frontend lint passed with existing warnings; changed backend reliability files lint clean |
| Local running service | Login 200 and authenticated feed 200 after additive migration; existing data preserved |
| Performance smoke | 50 requests, concurrency 5, p95 89 ms, total 524 ms on isolated small data; not capacity acceptance |
| Paced local soak | Final repeat: 60 seconds, 10 genuine accounts, 1000 seeded posts, 600 reads across feed/work/notifications/connections/jobs/profile, no errors; per-path p95 46–106 ms |
| Local rollback compatibility | Previous committed API artifact served genuine sessions/feed and created a post against the upgraded database; the candidate could read it. Artifact digests recorded; not a deployment-platform rollback |
| Actual Docker release image | Clean build fixed and passed; local staging-mode boot returned health 200 and readiness 200, with development authentication bypass disabled |
| CI dependency install | Root lockfile clean-install dry run passed in the Node 22 container; no workspace dependencies replaced |
| Physical device / production restore / rollback / soak | Pending external-environment acceptance; no emulator used |

Local reports are under `.local/reliability`: `backend-unit-results.json`, `integration-results.json`, `event-bus-results.json`, journey reports, `frontend-tests.log`, export logs, `performance-smoke.json`, `performance-soak.json`, `rollback-artifacts.json`, `rollback-result.json`, and Docker build/runtime reports. Preserve the infrastructure failure in the full integration report alongside the successful isolated retry. GitHub CI includes the Docker release image build but has not been executed remotely in this workspace session.

## Repeatable automated checks

From the repository root, install the lockfile dependencies and generate Prisma from `backend`. Docker must be running. These integration tests create disposable databases, Redis instances and object storage; they do not seed or reset your working database.

```powershell
cd backend
node ../node_modules/prisma/build/index.js generate
node ../node_modules/jest/bin/jest.js --runInBand
node ../node_modules/playwright/cli.js install chromium
cd ../mobile
node ../node_modules/expo/bin/cli export --platform web --output-dir ../.local/reliability/web
node ../node_modules/expo/bin/cli export --platform android --output-dir ../.local/reliability/android
cd ../backend
node ../node_modules/jest/bin/jest.js --config jest.integration.config.ts --runInBand
cd ../frontend
node ../node_modules/vitest/vitest.mjs run --maxWorkers=1 --testTimeout=15000
npm run build
```

The Android export verifies JavaScript/assets for Android. It does not produce an APK or establish physical-device compatibility. The browser journey exercises the Expo web export with two fresh accounts and a real isolated API. Only local email delivery is intercepted to read the OTP; API transport is redirected to the isolated server. Messaging sockets are tested separately against that server.

CI now repeats integration/migration, browser, AI and Expo export checks and preserves integration results and failed browser screenshots.

For the optional isolated soak and previous-artifact compatibility check, first build the current backend and prepare the earlier committed artifact. These commands do not switch or reset the working checkout:

```powershell
npm run build --workspace backend
node scripts/reliability/build-rollback.cjs HEAD
cd backend
$env:RUN_RELIABILITY_SOAK='true'
$env:RELIABILITY_SOAK_SECONDS='60'
$env:RUN_RELIABILITY_ROLLBACK='true'
node ../node_modules/jest/bin/jest.js --config jest.integration.config.ts --runInBand reliability-journeys
```

Choose a different committed revision if `HEAD` is already the candidate; the helper rejects identical artifacts. It builds with the locally installed dependency tree, so this is API/database compatibility evidence, not a complete previous-container rollback.

The actual release image can be checked separately from the repository root:

```powershell
docker build --file infra/docker/Dockerfile.api --tag hatch-api:reliability-local backend
node scripts/reliability/check-docker-image.cjs
```

The helper publishes only to localhost, uses local staging services, and stops/removes its own test container. Production mode correctly rejects development secrets, MinIO and local provider defaults; actual production-provider acceptance remains pending.

## Authentication and writes

Both clients preserve saved credentials during a transient offline startup and offer retry/sign-out. A current-session API 401 expires the session, clears private query caches and aborts older requests. Authentication responses carry a local session revision, preventing an earlier login or refresh from restoring a previous account after logout. Native SecureStore writes execute in login/logout order. Socket connections follow account identity and refresh queries on reconnect.

Authenticated JSON mutations receive an operation key. Concurrent submissions of the same pending payload and retries following a lost response reuse it; a completed operation gets a fresh key for the next deliberate submission. Signed object-storage uploads do not receive app authorization or trigger app logout on storage 401.

Server reservations live in PostgreSQL, scoped by authenticated user, HTTP method, URL and key, with a canonical payload fingerprint. Another user or route cannot replay a private response. Completion is persisted before success is returned. A conflicting payload, concurrent reservation or operation with an uncertain result returns 409. Cache eviction and API restart cannot silently reopen an operation.

**Ambiguous operations require reconciliation.** The ledger does not make the business mutation and response recording one atomic transaction. A crash after the mutation but before response recording leaves a reservation that blocks automatic resubmission. Inspect the corresponding resource before retrying with another key. Never delete processing/uncertain reservations merely because their timestamp expired. Client operation keys are held in memory; after an app restart, inspect current resource state before resubmitting an ambiguous write. Automatic ledger retention and an operator reconciliation UI are still needed before high-volume production use.

## Physical-device record — pending

Record device model, OS, Expo Go version, application revision, API URL and tester. Use two separate accounts and real isolated staging data. Record pass/fail, screenshots and resulting resource IDs for each row.

| Check | Procedure | Required result |
| --- | --- | --- |
| Signup and onboarding | Register, receive OTP, complete onboarding, restart app | Home opens and completed profile persists |
| Account switching | Open A's profile/messages, sign out, sign in as B while A requests are slow | No A profile, messages or stale response appears for B |
| Offline startup | Close app, disable network, reopen with saved session, restore network and retry | Clear recovery screen, credentials retained, successful retry |
| Session expiry | Revoke/expire a staging session, submit a mutation | Login opens, private caches cleared, no crash overlay |
| Duplicate input | Double-tap posting, disconnect while posting, inspect feed before retry | One persisted post for one operation; ambiguous status is visible |
| Uploads | Avatar/post/résumé, cancel picker, deny permission, interrupt PUT, expire URL | Useful error; completion/attachment can be retried without unexplained duplicate assets |
| Messaging | A/B conversation, disconnect B, send from A, reconnect B; switch Wi-Fi/mobile data | Persisted history reconciles without lost/duplicate acknowledged messages |
| Lifecycle | Background/foreground, force-close/reopen, keyboard and scroll | No stale private data, unusable screen or leaked connection |
| Navigation | External deep link, Android back/iOS gestures, calendar/share sheets | Correct authenticated route and functional native sheets |

Push notifications and some background capabilities may require a physical development build. Record Expo Go limitations separately and verify those features on that build before accepting them. Do not mark unavailable checks passed.

## Queue and failed-job recovery

Queue Redis uses `noeviction`, AOF persistence and a dedicated Docker volume. Cache Redis remains independently evictable. Local Compose uses `appendfsync everysec`, so an abrupt machine/power loss can lose roughly the latest second of queue writes; the isolated restart drill uses `always` to test persisted delayed-job recovery deterministically.

The existing event-chaos integration suite exercises duplicate/out-of-order consumers, bounded retries, exhausted-job dead-letter capture and replay. Stable event IDs and database constraints absorb tested repeated delivery.

Domain events are now recorded in the PostgreSQL outbox before Redis delivery. Published post creation and message insertion record their primary events in the same SQL transaction as the business write. The dispatcher retries pending rows across API/worker restarts, uses stable event IDs (including deterministic non-UUID analytics IDs), coordinates concurrent delivery with `FOR UPDATE SKIP LOCKED`, and bounds each enqueue attempt to three seconds. Durable unread counts now come from persisted messages/read pointers, so cache eviction or a missed Redis increment cannot erase them. Realtime emissions stop during gateway teardown, while persisted notification/history data remains available for reconnect.

Upload completion durably records `media.uploaded` with a stable asset event ID before marking the asset ready. A failed journal write leaves the asset pending; a queue outage leaves the event pending in SQL for later delivery. Stored MIME type and actual byte size are checked, and failed validation cannot later be reported as successful completion. The media postprocessing worker currently remains a stub: dimensions, thumbnail creation and malware scanning are not implemented capabilities.

Do not recreate an existing unpersisted working queue to enable the new volume until its jobs have been drained or backed up and recovery verified. A volume added on recreation does not automatically copy the old container's data. The transactionally recorded primary post/message events, reaction creation/removal and comment creation close their commit/enqueue window. Older domain paths, scheduled/direct jobs and mention enrichment still need the same transaction/reconciliation audit. Delivered outbox rows do not automatically replay after total Redis data loss. Post counters and activity logs now commit PostgreSQL consumer receipts atomically with their effects. Other consumers still use evictable Redis markers set before handling; notifications, push, indexing and verification require further durable consumer/reconciliation work. No exactly-once guarantee is claimed.

Outbox backlog can be inspected without exposing payloads:

```sql
SELECT count(*) AS pending, min(created_at) AS oldest
FROM domain_event_outbox WHERE delivered_at IS NULL;
```

Retention and account-deletion treatment for operation/event journals still require an explicit operational policy. Never expire pending/uncertain operations or undelivered events blindly.

## Backup, restore, rollback and performance

The isolated journey suite takes a real `pg_dump` archive, restores into a second database and compares user/post/message/operation/outbox counts. It also copies an uploaded object into another bucket and verifies bytes. This establishes a local restore smoke check, not a production disaster-recovery guarantee.

Before release, perform these drills in isolated staging:

1. Record immutable API/client artifact IDs and the migration version. Take database and object-storage backups using the chosen deployment provider.
2. Restore into fresh services with distinct credentials/endpoints. Verify signup/login, profile, feed, the uploaded object's bytes, messaging history and background processing. Measure elapsed restore time and the age of recovered data against agreed RTO/RPO.
3. Deploy the candidate with the additive ledger migration. Check readiness, errors and worker backlog. Roll the application back to the previous compatible artifact while retaining the additive database tables; repeat critical journeys. Record the actual artifacts, timestamps and results. Do not treat a written rollback procedure as an executed rollback.
4. Run representative seeded load and a soak using `backend/test/load`. Record data size, request mix, concurrency, latency percentiles, errors, memory, DB pool pressure and queue lag. The journey suite's 50-request/concurrency-five latency check is only a regression smoke guard.
5. Verify alert delivery/owner and stop criteria against induced failures. Test production backup access and restore permissions independently of the developer account.

Physical acceptance, provider-backed restore/rollback, representative load/soak, unresolved commit/enqueue gaps and operational reconciliation are release gates until evidence is recorded.

For Expo Go, the current local API/socket/storage hosts are configured to the PC's LAN address. Recheck that address when the network changes. From `mobile`, run `node ../node_modules/expo/bin/cli start --go --lan --port 8082` and open the QR on the physical phone. First verify `/api/v1/health` from the phone's browser. Signed storage URLs must be generated with the phone-accessible MinIO hostname; editing their hostname afterward invalidates the signature. Record actual device results in the table above; no phone has been exercised by the automated browser/export checks.

## Durable consumer pass ? 2026-10-04

The additive `20261004040000_consumer_receipts` migration was applied to the local database without resetting data. PostCountersWorker and ActivityLogWorker bypass the Redis pre-processing marker. Their SQL receipt insertion and effect use one transaction; a concurrent retry waits on the receipt uniqueness constraint, a rolled-back transaction leaves no receipt, and an acknowledged/replayed event does not apply again. Receipts are scoped by consumer and event ID and have no independent TTL. Do not delete receipts while their corresponding events can still be replayed.

The recovery suite explicitly terminates the counter transaction's PostgreSQL connection after its write and before commit. A subsequent check starts the actual counter worker in a separate Node process, kills only that temporary process both before and after commit, and verifies rollback or receipt-protected retry respectively. This proves those worker transaction crash points, not a complete BullMQ stalled-job recovery drill. Other tests interrupt counter/activity effects before commit, retry concurrently and replay after removing the former Redis marker. Engagement tests verify that journal recording failure rolls back reaction creation, reaction removal and comment creation.

Rollout still requires a historical cutover: pause/drain old workers, preserve queue and cache backups, reconcile historical counter/activity effects and receipt coverage, then enable the new consumers. Historical Redis markers do not prove that effects committed. Existing events from before the receipt migration can replay without a receipt and apply again; do not mass-replay old events or discard the old queue/cache during cutover. The local additive migration does not reconstruct historical receipts. A complete BullMQ stalled-job recovery drill, remaining consumer conversion, journal retention/account deletion and ambiguous-write reconciliation remain pending.

Current evidence: `.local/reliability/consumer-recovery-results.json` (14 passed), `consumer-crash-results.json` (both crash checks passed), `consumer-unit-results.json` (887 passed), migration/generation logs. The seven existing content checks passed in the separate affected integration run. Backend build/typecheck passed and changed-file lint has zero errors with warnings.

The user confirmed an **Android phone with local Docker only**. The existing Expo server responds with an Android SDK 57 manifest using LAN host `192.168.1.229:8082`; API health returns 200. On the same Wi-Fi, open `exp://192.168.1.229:8082` in Expo Go. Device login/offline/reconnect/account-switch/upload results are awaiting the user's physical-phone check. Production/staging restore and deployment rollback cannot be accepted from these local results. No emulator was used.
