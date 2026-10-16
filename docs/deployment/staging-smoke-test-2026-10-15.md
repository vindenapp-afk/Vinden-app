# Staging smoke test and release-readiness audit — 2026-10-15

**Status: PASS WITH KNOWN ISSUES**

**Not yet ready for full sign-off.** The deployment, signed-out journeys and security checks pass on the live stack. No signed-in user journey has been exercised in a browser on staging, and the API allows cross-origin requests from any site.

| | |
|---|---|
| Run | 2026-10-15, 00:53–00:58 UTC (06:23–06:28 IST) |
| Source | `main` @ `a49366d62ea4578c72d9f985e85efefd5a16fc8e`, worktree `.local/wt-admin` clean. Main checkout `chore/codebase-cleanup` @ `2a6ecea` (PR #11) clean apart from this report. |
| Environment | AWS `756148745844`, `ap-south-1`, run as the staging operator's IAM user (name redacted). URL `https://drz54yqbiwoeg.cloudfront.net` |
| API | Service `hatch-api` on **`hatch-api:2`**, image `sha256:4633f29778532a286abdf0ba2c333886cc3113d2a8478917ffc7eb0eb69f1151` (ECR tag `e6bdc25…`). Recovery revision `hatch-api:3` ACTIVE. |
| Frontend | Built from `2e77a92`. `frontend/` and `packages/` are unchanged between `2e77a92` and `a49366d`. |

**Counts (this audit):** 53 PASS · 2 FAIL (both the same issue, #1) · 7 NOT TESTED / BLOCKED · 1 N/A.
- PASS = 12 deployment checks + 37 live audit checks + 4 test commands.
- Earlier authentication runs, not repeated: 9 PASS.

## 1. Deployment health (read-only): 12/12 PASS

| Check | Result |
|---|---|
| Identity, region, cluster `hatch` (3 services, 3 tasks) | PASS |
| `hatch-api` on `:2`, desired / running / pending 1/1/0, PRIMARY `COMPLETED`, 0 failed | PASS |
| Task `74492f01…` RUNNING / HEALTHY with the expected digest | PASS |
| Load-balancer target `10.0.61.8` healthy (only target) | PASS |
| `/api/v1/health` 200 `ok` | PASS |
| `/api/v1/ready` 200: database, `redis_cache`, `redis_queue` up | PASS |
| `/`, `/events`, `/jobs`, `/community`, `/profile` return 200 HTML with the app root | PASS |
| Logs during the audit: api 0 errors and 0 warnings; worker 297 lines, 0 errors, queues failed=0; ai 0 errors | PASS |
| CloudWatch alarms 22/22 OK | PASS |
| `hatch-worker:1`, `hatch-migrate:1`, `hatch-ai:1` unchanged, 0 `ADMIN_*` references | PASS |
| `hatch-api:3` ACTIVE (0 `ADMIN_*` references) | PASS |
| Terraform state unchanged (version `dVfKUWow…`, serial 10, no lock); RDS, Redis, CloudFront and the SPA function healthy and deployed | PASS |

## 2. Authentication: previously completed, not repeated

| Source | Check | Result |
|---|---|---|
| Earlier run (operator's terminal, hidden prompt) | Valid admin login; authenticated `GET /auth/me`; authenticated `GET /auth/sessions`; logout; reusing the logged-out token rejected | 5/5 PASS |
| Earlier run (agent) | Unauthenticated `/auth/me` and `/auth/sessions` → 401; forged token → 401; admin email + wrong password → 401 | 4/4 PASS |

## 3. Frontend ↔ backend integration (headless Chromium + direct HTTP)

| Check | Result |
|---|---|
| Signed-out load makes no failing API calls | PASS |
| Stored expired or forged token: `/auth/me` → 401, the app removes `hatch:auth-token` and shows sign-in | PASS |
| After reload the app stays signed out (stale token not reused) | PASS |
| Wrong credentials: staging API returns 401, the inline alert "Invalid email or password" appears, no token is stored | PASS |
| All browser requests go to `drz54yqbiwoeg.cloudfront.net`; none to production, `vindenapp.com` or Vercel | PASS |
| 0 uncaught exceptions, 0 console errors apart from the deliberate 401s, 0 unexpected 4xx/5xx, 0 mixed-content requests | PASS |
| Response parsing and rendering of signed-in data | **NOT TESTED** (needs a session) |
| Logout clearing client state in the UI | **NOT TESTED** in the browser. The API side passed in the earlier run. |

## 4. Core journeys

| Journey | Result |
|---|---|
| Landing page shows sign-in ("Login or Signup") | PASS |
| Form validation: invalid email keeps Continue disabled; a valid email enables it; empty password keeps it disabled | PASS (3) |
| Google sign-in button hidden (not configured) | PASS |
| Signed-out deep links `/home`, `/events`, `/jobs`, `/community`, `/profile`, `/settings`, `/notifications`, `/work` reach the sign-in gate with no error boundary; refresh works | PASS (9) |
| Mobile layout (Playwright "iPhone 13"): no horizontal overflow, form visible | PASS |
| Signed-in home feed, posts, profile, jobs, events, communities, messaging, notifications, settings | **NOT TESTED**: no browser session without repeating the real-password login, which needs separate approval |
| Media upload end to end (presigned PUT, then CDN) | **NOT TESTED**. The S3 CORS and private-bucket checks passed on 15 Oct. |
| Signed-in realtime events | **NOT TESTED**. The WebSocket upgrade through CloudFront passed on 15 Oct. |
| AI features (api → ai with the Groq key) | **NOT TESTED** (needs a session) |
| Email OTP signup and password reset; push; Google sign-in; Pinecone job matching | **NOT TESTED**: disabled or not configured in staging by design |

## 5. Security and regression

| Check | Result |
|---|---|
| Unauthenticated `GET` → 401 for `/feed/home`, `/notifications`, `/jobs`, `/jobs/saved`, `/search`, `/settings/account`, `/companies/mine`, `/auth/sessions`; no stack traces | PASS (8) |
| Forged bearer token → 401 | PASS |
| Malformed login body → 422 validation error (no login attempted) | PASS |
| Live JS bundle scan (128 files, 982 KB): no AWS keys, private keys, Groq keys, password hashes, database or Redis URLs, JWTs or production domain | PASS |
| No token or authorization header in the browser console | PASS |
| **CORS from a foreign origin** (`https://evil.example`): preflight 204 and GET both return `Access-Control-Allow-Origin: *` | **FAIL** (issue 1) |
| No new server errors or alarms during testing | PASS |

Only 2 login calls were made in total, both to non-admin or failing paths: 1 made-up address here plus the earlier wrong-password check. The rate limit (5 per 15 min) was never reached. No load, brute-force or destructive tests were run.

## 6. Automated tests

| Command / source | Exit | Summary |
|---|---|---|
| CI run `38656513318` on `a49366d` (GitHub Actions) | success | 10/10 jobs: Backend (typecheck, lint, unit); Backend integration + fresh migrations; Backend release image; Frontend (lint, tests, build); Mobile; Design system; Terraform; gitleaks; AI service. Full stack (compose) passed its smoke test, API and browser user journeys (sign-in, post, notifications, sign-out, every route), replica-kill drills, k6 load smoke and the backup/restore drill. |
| `node --test scripts/aws/tf.test.mjs` | 0 | 13/13 |
| `node --test scripts/aws/staging-admin.test.mjs` | 0 | 17/17 |
| `jest --runInBand src/modules/identity src/lib/auth src/lib/config` (backend) | 0 | 7 suites / 75 tests |
| Live audit script (scratchpad, not committed) | 0 | 39 checks: 37 PASS, 2 FAIL (both issue 1). Log and screenshots in `.local/staging-recovery/` (git-ignored, access-restricted). |

The full suites were not re-run locally, because CI ran them all on this exact commit.

## 7. Issues

| # | Severity | Issue | Evidence / reproduction | Smallest safe fix (not applied) |
|---|---|---|---|---|
| 1 | **Medium** | Staging API allows cross-origin requests from **any** site | `curl -i -X OPTIONS -H "Origin: https://evil.example" -H "Access-Control-Request-Method: GET" https://drz54yqbiwoeg.cloudfront.net/api/v1/auth/me` returns 204 with `access-control-allow-origin: *`. Cause: `backend/src/main.ts` calls `enableCors()` for every origin when `CORS_ORIGINS` is empty and `NODE_ENV !== 'production'`, and staging runs `NODE_ENV=staging` with `CORS_ORIGINS=""`. **Impact is limited:** sessions are bearer tokens in `localStorage` (no cookies), so a foreign site can't make authenticated calls without first stealing a token. | Set `CORS_ORIGINS=https://drz54yqbiwoeg.cloudfront.net` in `hatch/staging/app` (a secret write) and roll the api service; the web app is same-origin and keeps working. A follow-up code change could treat `staging` like `production` (closed by default). Needs approval. |
| 2 | Low | The running API image (`e6bdc25`) is older than `main` and lacks PR #12's config hardening (blank `ADMIN_*` treated as unset, hash-format check at boot) | `aws ecr describe-images` shows the digest tagged `e6bdc25…`. `git diff e6bdc25..main -- backend/src` changes only `config.schema.ts` (non-test). The current secret values are valid, so behaviour today is unaffected. | Build and push the API image from `main`, then a reviewed Terraform plan with the new `api_image_digest`, then an api rollout. |
| 3 | Low | `/api/v1/health` reports `version: "dev"` | `IMAGE_TAG` isn't set in the Terraform task definitions, so you can't tell from outside which build is serving. | Add `IMAGE_TAG` to the task-definition environment in Terraform. |
| 4 | Info | Startup warning `Unsupported route path "/api/v1/*"` (path-to-regexp) | 3 lines on every boot | Code clean-up: a named wildcard in the middleware route. |
| 5 | Info | AI image has unpatched Debian OS findings (56 HIGH, 2 curl CRITICAL in the ECR scan) | Accepted for staging only | Rebuild on a patched base before production. |

## 8. Not tested and why

- **Every signed-in browser journey:** feed, posts, profile, jobs, events, communities, messaging, notifications, settings, uploads, signed-in realtime events, AI calls, UI logout. They need a browser session, and repeating the real admin login was out of scope without separate approval. They're covered on `a49366d` by CI's full-stack browser journeys against a local stack, but **not on staging**.
- **Email OTP, password reset, push, Google sign-in, Pinecone matching:** not configured in staging.
- **Role-based access:** not applicable; there are no platform-wide roles (community, company and chat admin roles are per membership).

## 9. Remaining blockers, in priority order

1. **Signed-in staging journeys have no evidence yet.** Approve one operator-run, read-mostly browser pass as the admin (sign in, home feed, profile, jobs, events, communities, notifications, settings, sign out), with the password typed into a hidden prompt. Leave out post creation unless writing test data is approved.
2. **Issue 1 (open CORS):** approve the `CORS_ORIGINS` secret change and an api rollout, or accept the risk for staging and record that decision.
3. **Issue 2 (image drift):** rebuild the image from `main` before production, or before relying on the boot-time admin validation.

## 10. Recommendation

The infrastructure, deployment, rollback path, signed-out behaviour, session-expiry handling and API protection all pass on staging. **Do not sign off as fully verified** until blocker 1 has evidence and blocker 2 is fixed or explicitly accepted.

No deployments, infrastructure changes, credential changes or code changes were made during this audit.
