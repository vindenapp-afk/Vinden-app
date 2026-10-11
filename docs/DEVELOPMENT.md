# Development and operations

Start with [README](../README.md) and [ARCHITECTURE](ARCHITECTURE.md). This is current local guidance; archived deployment commands are historical, not permission to change production.

## Prerequisites and layout

Use Node 22, npm workspaces and Docker Desktop/Engine. Python is required only when running/testing the AI service outside Docker. Physical Android Expo Go is the current native acceptance target; no emulator is required. Install dependencies at the repository root with `npm ci`; do not independently upgrade React in client packages. Browser, mobile and UI packages must resolve compatible React/React Native copies.

| Directory | Where to work |
|---|---|
| `backend/src/modules/` | Controllers, Zod DTOs, domain services |
| `backend/src/lib/`, `common/`, `workers/` | Infrastructure, guards/interceptors, asynchronous effects |
| `backend/prisma/`, `backend/test/` | Authoritative data model/migrations, isolated integration/load fixtures |
| `backend/ai-service/` | Private FastAPI app, extraction/adapters/provider mocks |
| `frontend/src/features/`, `components/`, `state/` | Browser screens, UI and client lifecycle |
| `mobile/app/`, `mobile/src/` | Expo routes and native implementations |
| `packages/api/src/` | Shared fetch clients, hooks and response mapping |
| `design-system/` | Native UI source, tokens, specs and verification tools |
| `infra/`, `.github/workflows/`, `scripts/` | Runtime source, active CI, QA/reliability tooling |

## Environment setup

Copy examples to local `.env` files only if absent; do not replace existing credentials. Backend schema: [config.schema.ts](../backend/src/lib/config/config.schema.ts). Do not print `.env` contents into reports. Local sample secrets are not production-safe credentials.

| Package / settings | Purpose |
|---|---|
| Backend `DATABASE_URL`, `DIRECT_DATABASE_URL` | Runtime and migration Postgres connections |
| `REDIS_CACHE_URL`, `REDIS_QUEUE_URL` | Separate disposable cache and durable queue Redis |
| `JWT_SECRET`, optional `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH`, `GOOGLE_CLIENT_ID` | JWT signing, bootstrap login and optional Google audience |
| `SMTP_URL`, `MAIL_FROM` | OTP/reset email; default local MailHog |
| `S3_BUCKET`, `S3_REGION`, local `S3_ENDPOINT`/keys, optional `CLOUDFRONT_DOMAIN` | Direct upload and image delivery; production task-role credentials can replace static keys |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | Private sidecar address/token; token must match its `SERVICE_TOKEN` |
| `CORS_ORIGINS`, `PROCESS_ROLE`, `METRICS_PORT` | Browser allowlist, API/worker selection and private metrics listener |
| `PUSH_DRIVER`, optional FCM/OTEL/Sentry settings | Configured push and observability; log driver is not real push delivery |
| Browser `VITE_API_URL` and optional Google settings | API base override; normally use the Vite proxy to local API |
| Mobile `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL`, optional Google settings | Device-accessible API/socket hosts; public variables must never hold provider secrets |
| AI `.env` settings | Provider credentials and limits defined in `app/config.py`; never bundle these into clients |

`LOAD_TEST_AUTH_BYPASS=true` is for isolated development/load fixtures only. Production config rejects it, development signing defaults, wildcard CORS and local sidecar/SMTP addresses. There is no Clerk key setup requirement.

## Start the stack

> **Whole system in one command:** `node scripts/stack/stack.mjs up` runs the production topology (edge, 2× api, 2× worker, PgBouncer, Postgres, both Redis, MinIO, AI, web) and `… smoke` verifies it end to end. See [dev-stack runbook](deployment/dev-stack.md). The commands below run only the data services and expect you to start the API and web on the host.

From the root:

```sh
npm ci
docker compose -f infra/docker/docker-compose.yml up -d
```

The `createbuckets` service provisions the development upload bucket. Compose ports: PostgreSQL 5433, cache Redis 6379, queue Redis 6380, MinIO 9000/9001, SMTP/MailHog 1025/8025 and AI 8000. The default Compose file does not run the NestJS API.

In `backend/`:

```sh
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

Use seed only with a local development DB. For a schema change, use `npm run prisma:migrate` in your development database, inspect generated SQL, and test fresh migrations in disposable containers. Never reset a shared or production database to make a test pass.

Browser from root: `npm run dev --workspace frontend`. Open `http://localhost:5173`. Vite proxies `/api` and `/socket.io` to port 3000. If configuring an absolute API origin, configure backend CORS appropriately.

For Expo, copy `mobile/.env.example` to `.env` when absent and set your PC LAN host. In `mobile/`:

```sh
npx expo start --go --lan --port 8082
```

Use the printed `exp://<PC-LAN-IP>:8082` link on the same Wi-Fi. The phone cannot reach the PC through `localhost`. Verify `http://<PC-LAN-IP>:3000/api/v1/ready` from the phone. Configure backend storage hosts to reachable LAN addresses before generating upload signatures; replacing the hostname in an already signed URL invalidates the signature. Check firewall/router isolation if LAN access fails. Expo tunnels do not automatically expose the backend or storage.

5173 and 8082 are **different clients**, not redirects to interchangeable pages. Browser uses a desktop-responsive shell; Expo web previews native screen code. An Expo Go session requires the PC/development server to remain available and is not a public production deployment. Verify installed Expo Go supports the repository's SDK when a version error appears.

## Commands and verification

Run commands from the directory shown; use separate commands so one failure is not hidden by a later successful command in PowerShell.

| Directory | Commands / intent |
|---|---|
| `backend/` | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` |
| `backend/` | `npm run test:integration` — Testcontainers, actual migrations and isolated SQL/cache/queue services |
| `frontend/` | `npm run lint`, `npm test`, `npm run build`, `npm run e2e` |
| `mobile/` | `npm run typecheck`; `npx expo export --platform web --platform android --output-dir ../.local/exports` |
| `design-system/` | `npm run verify`, `npm run lint`, `npm run test:visual` when golden fixtures exist |
| `backend/ai-service/` | Install `requirements.txt` plus test dependencies used in root CI; run `python -m pytest tests` with provider mocks |
| Root | `node scripts/qa/screen-inventory.cjs`, `node scripts/reliability/inventory.cjs` — static inventories, not acceptance |
| Root | `node scripts/qa/web-reference-icons.cjs --check` — generated browser paths match shared Expo exports |
| Root | `node scripts/docs/check-links.cjs` — internal documentation file/anchor validation |

Focused examples use installed workspace executables:

```sh
# in backend
node ../node_modules/jest/bin/jest.js --runInBand src/modules/profile/profile.service.spec.ts
node ../node_modules/jest/bin/jest.js --config jest.integration.config.ts --runInBand test/integration/profile.test.ts
# in frontend
node ../node_modules/vitest/vitest.mjs run --maxWorkers=2
```

Run independent Docker integration suites sequentially in this workspace; shared Testcontainers cleanup can interfere across processes. Do not run timing measurements alongside CPU-heavy builds. Browser QA scripts under `scripts/qa/` often use mocked API fixtures; read each script's report scope before citing it as live integration evidence. Their `.local/` output is transient and may be overwritten.

## Coding and design workflow

- Prefer targeted fixes; run the relevant test, verify behavior, inspect the diff, then continue. Keep existing unrelated edits intact.
- Use DTO schemas for validation and service-level authorization. Cross-module imports go through public barrels. Do not bypass global guards to hide an auth bug.
- Keep session/query/socket state isolated across logout/login; ensure mutations invalidate related profile/feed/community/notification views.
- For effects that must survive retries, use transactions, operation/outbox records and effect-specific receipts. A Redis claim alone is not proof of a completed external effect.
- Before modifying native UI components, read [the registry](../design-system/INDEX.md), relevant [atom/component specs](../design-system/specs/), and [token dictionary](../design-system/tokens/tokens.md). Specs are machine-readable build inputs; retain their frontmatter and paths.
- Edit `design-system/tokens/tokens.json`, regenerate primitives, use semantic tokens in component source, compose existing atoms, and cover loading/empty/error/overflow states. New components need a spec before implementation. Use accessible controls and at least 44-point touch targets.
- `npm run verify` rebuilds tokens/registry, typechecks, lints token use, validates spec/code contracts and checks contrast. Inspect generated diffs. `INDEX.md` contains generator-owned sections.
- Component acceptance also requires frontmatter/anatomy/token/state coverage, a matching export, registry/gallery inclusion, Dynamic Type/reduced-motion support, and visual comparisons. The historical UI target was at most 2% pixel deviation with golden fixtures; a ready harness without captured fixtures does not meet that target.
- Reference screen assets/inventory support comparisons; no pixel-accuracy claim is valid without actual comparisons. Graphik is licensed and absent; current Inter fallback is deliberate.
- Conventional commit conventions exist; local task authorization does not authorize committing or pushing. Consult applicable `AGENTS.md`/`CLAUDE.md` instructions without treating archived plans as active requirements.

## Debugging

| Symptom | Check / correction |
|---|---|
| Missing/invalid authorization | Session token, `/auth/me`, expiry/revocation and API host; do not inject arbitrary auth headers |
| Login gets 429 | Respect auth rate limits; reuse isolated test sessions rather than disabling protection |
| Blank/old screen | Correct client/port, browser runtime console, failed API request, route guard and loaded bundle |
| Duplicate React/hook errors | Root workspace install, compatible pinned React/native versions, Vite dedupe |
| Expo connection fails | Current LAN address, same Wi-Fi, Metro port, SDK compatibility, firewall and backend reachability |
| Upload 404/403 or image missing | Bucket provisioning, owned/ready asset, CORS, endpoint/signature host and public dev delivery policy |
| Queue work missing/stalled | Queue Redis, process role, pending outbox, retry/DLQ state and the consumer's receipt semantics |
| Socket data stale | Account-bound connection, reconnect history, server persistence and invalidated query keys |
| Build spawning denied / resource timeout | Check execution permissions and reduce concurrent workers; a test not executed is not a pass |

Do not paste secrets into logs. The API uses redacted Pino logging and request IDs. Optional local monitoring:

```sh
docker compose -f infra/docker/docker-compose.yml --profile observability up -d
```

Grafana 3001, Prometheus 9090, Alertmanager 9093, Tempo 3200/OTLP 4318. The default combined API/worker process exposes metrics on 9464; the separate worker scrape target may be down unless a worker process is actually running. Inspect `infra/observability/` for the concrete scrape and alert configuration.

## Build, release and recovery workflow

Active automation: [root CI](../.github/workflows/ci.yml). It includes backend image/unit/integration, mocked AI tests, browser lint/tests/build, mobile/shared API typecheck and exports, and UI typecheck. Nested package workflows are historical/inert from the root repository; there is no claim they deploy the current app.

The API Dockerfile builds with `backend/` context and its lockfile. Build locally with `docker build -f infra/docker/Dockerfile.api -t hatch-api:local backend`. Expo export checks bundles; it does not create an installed Android app or establish real-device readiness.

Before any approved release: build/test the final candidate, record immutable digests/migration version, verify production config without exposing secrets, review Terraform plan, and execute the [release checklist](QUALITY.md#release-checklist). Public client hosting/build distribution requires its own selected provider and production configuration.

Operational diagnostics should first inspect readiness, API errors, queue depth/age, pending outbox and dead letters without changing data. Restore drills use a fresh isolated database/bucket and compare records/object bytes plus user journeys. Rollback must use a previously verified compatible artifact and account for additive migrations. RTO/RPO, provider backup retention, on-call routing and queue-loss reconciliation are not yet accepted production guarantees. `backend/scripts/` contains debugging, DLQ/reliability and load tools; inspect each tool before executing it against shared services.

## Incident response

These are investigation steps, not authorization to mutate production. Record the alert, candidate artifact, timestamps and request IDs. Use the environment's confirmed on-call owner; that owner and alert delivery remain TODO for production.

| Alert / symptom | First checks | Recovery decision |
|---|---|---|
| API down / high 5xx | `/api/v1/ready`, process/service events, dependencies and sanitized logs | Compare with last known good artifact; rollback only after approval and compatibility review |
| API latency | Per-route RED traces, DB pool/query time, CPU, external calls | Identify the bottleneck before scaling; record p95/p99 and data/request mix |
| Queue backlog / worker down | Worker process role, Redis connectivity/memory, oldest job and pending outbox age | Restore connectivity/consumer first; approved scaling must preserve receipt/cutover assumptions |
| Dead letters | From `backend/`, `npx ts-node scripts/replay-dlq.ts --list`; inspect error cause and source state | Replay only scoped events whose effects can safely retry; never blindly purge or replay everything |
| Socket storm / missing history | Active connection count, account isolation, reconnect rate and persisted message history | Recover history from SQL; confirm client backoff and server limits before changing capacity |
| Counter drift | Current source rows versus derived counters, receipt and reconciliation evidence | Investigate missing/duplicate effects; source reconciliation and receipt rollout require a reviewed plan |
| Redis memory / queue loss | Distinguish LRU cache from noeviction queue; persistence, volume and backlog | Cache loss and queue loss have different consequences; restoring queue service does not restore every lost job |
| Media failure | Presign/complete status, ownership/readiness, signature host, bucket/CORS and object bytes | Fix the identified configuration/lifecycle issue; preserve objects while diagnosing |

Alert thresholds are implemented in `infra/observability/alerts.yml`; provider SLOs and whole-app performance targets have not been operationally accepted. A repository-relative runbook annotation must be turned into a reachable documentation URL when configuring real alert delivery.

Production deployment, credential changes, destructive operations, billing/DNS/infrastructure changes and commit/push require explicit authorization. This document describes the workflow; it does not supply that authorization.
