# Development and operations

Start with [README](../README.md) and the [LLD](architecture/LLD.md). This is current local guidance; archived deployment commands are historical, not permission to change production.

## Prerequisites and layout

Use Node 22, npm workspaces and Docker Desktop/Engine. Python is required only when running/testing the AI service outside Docker. Physical Android Expo Go is the current native acceptance target; no emulator is required. Install dependencies at the repository root with `npm ci`; do not independently upgrade React in client packages. Browser, mobile and UI packages must resolve compatible React/React Native copies.

| Directory | Where to work |
|---|---|
| `services/api/src/modules/` | Controllers, Zod DTOs, domain services |
| `services/api/src/infra/`, `common/`, `workers/` | Infrastructure, guards/interceptors, asynchronous effects |
| `services/api/src/domain/` | Business rules shared by modules and workers |
| `services/api/prisma/` | Authoritative data model/migrations |
| `services/ai/` | Private FastAPI app, extraction/adapters/provider mocks |
| `apps/web/src/features/`, `components/`, `state/` | Browser screens, UI and client lifecycle |
| `apps/mobile/app/`, `apps/mobile/src/` | Expo routes and native implementations |
| `packages/api-client/src/` | Shared fetch clients, hooks and response mapping |
| `apps/mobile/src/ui/` | Mobile UI kit: restyle theme, tokens and atoms (formerly `design-system/`) |
| `infra/`, `scripts/` | Local dev stack (`infra/docker`, `infra/edge`), CI scripts (`scripts/ci`), QA tooling (`scripts/qa`). The AWS Terraform/deploy scripts and the observability stack are removed (git tags `aws-infra-archive-2026-10-25`, `tooling-cleanup-2026-10-25`) |

## Environment setup

Copy examples to local `.env` files only if absent; do not replace existing credentials. Backend schema: [config.schema.ts](../services/api/src/infra/config/config.schema.ts). Do not print `.env` contents into reports. Local sample secrets are not production-safe credentials.

| Package / settings | Purpose |
|---|---|
| Backend `DATABASE_URL`, `DIRECT_DATABASE_URL` | Runtime and migration Postgres connections |
| `REDIS_CACHE_URL`, `REDIS_QUEUE_URL` | Separate disposable cache and durable queue Redis |
| `JWT_SECRET`, optional `ADMIN_EMAIL`/`ADMIN_PASSWORD_HASH`, `GOOGLE_CLIENT_ID` | JWT signing, bootstrap login and optional Google audience |
| `SMTP_URL`, `MAIL_FROM` | OTP/reset email; default local MailHog |
| `S3_BUCKET`, `S3_REGION`, local `S3_ENDPOINT`/keys, optional `CLOUDFRONT_DOMAIN` | Direct upload and image delivery; production task-role credentials can replace static keys |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | Private sidecar address/token; token must match its `SERVICE_TOKEN` |
| `CORS_ORIGINS`, `PROCESS_ROLE`, `METRICS_PORT` | Browser **and realtime** allowlist, API/worker selection and private metrics listener. Exact origins, comma-separated. The compose stack (`NODE_ENV=staging`) defaults it to `http://localhost:${EDGE_PORT}` and refuses any other `Origin`, including on Socket.IO. Expo Go's React Native WebSocket sends its server URL as `Origin`, so add your phone-facing origin, e.g. `CORS_ORIGINS=http://localhost:8088,http://192.168.x.y:8088`. |
| `PUSH_DRIVER`, optional FCM/OTEL/Sentry settings | Configured push and observability; log driver is not real push delivery |
| Browser `VITE_API_URL` and optional Google settings | API base override; normally use the Vite proxy to local API |
| Mobile `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL`, optional Google settings | Device-accessible API/socket hosts; public variables must never hold provider secrets |
| AI `.env` settings | Provider credentials and limits defined in `app/config.py`; never bundle these into clients |

`LOAD_TEST_AUTH_BYPASS=true` is for isolated development/load fixtures only. Production config rejects it, development signing defaults, wildcard CORS and local sidecar/SMTP addresses. There is no Clerk key setup requirement.

## Start the stack

> **Whole system in one command:** `node scripts/stack/stack.mjs up`, then `… smoke` — see [Full local stack](#full-local-stack). The commands below run only the data services and expect you to start the API and web on the host.

From the root:

```sh
npm ci
docker compose -f infra/docker/docker-compose.yml up -d
```

The `createbuckets` service provisions the development upload bucket. Compose ports: PostgreSQL 5433, cache Redis 6379, queue Redis 6380, MinIO 9000/9001, SMTP/MailHog 1025/8025 and AI 8000. The default Compose file does not run the NestJS API.

In `services/api/`:

```sh
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

Use seed only with a local development DB. For a schema change, use `npm run prisma:migrate` in your development database, inspect generated SQL, and test fresh migrations in disposable containers. Never reset a shared or production database to make a test pass.

Browser from root: `npm run dev --workspace apps/web`. Open `http://localhost:5173`. Vite proxies `/api` and `/socket.io` to port 3000. If configuring an absolute API origin, configure backend CORS appropriately.

## Mobile: Expo Go on a physical phone (default)

Day-to-day mobile work runs in **Expo Go** on a physical Android phone. No emulator, Android Studio or Gradle build is needed. The app works in Expo Go because all of its native code ships inside Expo Go: Expo SDK 57 modules, `react-native-screens`, `react-native-gesture-handler`, `react-native-safe-area-context` and `react-native-svg`. There is no `expo-dev-client`, and there is no committed `android/` or `ios/` project. Verified on an Android phone on 12 October 2026.

| Command (in `apps/mobile/`) | What it does |
|---|---|
| `npm start` | `expo start --go`: Metro dev server for Expo Go; scan the QR code with Expo Go |
| `npm run start:lan` | Same, bound to the LAN on port 8082. Use this for a phone on the same Wi-Fi |
| `npm run web` | Expo web preview of the native screens. This is not the browser app on 5173 |
| `npm run typecheck` | `tsc --noEmit` for the app and `@hatch/api` |
| `npm run android:native` / `ios:native` | `expo run:<platform>`: a full native build (prebuild + Gradle/Xcode) that installs on an emulator or device. Only needed for release work or for a native module Expo Go does not contain |

**Configuration.** Copy `apps/mobile/.env.example` to `apps/mobile/.env` when absent. `EXPO_PUBLIC_*` values are **inlined when Metro bundles**, so restart with `npx expo start --go --clear` after changing them.

| Target | `EXPO_PUBLIC_API_URL` | `EXPO_PUBLIC_WS_URL` |
|---|---|---|
| Local stack (phone on the same Wi-Fi) | `http://<PC-LAN-IP>:8088/api/v1` (edge) or `:3000/api/v1` (API on the host) | the same host without `/api/v1` |
| Staging | `https://drz54yqbiwoeg.cloudfront.net/api/v1` | `https://drz54yqbiwoeg.cloudfront.net` |

**Phone connectivity.**
- The phone cannot reach the PC through `localhost`.
- Open `http://<PC-LAN-IP>:<port>/api/v1/ready` in the phone's browser first.
- If it fails, allow Node/Docker through the Windows firewall on private networks and check that the router doesn't isolate Wi-Fi clients.
- Socket.IO checks `Origin`. React Native sends the server URL as `Origin`, so add `http://<PC-LAN-IP>:<port>` to the backend's `CORS_ORIGINS` (see the table above).
- Set the storage host (`S3_PUBLIC_HOST=<PC-LAN-IP>:9000` for the stack) **before** creating uploads. Rewriting the host of a signed URL invalidates the signature.
- Expo tunnels expose Metro only, not the API or storage.
- The LAN IP comes from DHCP and can change; update `.env` and `CORS_ORIGINS` when it does.

**Expo Go limits.**
- Expo Go only runs native code it already contains. Adding a library with custom native code means switching to a development build (`expo-dev-client` + `npm run android:native` or EAS).
- Remote push notifications don't work in Expo Go on Android, so `src/state/PushRegistration.tsx` skips registration there.
- Expo Go supports one SDK at a time. "Incompatible SDK version" means the installed Expo Go doesn't match SDK 57.

**Development token.** `EXPO_PUBLIC_DEV_TOKEN` (mobile) and `VITE_DEV_TOKEN` (web) let a development build start signed in. Never set them when building a release.
- **Mobile:** `apps/mobile/src/utils/config.ts` reads the token only when `__DEV__` is true (`typeof __DEV__ !== 'undefined' && __DEV__`, so non-React-Native importers such as the frontend tests don't crash).
- **Web:** `apps/web/src/utils/config.js` reads it only when `import.meta.env.DEV` is true. Every variable is read as `import.meta.env.VITE_X`, never through a saved `import.meta.env` object, which would inline every `VITE_*` value into production bundles.
- **CI:** guards both production bundles (see [QUALITY](QUALITY.md#release-bundle-guards)).

Use only throwaway local tokens.

**Native release builds.** These are not part of day-to-day work.
- Pass the target URLs explicitly and clear Metro's cache: `npx expo export … --clear`, or `--reset-cache` for Gradle's `export:embed`. Otherwise Metro reuses previously inlined `EXPO_PUBLIC_*` values.
- `npx expo prebuild --platform android` regenerates the git-ignored `android/` folder. Release signing needs EAS credentials or a real upload key; the generated project signs with a debug key.

| Symptom | Fix |
|---|---|
| Expo Go: "Could not connect to the development server" | Same Wi-Fi, use `npm run start:lan`, check the firewall, use the `exp://<PC-LAN-IP>:8082` URL |
| App loads, but API calls fail or time out | Check `EXPO_PUBLIC_API_URL` from the phone's browser; restart Metro with `--clear` after `.env` edits |
| Realtime never connects, but HTTP works | Add the phone-facing origin to `CORS_ORIGINS` and check that `EXPO_PUBLIC_WS_URL` has no `/api/v1` |
| Images fail to upload | `S3_PUBLIC_HOST` / storage host isn't reachable from the phone |
| A release bundle shows an old API URL | Metro cache: re-export with `--clear` |

Ports 5173 and 8082 are **different clients**, not interchangeable pages. The browser app uses a desktop-responsive shell; Expo web previews the native screen code. An Expo Go session needs the PC's dev server to stay running, and it isn't a deployment.

## Full local stack

One command brings up the production topology at small scale: edge → 2× `api` → PgBouncer → PostgreSQL, 2× `worker`, two Redis, MinIO, AI sidecar, web. Design rationale: [HLD](architecture/HLD.md), component detail: [LLD](architecture/LLD.md).

### Quick start

```sh
npm ci                                    # once (CLI uses socket.io-client for the realtime check)
S3_PUBLIC_HOST=<LAN IP> node scripts/stack/stack.mjs up   # build + start everything, wait for health
node scripts/stack/stack.mjs smoke        # 14 end-to-end checks through the edge
node scripts/stack/stack.mjs up --fake-llm   # same, with the deterministic fake LLM in ai-service
STACK_URL=http://localhost:8080 node scripts/stack/e2e.mjs   # multi-user product E2E
```

**Fake LLM (local/E2E only).** `--fake-llm` adds `infra/docker/docker-compose.fake-llm.yml`, which sets `LLM_PROVIDER=fake` and `APP_ENV=development` on the sidecar. Answers come from rules over the input text (`services/ai/app/fake_llm.py`) in the real response shape; PDF/PPTX extraction, Nest scoring, the publish gate and notifications stay real, so the E2E can prove a verified work goes public and a weak one does not. The sidecar refuses to start with `LLM_PROVIDER=fake` unless `APP_ENV` is `development` or `test` (`APP_ENV` defaults to `production`), never falls back to it from Groq or Bedrock, and labels it everywhere as model `fake-deterministic-v1` (`/health`, responses, stored reports, a WARNING log line per call without document text). A plain `up` returns to the real provider.

**AI sidecar environment and models.** `APP_ENV` is `development`, `test`, `staging` or `production`; unset means `production`. The compose stack sets `APP_ENV=development` and the pytest suite runs as `test`; both may use the repository model defaults. `staging` and `production` refuse to start unless `GROQ_MODEL`, `GROQ_MODEL_FAST` and `GROQ_MODEL_ANALYSIS` are set explicitly: which models a deployment uses is a deployment decision, not a code default. At startup a background check asks Groq's model list whether the configured models exist for the key, and `/health` reports it under `model_check`: `ok`; `degraded` (top-level `status` too) with a reason when a model is missing or the key is rejected, logged as ERROR in staging/production and WARNING locally; `unknown` when the list cannot be fetched (network, 429, 5xx), which is retried after a minute and is not treated as invalid; `skipped` for the fake and Bedrock providers. `/health` always answers 200. `LOG_LEVEL` (default `INFO`) sets the level of the sidecar's `hatch.*` loggers, which write to stdout; each LLM call logs one `llm_usage` line with prompt, completion, reasoning and answer tokens (reasoning is part of completion; `None` when the provider does not report it). Logs never contain document text, prompts, keys or model reasoning text.

**AI provider failures and recovery.** The sidecar classifies every Groq / Bedrock error (`services/ai/app/provider_errors.py`) and answers with a stable `reason`: `llm_auth_failed` (401/403) and `llm_model_unavailable` (404, retired model) are provider configuration errors; `llm_request_rejected` (other 4xx) is permanent too; `llm_rate_limited` (429, `Retry-After` passed on), `llm_timeout` and `llm_unavailable` (connection failure, 5xx) are transient; `llm_invalid_output` (502) is an unusable model answer. Each failure logs one `llm_provider_error` line (reason, provider status, exception type; never the provider message). The provider SDKs make one attempt per call (`LLM_MAX_RETRIES=0`, `LLM_TIMEOUT_S=20`) because BullMQ owns retries. The verification worker (`services/api/src/domain/verification/sidecar-failures.ts`) records configuration errors and rejected requests on the first attempt and fails the job with `UnrecoverableError` (still captured in the DLQ), retries invalid output once, and retries transient failures up to 3 attempts with exponential backoff from 2 s, waiting at least the provider's `Retry-After` (capped at 60 s). The run ends `failed` with that reason and the work stays unpublished. The author is told verification is temporarily unavailable and that the work is saved and private, never to update the work; web and mobile show "Verification temporarily unavailable". Once the key or the model ids are fixed, requeue the affected works from `services/api/`: `npx ts-node --transpile-only scripts/requeue-provider-failures.ts` lists them (dry run, the default), `--apply` requeues them. It only touches runs that are `failed` with `llm_auth_failed` / `llm_model_unavailable` on live works, refuses to apply unless the sidecar `/health` reports `model_check` `ok` (or `skipped`; `--force` overrides), flips each run `failed → processing` and records `work.verification.requested` in one guarded transaction, so a second run requeues nothing. Options: `--reason`, `--since <iso>`, `--post <id,id>`, `--limit <n>`. Publication stays with the worker's publish gate. Résumé parsing uses the same taxonomy: configuration errors are not retried and the résumé shows `service_unavailable`.
`npm run stack -- <command>` is the same CLI. Open <http://localhost:8080>; log in `admin@hatch.local` / `devpass123` (dev-only credentials; the hash is the committed one in `services/api/.env.development`).

Requirements: Docker Desktop (Windows/macOS) or Docker Engine (Linux), Node 22. First build takes several minutes (API image `npm ci`, web build); later starts reuse layers.

#### Linux note
Presigned upload URLs are signed for one host that **both** the api container and the browser must resolve. Docker Desktop provides `host.docker.internal` for both; on Linux set it to the machine's address: `S3_PUBLIC_HOST=$(hostname -I | awk '{print $1}') node scripts/stack/stack.mjs up`.

### Services

| Service | Role | Host port | Notes |
|---|---|---|---|
| `edge` | nginx LB: `/api`, `/socket.io` → api replicas, `/` → web | **8080** | re-resolves replicas every 5 s; retries only idempotent requests |
| `web` | static SPA (Vite build) | — | same-origin: no API URL baked in |
| `api` ×2 | `PROCESS_ROLE=api`: HTTP + Socket.IO | — | read-only rootfs, non-root, `no-new-privileges`, 1 CPU / 768 MB, 35 s stop grace |
| `worker` ×2 | `PROCESS_ROLE=worker`: 15 queue consumers + scheduler | — | same image |
| `migrate` | one-shot `prisma migrate deploy` (direct DB) | — | gates api/worker start |
| `pgbouncer` | transaction pooling, bounded waits | — | apps use it; migrations bypass it |
| `postgres` | PostgreSQL 16 + pgvector, `pg_stat_statements` | 5433 | healthcheck, slow-query log > 500 ms |
| `redis-cache` / `redis-queue` | LRU cache / AOF + noeviction queue | 6379 / 6380 | |
| `minio` + `createbuckets` | S3-compatible storage, `hatch-uploads`, `hatch-backups` | 9000 / 9001 | |
| `ai-service` | FastAPI sidecar | 8000 | provider keys optional (`services/ai/.env`); `/health` shows `llm_provider`, `app_env` and `model_check` |
| `mailhog` | SMTP catcher | 8025 | OTP emails |

### CLI

| Command | What it does |
|---|---|
| `up [--api N] [--worker N] [--no-build] [--fake-llm]` | build, start, wait healthy, enable `pg_stat_statements` |
| `status [--db]` | containers + edge readiness (+ top queries by total time) |
| `scale api=3 worker=4` | change replica counts live (the edge picks them up) |
| `smoke` | 14 checks: edge, SPA, readiness, auth, write, read, **async consumer**, cleanup (deletes the smoke work again), **upload → direct PUT → complete → CDN**, **WebSocket**, rate-limit headers, replicas |
| `chaos <fault> [--seconds N]` | inject a fault under load (admin identity) and print a per-second success/503/fail table |
| `backup` / `restore-drill` | `pg_dump -Fc` to `.local/backups`; restore into a scratch DB and compare row counts |
| `logs [service]`, `down [--volumes]` | tail logs; stop (optionally delete data) |

Fault names: `api-kill`, `worker-kill`, `redis-cache`, `redis-queue`, `postgres`, `minio`, `ai-service`.

### What has been verified on this stack

Environment: Windows 11 laptop, Docker Desktop (WSL2), everything co-located, observability profile running. Treat latencies as **lower-bound hardware**, not capacity.

#### Smoke — 13/13 pass
Includes a real presigned upload through the public MinIO address and a WebSocket handshake through the edge.

#### Fault drills (3 readers + 1 writer, 8 s healthy → fault → heal at 20 s)
| Fault | Success | Behaviour during fault | Recovery |
|---|---|---|---|
| Kill 1 api replica | 99.6 % (4 in-flight lost) | edge retries on the survivor; one 2 s p95 spike (connect timeout) | immediate |
| Kill 1 worker replica | 100 % | other worker consumes; leased job re-driven | immediate |
| Stop cache Redis | 100 % | limiter fails open; caches miss | immediate |
| Stop queue Redis | 100 % | writes ~3 s (enqueue deadline), events held in SQL outbox, `/ready` 503 | outbox drains on return |
| Stop MinIO | 100 % | feed/post path unaffected; upload completion 503 | immediate |
| Stop AI sidecar | 100 % | verification ends `failed/sidecar_unavailable` after 3 attempts | immediate |
| **Stop PostgreSQL** | 40–76 % (503 at ~40/s, **0 hard failures**) | fail-fast 503 within the pooler wait bound; sessions preserved | **1–2 s** after DB is back |

Two real defects were found by these drills and fixed here: (1) PgBouncer's default 120 s `query_wait_timeout` turned a database outage into hung requests (no 503s for ~12 s) → bounded waits; (2) the compose k6 service pointed at the edge root, so the load test measured the SPA fallback and reported a perfect result → `BASE_URL` fixed and the k6 check now requires `application/json`.

#### Load (k6 smoke, 10 VUs, 6 endpoints incl. works feed, through edge + 2 api + pooler)
median 82 ms, p95 332 ms, max 548 ms, **0 % errors**, 600 checks all green. The p95 is above the 300 ms product target on this hardware; use a production-like host before treating it as a regression or a pass.

#### Backup / restore
`pg_dump -Fc` (877 KiB) restored into a scratch database; 10 key tables matched row-for-row; all migrations present.

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Upload `PUT` fails / `complete` 503 | presign host unreachable from where the PUT runs | set `S3_PUBLIC_HOST` (Linux) |
| `npm ci` fails in the api build | `services/api/package-lock.json` out of sync (generate it with the **same npm major as the image**: run `npm install --package-lock-only` inside `node:22-alpine`) | regenerate lockfile |
| Everything 429 | one identity above 100 req/min | expected during `chaos` (single admin identity); spread real load over several accounts |
| Port in use (3000/8080/5433…) | a host-run API/dev server | stop it; the stack uses 8080 for the app |
| `smoke`/`up` warn that `127.0.0.1:8080` "is answered by another program"; checks or browser requests to `localhost:8080` fail at random (HTTP 0, connection reset, a proxy's 403 page), most often right after a rebuild | another program owns IPv4 port 8080, so Docker publishes the edge on IPv6 only; `localhost` tries `::1` first and falls back to `127.0.0.1` after 250 ms when the host is busy. On Windows this can be a `netsh interface portproxy` rule on `0.0.0.0:8080` | `smoke` pins the working address for its run. To fix it for browsers, remove that rule or free the port (check `netsh interface portproxy show all`) |
| `compose up` waits on `migrate` | schema migration failing | `docker compose -f infra/docker/docker-compose.yml logs migrate` |

### Differences from production (deliberate)
Single AZ; no TLS; MinIO instead of S3/CloudFront (so `NODE_ENV=staging` — `production` refuses a custom S3 endpoint); Postgres is a single container (no failover); queue Redis is a single instance; secrets are dev defaults; no WAF. The production config guard (`config.schema.ts`) is exercised by unit tests, not by this stack.

## Commands and verification

Run commands from the directory shown; use separate commands so one failure is not hidden by a later successful command in PowerShell.

**Automated tests are removed for now.** The unit, integration, end-to-end and AI test suites (and the Jest, Vitest and Playwright configs) were removed on 25 Oct 2026 while the app's workflow is being redesigned; they are in git under the tag `tests-archive-2026-10-25`. Restore them with `git checkout tests-archive-2026-10-25 -- services/api/src services/api/test services/api/jest.config.ts services/api/jest.integration.config.ts apps/web/src apps/web/e2e apps/web/vitest.config.js apps/web/playwright.config.js services/ai/tests` (restore only the files you need; the application code in those folders has moved on) and put the `test` scripts back in `services/api/package.json` and `apps/web/package.json`. The checks that remain are typecheck, lint, builds, the backend `node --test` suite (`services/api/test`: provider failure handling), the ai-service pytest suite (`services/ai/tests`), the `@hatch/api` route contract and mapper tests, the mobile contrast check, the release-bundle guards and the secret scan.

| Directory | Commands / intent |
|---|---|
| `services/api/` | `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` (verification failure handling and the requeue command; the BullMQ retry cases need the queue Redis on 6380 and are skipped without it) |
| `apps/web/` | `npm run lint`, `npm run build` |
| `apps/mobile/` | `npm run typecheck`; `npx expo export --platform web --platform android --output-dir ../.local/exports` |
| `apps/mobile/` | `npm run check:contrast` — WCAG AA pairs for the base and branded light/dark themes |
| `packages/api-client/` | `npm run typecheck`, `npm test` (route contract + mappers) |
| `services/sandbox-runner/` | `node --test services/sandbox-runner/test/*.test.mjs` (from the root) |
| Root | `bash scripts/ci/local.sh [area...]` — the CI: tooling, secrets, backend, api, ai, frontend, mobile, sandbox |
| Root | `node scripts/qa/screen-inventory.cjs`, `node scripts/reliability/inventory.cjs` — static inventories written to the git-ignored `.local/inventories/`, not acceptance |
| Root | `node scripts/qa/web-reference-icons.cjs --check` — generated browser paths match shared Expo exports |
| Root | `node scripts/docs/check-links.cjs` — internal documentation file/anchor validation. It runs in the CI `tooling` job |
| Root | `node scripts/stack/stack.mjs smoke|chaos|restore-drill` and `node scripts/stack/e2e.mjs` — end-to-end, fault and recovery checks on the compose stack |

## Coding and design workflow

- Prefer targeted fixes; run the relevant test, verify behavior, inspect the diff, then continue. Keep existing unrelated edits intact.
- Use DTO schemas for validation and service-level authorization. Cross-module imports go through public barrels. Do not bypass global guards to hide an auth bug.
- Keep session/query/socket state isolated across logout/login; ensure mutations invalidate related profile/feed/community/notification views.
- For effects that must survive retries, use transactions, operation/outbox records and effect-specific receipts. A Redis claim alone is not proof of a completed external effect.
- Native UI lives in `apps/mobile/src/ui` (theme, tokens, atoms) with brand overrides in `apps/mobile/src/brand/brandTheme.ts`. `apps/mobile/src/ui/theme/tokens.ts` is the hand-maintained source of colours, spacing and text variants; use semantic theme keys in components, compose existing atoms, and cover loading/empty/error/overflow states. Use accessible controls and at least 44-point touch targets.
- After changing a colour, run `npm run check:contrast -w apps/mobile`. The former design-system specs, registry and token generator were removed on 7 Nov 2026 (git history before `d7bf223`).
- Component acceptance also requires frontmatter/anatomy/token/state coverage, a matching export, registry/gallery inclusion, Dynamic Type/reduced-motion support, and visual comparisons. The historical UI target was at most 2% pixel deviation with golden fixtures; a ready harness without captured fixtures does not meet that target.
- Reference screen assets/inventory support comparisons; no pixel-accuracy claim is valid without actual comparisons. Graphik is licensed and absent; current Inter fallback is deliberate.
- Git: `main` is the integration branch; work on a short-lived branch (`feat/…`, `fix/…`, `docs/…`) and run `bash scripts/ci/local.sh` before pushing (there is no hosted CI workflow). Conventional-commit messages (`feat:`, `fix:`, `docs:`, `chore:`). Do not push to `main` directly. Nothing is deployed. Consult `services/api/AGENTS.md` for agent-specific rules.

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

Do not paste secrets into logs. The API uses redacted Pino logging and request IDs. The local Prometheus/Grafana/Tempo observability stack (`--profile observability`, `infra/observability/`) was removed on 25 Oct 2026 along with the other dormant tooling (git tag `tooling-cleanup-2026-10-25`); the API still exposes `/metrics` (port 9464) if a scraper is pointed at it by hand.

## Build, release and recovery workflow

CI is local only: `bash scripts/ci/local.sh` runs one check per changed area (backend typecheck, lint and tests, frontend lint and build, mobile typecheck, web and Android exports and the release-bundle guard and contrast check, `@hatch/api` typecheck and tests, docs and scripts, secret scan), picking the areas changed against `origin/development`. `--install-hook` installs it as a `pre-push` git hook so it runs automatically before every push. GitHub Actions (`ci.yml`, `image.yml`) was removed on 25 Oct 2026 — the account's $0 usage budget blocked every job before it could start (archived under git tag `github-actions-archive-2026-10-25`). There are no test suites at the moment (see above) and no deployment pipeline: the project is in development only.

The API Dockerfile builds with `services/api/` context and its lockfile. Build locally with `docker build -f infra/docker/Dockerfile.api -t hatch-api:local services/api`. Expo export checks bundles; it does not create an installed Android app or establish real-device readiness.

Before any approved release: build/test the final candidate, record immutable digests/migration version, verify production config without exposing secrets, review the infrastructure plan, and execute the [release checklist](QUALITY.md#release-checklist). Public client hosting/build distribution requires its own selected provider and production configuration.

Operational diagnostics should first inspect readiness, API errors, queue depth/age, pending outbox and dead letters without changing data. Restore drills use a fresh isolated database/bucket and compare records/object bytes plus user journeys. Rollback must use a previously verified compatible artifact and account for additive migrations. RTO/RPO, provider backup retention, on-call routing and queue-loss reconciliation are not yet accepted production guarantees. `services/api/scripts/` contains debugging, DLQ/reliability and load tools; inspect each tool before executing it against shared services.

## Incident response

These are investigation steps, not authorization to mutate production. Record the alert, candidate artifact, timestamps and request IDs. Use the environment's confirmed on-call owner; that owner and alert delivery remain TODO for production.

| Alert / symptom | First checks | Recovery decision |
|---|---|---|
| API down / high 5xx | `/api/v1/ready`, process/service events, dependencies and sanitized logs | Compare with last known good artifact; rollback only after approval and compatibility review |
| API latency | Per-route RED traces, DB pool/query time, CPU, external calls | Identify the bottleneck before scaling; record p95/p99 and data/request mix |
| Queue backlog / worker down | Worker process role, Redis connectivity/memory, oldest job and pending outbox age | Restore connectivity/consumer first; approved scaling must preserve receipt/cutover assumptions |
| AI provider key / model broken | Sidecar `/health` `model_check`, `llm_provider_error` log lines, runs `failed` with `llm_auth_failed` / `llm_model_unavailable` | Fix the key or the `GROQ_MODEL*` ids, wait for `model_check` `ok`, then `npx ts-node --transpile-only scripts/requeue-provider-failures.ts` (dry run) and `--apply` |
| Dead letters | From `services/api/`, `npx ts-node scripts/replay-dlq.ts --list`; inspect error cause and source state | Replay only scoped events whose effects can safely retry; never blindly purge or replay everything |
| Socket storm | Active connection count, account isolation and reconnect rate | Confirm client backoff and server limits before changing capacity |
| Counter drift | Current source rows versus derived counters, receipt and reconciliation evidence | Investigate missing/duplicate effects; source reconciliation and receipt rollout require a reviewed plan |
| Redis memory / queue loss | Distinguish LRU cache from noeviction queue; persistence, volume and backlog | Cache loss is harmless. For queue loss run `npx ts-node scripts/replay-outbox.ts --since <loss time − 5 min>` (dry run), then `--apply`: it re-delivers outbox rows and consumers are replay-safe |
| Media failure | Presign/complete status, ownership/readiness, signature host, bucket/CORS and object bytes | Fix the identified configuration/lifecycle issue; preserve objects while diagnosing |

Alert thresholds (now archived with the rest of the observability stack, git tag `tooling-cleanup-2026-10-25`) lived in `infra/observability/alerts.yml`; provider SLOs and whole-app performance targets have not been operationally accepted. A repository-relative runbook annotation must be turned into a reachable documentation URL when configuring real alert delivery.

Production deployment, credential changes, destructive operations, billing/DNS/infrastructure changes and commit/push require explicit authorization. This document describes the workflow; it does not supply that authorization.
