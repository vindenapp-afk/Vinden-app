# ACTIVE PLAN — Replace Clerk with local JWT auth (Phase 1: single admin)

> Earlier sections (repo restructuring; the M0–M9 integration roadmap) are done /
> preserved below. This is the current task.

## Context

The backend authenticates every non-`@Public()` route via `ClerkAuthGuard` →
`ClerkService.verifySessionToken`, which only accepts a real Clerk JWT (or
`loadtest:<id>` when `LOAD_TEST_AUTH_BYPASS=true`). The user is **pivoting away
from Clerk** (setup friction) and wants:

1. A single hard-coded **admin (email + password)** to start, so frontend M1–M9
   wiring can proceed against a real authenticated identity.
2. **Google sign-in later**, with no rework of the auth layer when it lands.
3. The stack eventually hosted with **Cloudflare** in the picture — so the auth
   primitives must be **edge-portable** (run identically on Node and on Workers).

**Approach:** a small, dependency-free local-JWT auth layer.
- **HS256 JWT** signed/verified with **Web Crypto** (`globalThis.crypto.subtle`) —
  no `jsonwebtoken`/`jose`; identical code on Node 22 and Workers.
- **PBKDF2-SHA256** password hashing via Web Crypto — no `bcrypt` (native binding,
  no Workers).
- Stateless tokens (no server session store).
- **Google path (Phase 2, not now):** `POST /auth/google` verifies a Google ID
  token against Google's JWKS with the same Web-Crypto verify helper and issues
  the **same** local JWT — zero downstream change.
- Clerk config/code is **left in place but unused** this phase; a follow-up ADR
  removes `@clerk/backend`, `ClerkModule`, `webhook.controller`, and the Clerk
  session endpoints.

**Single integration point:** `ClerkService.verifySessionToken` gets one new
branch (try local-JWT verify → return `{ sub: clerkId, email, sessionId:'local' }`).
Because the HTTP guard **and** the realtime gateway both call that method,
**neither `auth.guard.ts` nor `realtime.gateway.ts` changes.** The admin user row
uses `clerkId = 'local_admin'`, so the existing lookup-by-`clerkId` works and
**no Prisma migration is needed.**

## Backend changes

### New — `backend/src/lib/auth/` (`@Global` module, no deps)
| File | Purpose |
|---|---|
| `token.util.ts` | `signJwt(payload, secret, ttlSec)` / `verifyJwt(token, secret) → payload \| null`. HS256 via `crypto.subtle`; base64url helpers; checks `exp`. |
| `password.util.ts` | `hashPassword(plain) → "pbkdf2$<iter>$<saltB64url>$<hashB64url>"` / `verifyPassword(plain, stored) → boolean` (PBKDF2-SHA256, ~210k iters, timing-safe compare). |
| `auth-token.service.ts` | `AuthTokenService` (injects `HatchConfigService`): `issue({ userId, clerkId, email }) → string`; `verify(token) → { sub, uid, email } \| null`. `sub` = `clerkId`. |
| `auth.module.ts` + `index.ts` | `@Global` module providing/exporting `AuthTokenService`. Registered in `app.module.ts` imports. |
| `token.util.spec.ts`, `password.util.spec.ts` | round-trip, tamper, expiry; hash/verify, wrong password. |

### Edited
| File | Change |
|---|---|
| `src/lib/clerk/clerk.service.ts` | Inject `AuthTokenService`. In `verifySessionToken`, after the `loadtest:` branch: `const p = this.authTokenService.verify(token); if (p) return { sub: p.sub, email: p.email, sessionId: 'local' }`. Nothing else. |
| `src/modules/identity/local-auth.service.ts` *(new)* | `LocalAuthService.login({email,password})`: `ADMIN_*` unset → `ServiceUnavailableException`; email/password mismatch (`verifyPassword`) → `UnauthorizedException`; else `prisma.user.upsert({ where:{ clerkId:'local_admin' }, create:{ id: generateId(), clerkId:'local_admin', primaryEmail, firstName:'Admin', accountStatus:'active', isOnboardingComplete:true, onboardingStep:5 }, update:{} })`; `token = authTokenService.issue({userId:user.id, clerkId:user.clerkId, email})`; `routing = identityService.getRoutingDecision(user.id)`; return `{ token, ...routing }`. |
| `src/modules/identity/identity.controller.ts` | Add `@Public() @SkipOnboardingCheck() @Post('login') @HttpCode(200) login(@Body() b: LoginDto)`. |
| `src/modules/identity/schemas/auth.schema.ts` | `loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) })` + `LoginDto`. |
| `src/modules/identity/identity.module.ts` | Add `LocalAuthService` to `providers`. |
| `src/modules/identity/identity.service.ts` | `listSessions` / `revokeSession`: early-return empty/no-op when `clerkUserId.startsWith('local_')` (Settings→Security must not 500 for the admin). |
| `src/lib/config/config.schema.ts` | Add `JWT_SECRET: z.string().min(32).default('dev-insecure-jwt-secret-change-me-0000000')` (name matches the unused var already set in `test/setup/test-containers.ts:32`); `ADMIN_EMAIL: z.string().email().optional()`; `ADMIN_PASSWORD_HASH: z.string().optional()`. `superRefine`: production rejects the default `JWT_SECRET` (mirrors the `AI_SERVICE_TOKEN` guard). |
| `src/lib/config/config.schema.spec.ts` | Add real `JWT_SECRET` to `base`; add one test: production rejects the default `JWT_SECRET`. |
| `backend/scripts/hash-password.ts` *(new)* | `ts-node scripts/hash-password.ts '<plaintext>'` → prints the `pbkdf2$…` string for `ADMIN_PASSWORD_HASH`. |
| `backend/.env.development` | Add `JWT_SECRET`, `ADMIN_EMAIL=admin@hatch.local`, `ADMIN_PASSWORD_HASH=<hash of a known dev password>`. |
| `backend/.env.example` | Same with placeholders + a comment pointing at `scripts/hash-password.ts`. |
| `src/modules/identity/local-auth.service.spec.ts` *(new)* | unconfigured → 503; bad password → 401; good → upsert + `{token, route, user}`. Mock prisma/config/AuthTokenService/IdentityService. |

## Frontend changes

| File | Change |
|---|---|
| `src/services/identity.js` *(new)* | `login(client, {email,password}) → POST /auth/login`; `fetchMe(client) → GET /auth/me`. |
| `src/state/AuthProvider.jsx` | Small edit to the existing stub: add `signIn({email,password})` → `POST /auth/login` → `persist(res.token)` + apply `res.route`/`res.user` + `status='authenticated'`. Keep `getToken` (localStorage), `refresh` (`/auth/me`), `clearToken`/`signOut`, `finishOnboarding` (PUT `/onboarding/profile-base` + POST `/onboarding/complete`). No Clerk. |
| `src/features/auth/LoginScreen.jsx` *(new)* | Email + password in `PhoneShell` (reuse `Logo`, Radix form fields, matches `LandingStep` styling). Calls `useAuth().signIn`; inline error on 401. |
| `src/features/auth/` — delete | `AuthFlow.jsx`, `AuthFlow.test.jsx`, `LandingStep.jsx`, `VerifyOtpStep.jsx`, `CreatePasswordStep.jsx`, `AccountCreatedStep.jsx`, `LoginPasswordStep.jsx` (only `App.jsx` imports `AuthFlow`; verified). |
| `src/App.jsx` | Replace the `usePersistedState('phase')` gate with `useAuth()`: `loading→<RouteFallback>`, `anonymous→<LoginScreen>`, `route==='onboarding'→<OnboardingFlow onComplete={d=>finishOnboarding(d)}>`, else the existing `<BrowserRouter>` (routes + mock prop-drilling unchanged — M2–M9 removes those). |
| `src/features/onboarding/OnboardingFlow.jsx` | No change; `App.jsx` wires its `onComplete` to `finishOnboarding`. |

Clerk deps were already removed from `frontend/package.json` earlier this session.

## Docs

- `docs/decisions/0008-replace-clerk-with-local-jwt-auth.md` *(new)* — Clerk out, local JWT in, edge-safe primitives (Web Crypto HS256 + PBKDF2), Phase-2 Google path, Cloudflare-hosting rationale, and the Clerk-removal follow-up list.
- Update PRD §13 (Auth & authorization), `docs/architecture/system-architecture.md` auth section, `backend/CLAUDE.md` / `AGENTS.md` "Auth" bullet.

## Verification

1. **Backend unit:** `cd backend && npm run typecheck && npm test` — existing 861 pass + new specs (token/password/local-auth ~10). `npm run lint` clean.
2. **Config guard:** the new `config.schema.spec.ts` case passes; `test/setup/test-containers.ts` already sets `JWT_SECRET`, so integration tests (`npm run test:integration`) are unaffected.
3. **Frontend:** `cd frontend && npm run build && npm run lint && npm test` — ~82 pass (5 fewer after deleting `AuthFlow.test.jsx`; confirm nothing else imports the deleted files).
4. **End-to-end (manual):**
   - `cd backend && npx ts-node scripts/hash-password.ts 'devpass123'` → paste into `.env.development` `ADMIN_PASSWORD_HASH`; set `ADMIN_EMAIL=admin@hatch.local`, `JWT_SECRET=<32+ random>`.
   - `docker compose -f ../infra/docker/docker-compose.yml up -d` → `npx prisma migrate deploy` (no new migration) → `npm run prisma:seed` → `npm run dev`.
   - `cd frontend && npm run dev` → open :5173 → log in `admin@hatch.local` / `devpass123` → lands on Home → real `GET /feed/home` renders (empty or seeded) → reactions round-trip → reload keeps the session → sign-out returns to `<LoginScreen>`.
   - `curl -s localhost:3000/api/v1/auth/login -H 'content-type: application/json' -d '{"email":"admin@hatch.local","password":"devpass123"}'` returns `{ token, route, user }`; that token on `GET /api/v1/auth/me` returns the routing decision.

## Out of scope (this phase)
- Removing `@clerk/backend`, `ClerkModule`, `webhook.controller`/`webhook.service`, and the `/auth/sessions` Clerk endpoints (separate cleanup ADR).
- Google sign-in (Phase 2 — `POST /auth/google`).
- User registration / password reset / refresh tokens / multi-user local auth.
- Rate-limiting the login route beyond the global interceptor.

---
---

# DONE — Repository restructuring (audit → reorganize → PRD → validate)

## Context

`d:/Vinden-app` is three projects concatenated into one repo (`84eb835` initial commit):
`backend/` (NestJS API), `frontend/` (Vite + React web SPA), `Hatch DS/` (Expo/RN design
system, `@hatch/ui`). It reads as unstructured because: ~25 large planning/architecture/
deployment `.md` files sit loose at `backend/` root; a design-system folder name has a
space; obsolete leftovers remain from a since-deleted nested Expo app; there is no PRD
and no single docs home. The code itself is mostly fine — `backend/src` is an idiomatic
NestJS modular monolith and `frontend/src` is already feature-organised.

**Goal:** a clean, obvious layout — *where is the backend / frontend / design system /
docs / tests / config / PRD?* answerable at a glance — **without changing any runtime
behaviour** (861 backend tests, 87 frontend tests, both builds stay green).

### Decisions taken with the user
- **Backend internals: unchanged.** `src/{modules,lib,common,workers}` is already the
  clean NestJS structure; `tsconfig`/`jest` path aliases, the ESLint barrel rule,
  `nest-cli.json` and CI all depend on it. The generic `controllers/services/models/…`
  template is an Express/Django idiom that fights NestJS — not applied.
- **Frontend internals: light reorg** to match the target template (below).
- **PRD: full**, 27 sections, synthesised from the real product spec + code.
- Design system already exists (`@hatch/ui`) — **preserve and rename**, do not recreate.

## Audit summary (what each area is / what's wrong)

| Area | Verdict |
|---|---|
| `backend/src/{modules,lib,common,workers}`, `prisma/`, `test/`, `infra/`, `scripts/`, `ai-service/` | Idiomatic, coupled to configs + CI (`backend/.github/workflows/pr.yml` runs from `backend/` and references `infra/…`, `ai-service/…`). **Leave in place.** |
| `backend/` root: `Readme.md` (126 KB product spec), `Hatch_Architecture.md` (90 KB), `Hatch_Development_Plan.md`, `Hatch_Stage2_Implementation_Plan.md`, `Hatch_Tech_Stack_and_Procurement.md`, `DEPLOY_APP_GUIDE.md`, `deployment_aws*.md` ×2, `RUNBOOK.md`, `implementation_plan*.md` ×9, `Implementation_stage_7_hatch.txt`, `test.md` | Project-level docs dumped next to code. **Move to `docs/`.** Not referenced by any build/CI/script (verified). |
| `backend/api_guide/stage-*.md` ×9 | Per-stage API guides → **`docs/api/`**. |
| `backend/vinden/` (2 md), `backend/docs/disaster-recovery.md` | → `docs/`. |
| `backend/{diag-workers,inspect_svix,inspect_svix2}.ts` | One-off debug scripts at repo root, **zero references** (not in `tsconfig` include, not in `package.json`, not lint-globbed). → `backend/scripts/debug/` (moved, not deleted). |
| `backend/.expo/` (+ `dev/logs/export.log`) | Dead leftover from the removed nested Expo app. **Delete (`git rm`).** |
| `backend/CLAUDE.md`, `backend/AGENTS.md` | Agent-convention files — **stay** at `backend/` (fix 1 stale doc link). |
| `backend/eslint.config.mjs` | `ignores: [… 'frontend/' …]` — stale (nested app gone). Cosmetic remove. |
| `frontend/src/api/` | API client + ported domain modules. → **rename `src/services/`** (matches template). Only 6 importers. |
| `frontend/src/auth/` + provider wiring in `main.jsx` | → **`src/state/`** (`AuthProvider.jsx`, `ApiProvider.jsx`, new `queryClient.js` extracted from `main.jsx`). |
| `frontend/src/config.js`, `frontend/src/a11y/` | → **`src/utils/`**. |
| `frontend/src/{components,features,hooks,test}` | Already clean. **Leave.** `components/` stays flat (~30 shared primitives; splitting = 60-file import churn for little gain — documented decision). |
| `frontend/src/data/` (15 mock files) | **Transitional** — shrinks to zero across integration M2–M9. Leave in place; documented. |
| `frontend/README.md` (62 KB screen spec) | Body → `docs/product/frontend-screens.md`; replace with a short run-oriented README. |
| `frontend/TESTING.md` | Frontend-specific dev doc — **stays**. |
| `Hatch DS/` | `@hatch/ui` design system. **Rename → `design-system/`** (`git mv`; standalone package, no path importers — only 2 mentions, both in root `README.md`). |
| `Hatch DS/{atoms,components,docs}/` | **Empty** leftover dirs (real code in `src/`). Remove. |
| `Hatch DS/*.md` (README, CONTRIBUTING, INDEX, DEFINITION_OF_DONE, HANDOVER, CHANGELOG, CLAUDE.md) | Package docs — **stay** inside `design-system/`. |
| `*/dist/` | Build output, git-ignored. Delete on disk for cleanliness; no tracked change. |
| Nested `.github/workflows` in `backend/`, `frontend/`, `Hatch DS/` | GitHub only runs root `.github/` — these are currently inert. **Out of scope** (activating CI = behaviour change). Noted as a finding + ADR. |

## Target structure

```text
Vinden-app/
├── README.md                     # rewritten: monorepo map + quick start
├── docs/                         # NEW — all project-level documentation
│   ├── README.md                 # doc index
│   ├── PRD/hatch-prd.md          # NEW — full PRD (27 sections)
│   ├── architecture/             # system-architecture.md, tech-stack.md, ai-service.md
│   ├── api/                      # README.md (+ Swagger pointer) + stage-0-1.md … stage-9.md
│   ├── product/                  # hatch-product-spec.md, frontend-screens.md, vinden-verification.md
│   ├── setup/README.md           # NEW — local dev for all packages
│   ├── deployment/               # aws.md, aws-beginner-guide.md, deploy-app-guide.md, runbook.md, disaster-recovery.md
│   ├── development/              # development-plan.md, testing.md, history/ (stage plans, kept as-is)
│   └── decisions/                # NEW — ADRs 0001-000N
│
├── backend/                      # NestJS API — internals UNCHANGED
│   ├── src/{modules,lib,common,workers}/  ·  prisma/  ·  test/  ·  infra/  ·  ai-service/
│   ├── scripts/  (+ scripts/debug/ ← the 3 stray *.ts)
│   ├── CLAUDE.md  AGENTS.md  README.md(NEW short)
│   └── package.json  tsconfig*  nest-cli.json  jest*  eslint.config.mjs  .env.example  .env.development
│
├── frontend/                     # Vite + React web SPA
│   ├── src/
│   │   ├── main.jsx  App.jsx  index.css
│   │   ├── components/  features/  hooks/  data/(transitional)  test/
│   │   ├── services/   ← was src/api/  (client, ApiError, feed, engagement, feed.hooks, …)
│   │   ├── state/      ← AuthProvider, ApiProvider, queryClient
│   │   └── utils/      ← config.js, a11y/
│   ├── reference/expo-api-lib/   # port reference (unchanged)
│   ├── public/  ·  README.md(short)  ·  TESTING.md
│   └── package.json  vite.config.js  vitest.config.js  .oxlintrc.json
│
└── design-system/               # was "Hatch DS/" — @hatch/ui, internals UNCHANGED
    ├── src/{theme,atoms,components}/  tokens/  specs/  scripts/  evals/  examples/
    └── README.md  CONTRIBUTING.md  INDEX.md  DEFINITION_OF_DONE.md  CHANGELOG.md  HANDOVER.md  CLAUDE.md
```

## Execution steps

All file moves use **`git mv`** (preserves history). Order matters — moves first, then reference fixes, then validation.

### 1. `docs/` scaffold + move project docs
- `mkdir docs/{PRD,architecture,api,product,setup,deployment,development/history,decisions}`.
- `git mv` per the audit table. Representative:
  - `backend/Readme.md` → `docs/product/hatch-product-spec.md`
  - `backend/Hatch_Architecture.md` → `docs/architecture/system-architecture.md`
  - `backend/Hatch_Tech_Stack_and_Procurement.md` → `docs/architecture/tech-stack.md`
  - `backend/Hatch_Development_Plan.md` → `docs/development/development-plan.md`
  - `backend/test.md` → `docs/development/testing.md`
  - `backend/DEPLOY_APP_GUIDE.md`, `backend/deployment_aws*.md`, `backend/RUNBOOK.md`, `backend/docs/disaster-recovery.md` → `docs/deployment/`
  - `backend/api_guide/stage-*.md` → `docs/api/`
  - `backend/implementation_plan*.md`, `backend/Hatch_Stage2_Implementation_Plan.md`, `backend/Implementation_stage_7_hatch.txt`, `backend/vinden/implementation_plan_vinden.md` → `docs/development/history/` (renamed to `stage-N-*.md` / `*.md`)
  - `backend/vinden/vinden-ai.md` → `docs/product/vinden-verification.md`
  - `frontend/README.md` (body) → `docs/product/frontend-screens.md`
- Remove now-empty `backend/api_guide/`, `backend/vinden/`, `backend/docs/`.
- `ai-service/Research.md` + `ai-service/vinden-verification-scoring-system.md` → **stay** (service-local), linked from `docs/architecture/ai-service.md`.

### 2. Write new docs
- `docs/README.md` — index/table of every doc + one-line purpose.
- `docs/PRD/hatch-prd.md` — **full PRD**, 27 sections (list in "PRD contents" below). Source: `docs/product/hatch-product-spec.md`, `docs/product/frontend-screens.md`, `docs/architecture/*`, `docs/product/vinden-verification.md`, and the code (`backend/src/modules/*`, `prisma/schema.prisma`). Clearly marks **existing** vs **proposed** functionality.
- `docs/setup/README.md` — consolidated local-dev (Docker infra, backend `.env` + `prisma migrate` + `seed` + `dev`, ai-service uvicorn, frontend `dev` w/ proxy, design-system `expo start`). Reuses the commands already in root `README.md` / `backend/CLAUDE.md`.
- `docs/api/README.md` — "runtime API docs = Swagger at `/api/docs`; the `stage-*.md` files are the design-time guides."
- `docs/architecture/ai-service.md` — short overview + pointers into `backend/ai-service/`.
- `docs/decisions/` ADRs:
  - `0001-monorepo-of-three-packages.md`
  - `0002-keep-nestjs-modular-layout.md` (why the generic template was not applied)
  - `0003-web-client-is-the-vite-react-spa.md` (nested Expo app removed, see 0005)
  - `0004-defer-web-authentication.md` (Clerk seam; `VITE_DEV_TOKEN`)
  - `0005-removed-nested-expo-app.md` (git `84eb835`; `lib/*` kept at `frontend/reference/expo-api-lib/`)
  - `0006-inert-nested-github-workflows.md` (finding; not fixed this pass)

### 3. Rename design system
- `git mv "Hatch DS" design-system`.
- Fix the 2 references in root `README.md`. Its internal files use relative paths only — nothing else to change.
- `rmdir` the empty `design-system/{atoms,components,docs}`.

### 4. Backend tidy (no code changes)
- `git mv backend/{diag-workers,inspect_svix,inspect_svix2}.ts backend/scripts/debug/` + add `backend/scripts/debug/README.md` ("one-off diagnostics; not wired to `package.json`").
- `git rm -r backend/.expo`.
- `backend/eslint.config.mjs`: drop the stale `'frontend/'` entry from `ignores`.
- New short `backend/README.md`: what it is, run commands, "docs → `../docs/`".
- Fix stale doc links in `backend/CLAUDE.md` / `backend/AGENTS.md` (they point at `Readme.md` etc. now under `docs/`).

### 5. Frontend reorg (≈8 edited files + moves)
- `git mv src/api src/services`.
- `git mv src/auth/AuthProvider.jsx src/state/AuthProvider.jsx`; `git mv src/services/ApiProvider.jsx src/state/ApiProvider.jsx`; new `src/state/queryClient.js` (the `QueryClient` config lifted out of `main.jsx`).
- `git mv src/config.js src/utils/config.js`; `git mv src/a11y src/utils/a11y`.
- Update imports (all mechanical, verified importer set):
  - `src/main.jsx` — `./auth/AuthProvider` → `./state/AuthProvider`; `./api/ApiProvider` → `./state/ApiProvider`; inline `QueryClient` → `./state/queryClient`; `./api/ApiError` (only used by the lifted config) ; `./a11y/…` → `./utils/a11y/…`.
  - `src/components/QueryBoundary.jsx` — `../api/ApiError.js` → `../services/ApiError.js`.
  - `src/features/home/HomeFeedScreen.jsx` — `../../api/feed.hooks.js` → `../../services/feed.hooks.js`.
  - `src/test/test-utils.jsx` — `../auth/AuthProvider` → `../state/AuthProvider`; `../api/ApiProvider` → `../state/ApiProvider`.
  - `src/services/feed.hooks.js` — `./ApiProvider.jsx` → `../state/ApiProvider.jsx` (siblings `./feed.js`, `./engagement.js` unchanged).
  - `src/state/AuthProvider.jsx` — `../config.js` → `../utils/config.js`; `../api/client.js` → `../services/client.js`; `../api/ApiError.js` → `../services/ApiError.js`.
  - `src/state/ApiProvider.jsx` — `../config.js` → `../utils/config.js`; `./client.js` → `../services/client.js`; `../auth/AuthProvider.jsx` → `./AuthProvider.jsx`.
- `frontend/reference/expo-api-lib/README.md` — `frontend/src/api/*` → `frontend/src/services/*`.
- New short `frontend/README.md` (run + structure); link `docs/product/frontend-screens.md`.
- `vitest.config.js` unchanged (`src/test/setup.js` path kept).

### 6. Cross-cutting reference fixes
- Root `README.md` — rewrite as the monorepo map (paths: `design-system/`, `docs/`, updated frontend `src/` tree, "PRD → `docs/PRD/`").
- `C:\Users\ASUS\.claude\projects\d--Vinden-app\memory\frontend-backend-integration.md` — `src/api/*`→`src/services/*`, `src/auth/`→`src/state/`.
- Historical `docs/development/history/*` keep their internal relative links as-is (stale cross-refs there are acceptable — flagged in `docs/README.md`).

## PRD contents (`docs/PRD/hatch-prd.md`)
Product overview · Problem statement · Target users · Personas (Student, Founder, Working Professional, Freelancer, Recruiter/Company admin) · Goals · Non-goals · Core features (feed & content, profiles, connections, communities, events, jobs & ATS, company/recruiter panel, work portfolios + Vinden vouches, messaging + realtime, notifications, search, settings, onboarding, verification) · Feature requirements · User journeys · User stories · Functional requirements · Non-functional requirements · Auth & authorization (Clerk; onboarding gate; role caps) · Data requirements (Prisma schema, UUIDv7, soft-delete, TIMESTAMPTZ) · Backend requirements · Frontend requirements · Design-system requirements · API requirements (`/api/v1`, Zod, cursor pagination, idempotency, rate limits) · Error & edge-case handling · Analytics/events (BullMQ domain events) · Security requirements · Performance requirements · Scalability (extraction seams, 2× Redis, worker/api split) · Success metrics · MVP scope · Future scope · Open questions · Dependencies · Risks & assumptions. Each feature section tags **[Implemented]** vs **[Proposed]**.

## Validation
1. **Frontend** (the only package with code touched): `cd frontend && npm run build && npm run lint && npm test` — expect build OK, lint clean, **87/87**.
2. **Backend** (docs + unreferenced scripts moved only): `cd backend && npm run typecheck && npm run lint && npm test` — expect unchanged (**861** unit tests). Sanity that no moved file was in `tsconfig` `include` / `jest` regex (verified: it isn't).
3. **Design system**: `cd design-system && npm run typecheck` (rename-only; no import changes).
4. `git status` review — every change is a move, a doc, or a mechanical import edit; no logic diffs in `*.ts`/`*.tsx` under `backend/src` or `*.jsx` under `frontend/src/{components,features}`.
5. `grep -rn "src/api/\|src/auth/\|Hatch DS\|backend/Readme.md\|api_guide/" --include=*.md --include=*.json --include=*.mjs --include=*.jsx --include=*.js` returns only intended references.
6. Final tree audit against "Target structure".

## Out of scope (documented, not done)
- Flattening `backend/src` to the generic template.
- Splitting `frontend/src/components/` into sub-folders.
- Renaming/moving `frontend/src/data/` (transitional — removed by integration M2–M9).
- Consolidating the inert nested `.github/workflows` to repo root (would activate CI).
- Hoisting `backend/ai-service/` or `backend/infra/` to top level (breaks `backend/`-cwd CI).
- Deleting `backend/scripts/debug/*` or `frontend/src/data/*` (moved/kept + documented instead).

---

# Plan: Wire the web SPA (`frontend/`) to the NestJS backend — full end-to-end platform

> Preserved below — the integration roadmap. After restructuring, its file paths shift:
> `frontend/src/api/*` → `frontend/src/services/*`, `frontend/src/auth/*` → `frontend/src/state/*`.

## Context

`d:/Vinden-app` holds three projects committed together but not wired to each other:

| Path | What it is | Integration state |
|---|---|---|
| `backend/` | **NestJS modular monolith** ("Hatch API"). 25 controllers covering identity/auth, onboarding, profile, connections, settings, media, notifications, realtime (socket.io), communities, company, content/engagement (posts, comments, reactions, blogs, portfolios), events, feed, jobs, messaging, search, verification, works. Prisma + Postgres, 2× Redis, BullMQ, S3/MinIO. Auth = **Clerk bearer JWT** (global `ClerkAuthGuard`, `src/common/guards/auth.guard.ts`). All routes under `/api/v1`; Swagger at `/api/docs`; realtime gateway on the same host, `auth.token` = Clerk JWT. | Runs standalone (Docker infra + Clerk keys). Has `prisma/seed.ts`. |
| `backend/frontend/` | **Expo Router v57 React Native app**. Fully integrated: `lib/api.ts` (Clerk-authed fetch client) + **21 typed domain modules** (`lib/feed.ts`, `lib/communities.ts`, `lib/jobs.ts`, `lib/messages.ts`, `lib/socket.ts`, …; 4,313 LOC) consumed by ~57 screens. | **Already end-to-end.** Not the target — but it is the reference. |
| `frontend/` | **Vite + React 19 web SPA** ("phone-shell" prototype). ~90 screens in `src/features/*`, Radix Themes UI, `react-router-dom` v7. **100% mock data** from `src/data/*.js`, persisted to `localStorage` via `usePersistedState`. Its own fake email/OTP/password auth (`features/auth/AuthFlow.jsx`). **No API client, no env, no real auth, no data-fetching lib.** | **Zero integration.** This is the target. |

`Hatch DS/` (+ a duplicate at `backend/frontend/hatch-ds/`) is a React Native design system — not consumed by the web SPA, out of scope.

**Goal:** turn `frontend/` into a real client of `backend/` — every screen backed by live API calls, real auth, realtime messaging/notifications, direct-to-S3 media — so the two run together as one platform.

**Decisions taken with the user (updated 2026-09-08):**
- Target = **web SPA (`frontend/`)**. Not `backend/frontend/` (that's the already-integrated Expo app).
- **NO backend changes** — the NestJS API and its logic stay exactly as-is. (An earlier dev-auth-bypass attempt was fully reverted; backend is pristine.)
- **Auth is deferred.** No Clerk, no bypass for now. The frontend gets an auth-*seam* (`src/auth/AuthProvider.jsx`) whose `getToken()` currently returns a stub token from `VITE_DEV_TOKEN` / `localStorage`, or `null`. Authenticated endpoints 401 until a real token exists — that's expected. Real auth (Clerk `@clerk/clerk-react`, matching the backend's Clerk instance) is a later milestone and only touches `AuthProvider.jsx` + the sign-in screen.
- **Do the "LLD" first**: grind the concrete per-domain wiring (api modules, query hooks, screen-by-screen data binding). Defer "HLD" concerns (auth, realtime, media pipeline, repo restructure) to after the app is broadly wired.
- Scope = **everything** — all 15 domains, staged.
- Local runtime: Docker available for the backend infra when live verification is wanted.

## The core reuse asset

`backend/frontend/lib/*.ts` is the **authoritative, working spec of the entire API**: exact endpoint paths, request/response TypeScript types, cursor-pagination conventions, `map*()` transforms, formatting utils (`timeAgo`, `fullName`, `compactCount`, `dateRange`), enums (`REACTION_KEYS`, `REPORT_REASONS`), and inline notes on backend quirks (empty 201 bodies, 4-hour edit window, portfolio PATCH needs full object, Clerk `getToken` instability, etc.).

**The web API layer is a port of this**, not a rewrite:
- **Keep verbatim:** endpoint strings, TS types, pagination logic, `map*` helpers, format/enums.
- **Swap:** `useApiClient` (Clerk-Expo hook) → framework-neutral client fed by a `TokenProvider`; `expo-router` route objects (`entityRoute`, `{ pathname, params }`) → `react-router` path strings; `@/components/*` prop-type imports → web component prop types (or local type aliases); in `socket.ts`, RN `AppState` → browser `visibilitychange`/`online`.
- Port modules as plain functions or thin hooks. Given React Query (below), prefer **plain async functions** `(client, ...args) => Promise<T>` plus query/mutation wrappers, rather than the Expo `useX()` hook-of-callbacks shape.

## Architecture decisions

1. **Data layer: TanStack Query v5** (`@tanstack/react-query`). Replaces the `usePersistedState` + prop-drilling model in `App.jsx`. Gives caching, background refetch, infinite queries (feed/comments/lists all use `nextCursor`), optimistic mutations (reactions, save/repost, connect). One `QueryClientProvider` in `main.jsx`.
2. **Ported API layer: `src/api/`**
   - `src/api/client.js` — `createApiClient({ baseUrl, getToken })` returning `{ get, post, patch, put, del, getText, upload }`. Body/`FormData`/empty-response handling copied from `backend/frontend/lib/api.ts:16-105`. Throws typed `ApiError` (status, `detail`, `redirect`).
   - `src/api/<domain>.js` — one per Expo `lib` module: `feed`, `engagement`, `content`, `profile`, `connections`, `communities`, `events`, `jobs`, `recruiting`, `company`, `messages`, `notifications`, `search`, `settings`, `identity`, `media`, `verification`, `push`. Endpoints + types + mappers ported from the matching `backend/frontend/lib/*.ts`.
   - `src/api/queries.js` (or co-located) — React Query `queryOptions` / mutation hooks per domain (`useHomeFeed`, `useReactToPost`, `useProfile`, …).
3. **Auth SEAM (deferred impl): `src/auth/AuthProvider.jsx`**
   - `useAuth()` shape: `{ status, user, route, getToken, setToken, clearToken, refresh, signOut }`.
   - Current impl: token from `VITE_DEV_TOKEN` env or `localStorage['hatch:auth-token']`; `getToken()` → that string or `null`. On a token it calls `GET /auth/me` for `{ route, user }`.
   - Later: swap the body for Clerk (`ClerkProvider` + `useAuth().getToken`) — same context value, no other file changes.
   - `AuthProvider` exposes `{ getToken(): Promise<string|null>, user, status, signIn, signOut }`.
   - **Now — `DevAuthProvider`:** posts to the backend dev-auth bypass (below), stores a fake principal + a `dev:<userId>` token in memory/`sessionStorage`, keeps the existing `AuthFlow.jsx` screens as the UI (email → pick/seed a user). `getToken()` returns `dev:<userId>`.
   - **Later — `ClerkAuthProvider`:** wraps `@clerk/clerk-react` (`ClerkProvider`, `useAuth().getToken`, `<SignIn/>`), swap `AuthFlow` for Clerk's component. **No `src/api/*` or screen changes** — only the provider file and `main.jsx` wiring.
   - `App.jsx` phase machine (`auth | onboarding | app`) is driven by `GET /auth/me`'s routing decision (`onboarding` / `home`) instead of local state.
4. **Env & dev proxy**
   - `frontend/.env` (Vite, `import.meta.env.VITE_*`): `VITE_API_URL=/api/v1`, `VITE_WS_URL=http://localhost:3000`, `VITE_DEV_TOKEN=` (paste a real backend token for local authed testing).
   - `vite.config.js`: `server.proxy` for `/api` + `/socket.io` → `http://localhost:3000` so the browser is same-origin in dev. `frontend/.env` is git-ignored; `.env.example` is committed.
   - **No backend env changes.** Backend dev CORS is already open (`main.ts`: `enableCors()` when `CORS_ORIGINS` unset and `NODE_ENV!=='production'`); realtime gateway is `cors: { origin: '*' }`. The Vite proxy keeps us same-origin anyway.
5. **Mapping layer.** Mock shapes (`src/data/*`) differ from API shapes. Each `src/api/<domain>.js` owns a mapper API DTO → the **web component's existing props** (e.g. `PostCard` wants `{ name, role, time, avatarColor, text, image, likes, comments, reposts, reaction }`; feed DTO is mapped in `backend/frontend/lib/feed.ts:mapFeedItem` to the Expo shape — adapt to the web `PostCard` shape). Keep components mostly untouched; adjust props only where the API can't supply a field.
6. **Loading / error / empty conventions.** Add `src/components/QueryBoundary.jsx` (Suspense + error fallback), a shared `ErrorState`, reuse existing `RouteFallback.jsx` for pending. Reuse existing `RateLimitToast.jsx` for 429s (client already models rate limits).
7. **Realtime: `src/realtime/`.** Port `backend/frontend/lib/socket.ts` → `SocketProvider` + `useSocketEvent(ev, cb)` using `socket.io-client` (already a transitive dep via nothing — add it). Wire `MESSAGE_NEW`, `CONVERSATION_*`, `TYPING`, `NOTIFICATION_BADGE`, `UNREAD_COUNTS` into React Query cache updates. Heartbeat `ping` every 30s. `visibilitychange` → reconnect.
8. **Media.** Port `backend/frontend/lib/media.ts`: `POST /media` → presigned PUT → PUT bytes straight to S3/MinIO → reference `mediaId`. Used by avatar/cover, post composer, work/blog covers, message attachments. Browser `File`/`fetch` PUT replaces Expo file APIs.

## Backend-side changes

**None.** The NestJS API is frozen for this effort. Live verification uses a real
token (from the Expo app / Clerk dashboard / Postman) pasted into `VITE_DEV_TOKEN`,
and the existing `prisma/seed.ts` for demo data. The API surface is already
complete — the Expo app (`backend/frontend/`) proves every endpoint works.

## Per-domain recipe (the mechanical loop, repeated ~15×)

For each domain, in order:
1. Read `backend/frontend/lib/<domain>.ts`; if unclear, read `backend/src/modules/<domain>/*.controller.ts` + `schemas/`.
2. Create `src/api/<domain>.js`: port endpoints + types + mappers; add a web-props mapper.
3. Add React Query hooks (list = `useInfiniteQuery` on `nextCursor`; detail = `useQuery`; writes = `useMutation` with optimistic update + `invalidateQueries`).
4. For each screen in the matching `frontend/src/features/<area>/*`:
   - remove `import … from '../../data/<mock>'`;
   - replace with the hook; wrap in `<QueryBoundary>`;
   - delete the corresponding `App.jsx` prop-drill + `usePersistedState` seed;
   - keep component markup; fix prop names only where needed.
5. Update/adjust the screen's `*.test.jsx` (mock the api module or use MSW — see Testing).
6. Manual check against a running backend.
7. Delete the now-unused `src/data/<mock>.js` (or keep as Storybook/test fixtures only).

## Milestone sequence (covers every domain)

> **Numbering reconciled 2026-09-08** to match how the work was actually executed
> and tracked in `memory/frontend-backend-integration.md`. Paths are POST-restructure
> (`frontend/src/services/*`, not `src/api/*`). The old file had a redundant
> M1/M1b/M2 (all "home feed + engagement") — collapsed into **M1**. Everything
> shifts down one: old "M3 — Profile" is now **M2**, old "M4 — Communities" is **M3**, etc.
> Port source for each domain: `frontend/reference/expo-api-lib/<domain>.ts`.

**M0 — Foundation. ✅ DONE (2026-09-08).** `@tanstack/react-query` + `socket.io-client` deps; `src/utils/config.js`; `src/services/{client,ApiError}.js`; `src/state/{ApiProvider,AuthProvider,queryClient}`; `src/components/QueryBoundary.jsx`; providers wired in `main.jsx`; `vite.config.js` proxy; `.env`/`.env.example`; `test/test-utils.jsx` wraps the providers. Frontend build + lint clean, tests pass. Backend untouched.

**M1 — Home feed + Engagement + Content. ✅ DONE (commit `b34cba1`).** `src/services/{feed,engagement,content}.js` + `.hooks.js`. `HomeFeedScreen` (`GET /feed/home` infinite + card menu: react/save/share/mute/report/delete), `PostDetailScreen` (`GET /posts/:id`), `CommentsScreen` (comments infinite + add/like/delete/report), `PostComposerScreen` (`POST /posts`, text + visibility). `PostOptionsMenu`/`PostCard` take real handler props. Deferred: media-upload pipeline, community-targeted posting, blog/work composers.

**M1b — Auth (replaced Clerk). ✅ DONE (commit `90ff84b`, ADR 0008).** `backend/src/lib/auth/` (`@Global`, zero-dep: Web-Crypto HS256 JWT + PBKDF2). `POST /api/v1/auth/login {email,password}` → single env admin → `{token,route,user}`. Integration point: `ClerkService.verifySessionToken` tries local JWT first. Frontend `LoginScreen.jsx` + `AuthProvider.signIn()`; mock `AuthFlow` deleted; `App.jsx` gates on `useAuth()`. Phase 2 (later): `POST /auth/google`. Cleanup follow-up: remove `@clerk/backend`, `ClerkModule`, `webhook.controller`, `/auth/sessions`.

**M2 — Profile + Connections + Settings. ✅ DONE (commits `6178b3f`, `d3d1a55`, `fce9a2c`).** `src/services/{profile,connections,settings,identity}.js` + `.hooks.js`. `ProfileScreen` (`GET /profiles/:username` — header + About/Posts/Activities tabs + connect/pending/connected), `EditProfile` (`PATCH /profiles/me` + social links), `EditExperience`/`EditEducation` (add forms, dates→ISO), `EditSkills`, `SecuritySettings` (`/auth/sessions`), `NotificationSettings`/`PrivacySettings`/`AccountSettings`/`DataLegal` (`/settings/*`), new `ConnectionsScreen` at `/connections` (Requests/Connections tabs). Placeholders left (no backend): Integrations, Billing, CampusRep, SettingsProfile, CommunitiesFeed, SettingsSub. ProfileScreen Work tab deferred to M6. Live smoke test passed 2026-09-08.

**M3 — Communities. ✅ DONE (2026-09-08).** `src/services/communities.js` + `.hooks.js` (port of `reference/expo-api-lib/communities.ts`, reconciled to the live `communities.controller` + `admin.controller`). All six screens on the API: `CommunitiesScreen` (mine/discover, join/leave), `CommunityDetailScreen` (`GET /communities/:id` + `/feed`, join/leave/report, Feed/About tabs), `NewCommunityScreen` (`POST /communities`), `CommunityMembersScreen` (infinite members), `ModeratorPanelScreen` (join-request approve/decline + report remove/dismiss + analyst analytics), `RoleManagementScreen` (member-role PATCH). `PostComposerScreen` targets one joined community (`communityId` on `POST /posts`), reached via a compose button on `/community/:id`. Live smoke test passed. Deferred: Shared Work tab (→M5), Events tab (→M4), community media/cover upload (→M8 media pipeline).

**M4 — Events. ✅ DONE (2026-09-08).** `src/services/events.js` + `.hooks.js` (port of `reference/expo-api-lib/events.ts` → live `events.controller`). `EventsScreen` (Discover/My Events × All/Live/Upcoming/Past/Saved chips, `GET /events?scope=&chip=` infinite), `EventsViewAllScreen` (`/events/all/:section`, hatch vs community split), `EventDetailScreen` (`GET /events/:id`, RSVP/withdraw optimistic, save, `.ics` download, report; capacity/full/cancelled/past gate the CTA), new `HostEventScreen` at `/host-event` (`POST /events`). `CommunityDetailScreen` gained an Events tab (`GET /events?communityId=`) + host CTA. Live smoke test passed (rsvp count↑, withdraw count↓, isFull correct). Deferred: event edit form (PATCH hook exists, no UI), attendees screen, poster upload (→M8 media).

**M5 — Jobs (seeker) + Work. ✅ DONE (2026-09-08).** `src/services/{jobs,works}.js` + `.hooks.js`. **Jobs** (`jobs.controller`): `JobsScreen` (Discover/Saved/Applied, `GET /jobs`|`/jobs/saved`|`/jobs/applied` infinite, gated on `GET /jobs/preferences`), `JobPreferencesScreen` (`PUT /jobs/preferences`), `JobDetailScreen` (`GET /jobs/:id`, optimistic save+apply, `resume_required` 422 → prompt). **Work** (`works.controller` + `GET /portfolios/:id`): `WorkScreen` (`GET /works/feed?scope=&sort=`), `WorkDetailScreen` (portfolio detail + `GET/POST/DELETE /works/:id/vouches` via VouchSheet), `WorkAnalyticsScreen` (`GET /me/work-analytics`). Live smoke test passed (prefs→ranked feed, save, apply→422, vouch count 3→4, withdraw, analytics). Deferred: `WorkUploadFlow` portfolio composer (→M8 media pipeline, now a ComingSoon), ProfileScreen Work tab (small follow-up — filter `useProfilePosts` to `postType:'work'`), résumé upload in Job Preferences (→M8 media).

**M6 — Company + Recruiting. ✅ DONE (2026-09-08).** `src/services/{company,recruiting}.js` + `.hooks.js` → `company.controller` + `ApplicationsRecruiterController` + `InterviewsController`. `CompanyScreen` (`GET /companies/:id` + follow + Overview/Jobs/People/About tabs), `CreateCompanyFormScreen` (`POST /companies`), `JobDashboardScreen` (`GET .../jobs/panel` + status/delete), `NewJobScreen` (`POST /companies/:id/jobs` — response `{id}`), `JobViewScreen` (`GET .../summary`), `ApplicantsListScreen` (`GET .../applicants?status=`), `ApplicantDetailScreen` (`GET /applications/:id` + `PATCH .../status` pipeline moves), `InterviewsScreen` (`GET /companies/:id/interviews`), `ScheduleInterviewScreen` (`POST /applications/:id/interviews`). App.jsx `:candidateId`→`:applicationId`, employer mock state removed, 5 test files rewritten to hook mocks. Live smoke test passed (create co → job → panel → summary → status → delete). Note: the applicant→stage→interview leg needs a seeded application to exercise fully; all endpoints in that chain verified for shape.

**M7 — Messaging + Realtime. ✅ DONE (2026-09-08).** `src/realtime/SocketProvider.jsx` (port of `socket.ts`; RN `AppState`→`visibilitychange`; `useSocket`/`useSocketEvent`/`useSocketEmit`; ws-only + 30s heartbeat + fresh-token `auth` cb; wired into `main.jsx`). `src/services/{messages,notifications}.js` + `.hooks.js`. `MessagesScreen` (`GET /conversations` + `/conversations/unread-counts`, live `CONVERSATION_*`/`MESSAGE_NEW`/`UNREAD_COUNTS`), `ConversationScreen` (`GET/POST /conversations/:id/messages`, `POST .../read`, `PATCH .../participants/me`; live `MESSAGE_NEW` prepend + `TYPING`; emits `CONVERSATION_OPEN/CLOSE` + `TYPING_START/STOP`), `NotificationsScreen` (`GET /notifications?category=&datePreset=` + `PUT /notifications/mark-read`; live `NOTIFICATION_BADGE`). Home header bell/envelope now show live unread badges. Realtime `auth.token` = the local JWT (same path M1b proved). Live smoke test passed for all REST endpoints; two-browser live exchange not scripted (needs a 2nd seeded user). Deferred: message attachments/image send (→ media pipeline), voice/video call UI (dropped — was a mock overlay), group-admin management screens.

**M8 — Search + Verification + Media + polish. ✅ DONE (2026-09-08). 🎉 M0–M8 COMPLETE.** `src/services/{search,media,verification}.js` + `.hooks.js`. `SearchScreen` → `GET /search?q=&type=` (All/Posts/People/Communities/Events, debounced) + `GET/DELETE /search/recent`. Media pipeline: `uploadMedia` = presign → `putBinary` → complete, wired into `PostComposerScreen` (real file input, `postType:'media'` + `mediaIds`), `useMediaUpload()` hook exported for reuse. Verification: `WorkDetailScreen` owner-only panel (`GET/POST /works/:id/verification`). Polish: last `POSTS` mock state removed from App.jsx; 3 dead components deleted. Live smoke test passed incl. a full presign→PUT-to-MinIO→complete→media-post round-trip.

---

## "Close the loops" pass — ✅ DONE (2026-09-08)

Four API-backed loops that M1–M8 had left as stubs:

1. **Avatar + cover upload** — `EditProfileScreen` `<PhotoHeader>`: file inputs → `useMediaUpload({kind:'avatar'|'cover_image'})` → `PATCH /profiles/me { avatarMediaId }` / `{ coverImageUrl: cdnUrl }` (the profile schema has `avatarMediaId` + `coverImageUrl`, no `coverMediaId`). Smoke-tested: presign→PUT→complete→PATCH returns the resolved `avatarUrl`.
2. **Résumé upload** — `JobPreferencesScreen` `<ResumeField>`: `useResume` (`GET /jobs/resume`) shows state; upload (`kind:'resume'`) → `useSaveResume` (`PUT /jobs/resume { resumeMediaId }`). Unblocks job apply (the `resume_required` 422).
3. **Message image attachments** — `messages.js` gained `sendImageMessage`; `useSendMessage` returns `{ ...textMutation, sendImage }`. `ConversationScreen` paperclip → `useMediaUpload({kind:'chat_image'})` → `POST /conversations/:id/messages { contentType:'image', attachmentMediaId, contentBody? }`.
4. **Onboarding wiring** — `AuthProvider.finishOnboarding(data)` now takes the whole OnboardingFlow object: uploads `avatarFile` (from `AvatarStep`, best-effort) → `PUT /onboarding/profile-base { firstName, lastName, avatarMediaId? }`, then **best-effort** `POST /onboarding/{role,interests,communities}` (each `try/catch` — not on the critical path), then `POST /onboarding/complete`. `buildRolePayload()` maps the `ROLE_FORMS` field keys (`level`→`eduLevel`, `fieldOfStudy`→`field`, `experience`→`experienceLevel`, `type`→`employmentType`, `rateMin/rateMax`→`minRate/maxRate`, `portfolio`→`portfolioUrl`, …) to the backend's `roleSchema` union and returns null when required fields are missing. `communityIds` filtered to real UUIDs (mock ids dropped). `App.jsx` passes the full `data`.

Build + lint clean, 69 tests.

---

## What to do next (post-M8 backlog, priority order)

### Cleanup batch 1–3 — ✅ DONE (2026-09-08)

1. **Clerk removal.** `@clerk/backend` + `svix` deps dropped. `ClerkService` gutted
   to local-JWT + `loadtest:` only (no `@clerk/backend` import; class/module names
   kept so guard/gateway/test-mocks are untouched). `auth.guard` JIT-provision-from-Clerk
   path removed (the token-minting path creates the row now). `identity.service`:
   no ClerkService injection, `listSessions`/`revokeSession` are stateless no-ops,
   `purgeAccount` no longer calls Clerk. `webhook.controller`/`webhook.service`/
   `webhook.test.ts` + `clerkWebhookUserDataSchema` + the `inspect_svix*` debug
   scripts deleted. `CLERK_*` removed from `config.schema`, `.env*`, and the 3 spec
   fixtures. `/auth/sessions` endpoints kept (return empty) so the SPA needs no
   change. Backend: typecheck clean, **875/875 unit tests**, lint 0 errors.
2. **MinIO `createbuckets` init container** added to `infra/docker/docker-compose.yml`
   — a `minio/mc` one-shot (gated on a minio healthcheck) that `mc mb --ignore-existing
   local/hatch-uploads` + sets a `download` policy. `docker compose up` now provisions
   the media bucket automatically.
3. **Two-user realtime smoke** — `frontend/scripts/realtime-smoke.mjs`: two Socket.IO
   clients (`demo_ada` + `demo_grace` via `LOAD_TEST_AUTH_BYPASS`), one sends a DM over
   REST, asserts the other's socket gets `MESSAGE_NEW` live + the REST inbox unread
   bump + history. **Passes.** `LOAD_TEST_AUTH_BYPASS=true` added to `backend/.env`
   (+ `.env.development` for the template). Playwright e2e still not set up (bigger task).

### Feature + auth + polish batch — ✅ DONE (2026-09-08)

**A. Content editors**
- **`PortfolioComposerScreen`** (`/work/new`) — title / summary / type / visibility /
  cover upload / block editor (see the close-out below) / skills / intents /
  verification link fields → `POST /portfolios`. Publish → `pending_verification`;
  `WorkDetailScreen` panel drives the verification run. `content.js`/
  `content.hooks.js` gained `createBlog`/`createPortfolio`.
- **`BlogComposerScreen`** (`/write-a-blog`) — title / standfirst / cover / Markdown
  body / tags / visibility → `POST /blogs`.
  Live-smoke: both return the created record.

**B. Google Sign-In (Phase 2)**
- Backend: `lib/auth/google-verify.util.ts` (RS256 against Google JWKS, Web Crypto
  only) + `GoogleAuthService` (mirror of `LocalAuthService`, upserts on
  `clerk_id = google_<sub>`, mints the same local JWT) + `POST /auth/google`
  (`@Public`) + `GOOGLE_CLIENT_ID` config (optional; unset → endpoint 503s).
- Frontend: `AuthProvider.signInWithGoogle(idToken)`, `src/utils/googleSignIn.js`
  (loads GIS, one-tap/popup → credential), a "Continue with Google" button on
  `LoginScreen` shown only when `VITE_GOOGLE_CLIENT_ID` is set.

**C. Playwright e2e** — `frontend/e2e/smoke.spec.js` (config + `npm run e2e`):
login → home feed; compose a text post → it appears; open Notifications + Messages
from the header. **3/3 pass** against the live stack. Vitest `include`/`exclude`
scoped to `src/` so it ignores `e2e/`; `.oxlintrc` + `.gitignore` updated.

**D. Rate-limit toasts** — `src/state/ToastProvider.jsx` (minimal deduped toast
stack) wired into `queryClient.js` via `QueryCache`/`MutationCache` `onError`: any
429 from any query or mutation raises one "slow down" toast. Mounted in `main.jsx`
above the query client.

**E. Placeholder settings screens** — `SettingsScreen` nav list trimmed to the 7
API-backed entries (Edit profile, Account, Privacy, Notifications, Security, Your
company, Data & Legal). The mock-only screens (Integrations / Billing / Campus Rep /
Communities-Feed / SettingsProfile / Advanced) are hidden; their routes stay so a
stale deep link doesn't 404.

### Open-scope close-out — ✅ DONE (2026-09-08, commit `159e248`)

1. **ProfileScreen Work tab** — new `WorkTab` filters `useProfilePosts` to
   `postType === 'work'` and renders each as a `PostCard` linking to `/work/:id`;
   self-view shows an "Add Work" CTA to `/work/new`. Tabs are now
   `About / Posts / Work / Activities` for everyone.
2. **Onboarding role payload** — `ROLE_FORMS` field ids reconciled 1:1 with the
   backend `roleSchema` (`level`→`eduLevel`, `fieldOfStudy`→`field`,
   `experience`→`experienceLevel`, `type`→`employmentType`,
   `rateMin`/`rateMax`→`minRate`/`maxRate`, `portfolio`→`portfolioUrl`).
   `RoleDetailsStep` stores the segmented value under `config.segmented.id`.
   `buildRolePayload` is now whitelist-and-coerce (no remap) with a numeric
   coercion helper for rates. `OnboardingFlow.test.jsx` unaffected (doesn't
   reference the renamed ids).
3. **Portfolio block editor** — `PortfolioComposerScreen` replaces the
   `textToPortfolioBlocks` textarea hack with a real block editor: add / reorder
   (up-down) / delete blocks of `heading / paragraph / list / code / link / image
   / divider`, per-block image upload via `useMediaUpload`, `toApiBlocks` maps to
   the ordered `{ ordinal, blockType, contentText?, mediaId? }` set. Cover upload
   and link fields unchanged. Live smoke: `POST /portfolios` with a mixed block
   payload → 201, blocks persisted in order.

Verified: lint clean, 69 unit tests, build OK.

### Still open

- **`/socket.io` in prod** — for a deployed build leave `VITE_WS_URL` empty so the same-origin proxy handles it.
- Rename the legacy `ClerkService`/`ClerkModule`/`lib/clerk/` → `SessionAuthService`/`lib/session-auth/` (cosmetic — ~8 import sites + the test factory).
- `textToPortfolioBlocks` in `content.js` is now dead code — drop it on the next content-module pass.
- Wire the hidden settings screens if/when their endpoints exist.

**HLD / hardening (the deferred architecture pass)**
- Cloudflare hosting prep (the auth layer is already edge-portable — Web Crypto HS256 + PBKDF2 + RS256/JWKS); move the SPA to Pages/Workers, API stays on Node for now.
- Consolidate the inert nested `.github/workflows` to repo root (activates CI — run the Playwright e2e there).
- Rate-limit review beyond the 429 toast; broader structured error-toast coverage.

## Critical files

- **New:** `frontend/src/api/*` (client + ~18 domain modules), `frontend/src/auth/{AuthProvider,DevAuthProvider,ClerkAuthProvider}.jsx`, `frontend/src/realtime/SocketProvider.jsx`, `frontend/src/components/QueryBoundary.jsx`, `frontend/.env`, `frontend/.env.example`.
- **Modified:** `frontend/src/main.jsx` (providers), `frontend/src/App.jsx` (drop prop-drilling/mock seeds, `/auth/me` phase machine), `frontend/vite.config.js` (proxy), every file in `frontend/src/features/**`, many in `frontend/src/components/**`, `frontend/package.json` (+`@tanstack/react-query`, `socket.io-client`, later `@clerk/clerk-react`, dev: `msw`).
- **Backend:** `backend/src/common/guards/auth.guard.ts` (+`DEV_AUTH_BYPASS`), `backend/src/modules/identity/identity.controller.ts` (+`POST /auth/dev-login`), `backend/src/lib/config/config.schema.ts` (new env), `backend/.env` (`CORS_ORIGINS`, `DEV_AUTH_BYPASS`), `backend/prisma/seed.ts` (richer demo data).
- **Reference (read, port from):** all of `backend/frontend/lib/*.ts`; `backend/Readme.md` (3.6k-line product spec); `frontend/README.md` (web spec); `backend/src/modules/*/*.controller.ts`.

## Verification (end-to-end, live)

Prereqs: Docker running; `backend/.env` from `.env.example` with real `CLERK_*` (M1+ Clerk path) — dev-auth path needs no Clerk.

1. **Infra:** `docker compose -f backend/infra/docker/docker-compose.yml up -d` (Postgres 5433, Redis 6379/6380, MinIO 9000, Mailhog 8025).
2. **Backend:** `cd backend && npm i && npx prisma migrate deploy && npm run prisma:seed && npm run dev` (→ :3000, Swagger `/api/docs`).
3. **Frontend:** `cd frontend && npm i && npm run dev` (→ :5173, proxying `/api`).
4. **Smoke (per milestone):** manual walkthrough of that milestone's "Exit" line in two browser profiles (for connections/messaging).
5. **Automated:**
   - Unit/component: `cd frontend && npm test` — migrate `*.test.jsx` off mock imports to **MSW** handlers (add `msw`), or mock `src/api/<domain>`. Keep existing RTL tests green.
   - Backend unchanged: `cd backend && npm test && npm run test:integration` (testcontainers) — must stay green after guard/seed edits.
   - Add a thin **Playwright** e2e (`frontend/e2e/`): dev-login → onboarding → post → react → logout. Run against the live stack in CI later.
6. **Typecheck/lint:** `frontend` has no `tsc` (JS + oxlint) — run `npm run lint`; `cd backend && npm run typecheck && npm run lint`.
7. **Realtime check (M8):** open two sessions, send a message, confirm `MESSAGE_NEW` renders without refetch and the notification badge increments live.

## Risks & notes

- **Scope.** "Everything" is ~90 screens × 15 domains — a multi-day, multi-PR effort. Milestones M0–M9 are the PR boundaries; each is independently shippable and leaves the app runnable.
- **Shape drift.** Web mock shapes ≠ API DTOs ≠ Expo-mapped shapes. Mapper per domain absorbs this; expect small prop renames in components. Where the API lacks a field the mock had (e.g. gradient `image` strings), derive a deterministic fallback (hash → color) rather than changing the design.
- **Auth swap.** Keeping call sites Clerk-agnostic is the whole point of `TokenProvider`; the only Clerk-aware files are `ClerkAuthProvider.jsx`, `main.jsx`, and the sign-in screen. Realtime `auth.token` uses the same `getToken`.
- **Dev bypass safety.** Mirror `LOAD_TEST_AUTH_BYPASS`'s production boot-failure guard so `DEV_AUTH_BYPASS`/`/auth/dev-login` can never ship to prod.
- **Rate limits.** Backend rate-limits per user; React Query's dedupe/caching + stable `getToken` (the ref trick from `lib/api.ts`/`socket.ts`) are required to avoid 429 storms — port those patterns faithfully.
- **Duplicated design system** and the `backend/frontend` nesting are pre-existing repo-hygiene issues; out of scope here, worth a follow-up (promote to workspaces).

## Mobile (Expo) — recreated 2026-09-27, M0 done

`backend/frontend/` (the original Expo app referenced throughout this doc) was
deleted 2026-09-08 (commit `1a3d8ee`, recoverable at `84eb835`) per
`docs/decisions/0005-removed-nested-expo-app.md`, in favor of the web SPA as
the sole client (`docs/decisions/0003-web-client-is-the-vite-react-spa.md`).
The user has since asked for a native client again — this is a deliberate
reversal of that ADR, done without repeating its mistakes: no duplicated
design system, and the API layer is ported from `frontend/src/services/*`
(proven against the live backend through M0–M8 above), not re-derived from
the stale `frontend/reference/expo-api-lib/*.ts`.

**Key decisions:**
- New top-level `mobile/`, Expo SDK 57 / RN 0.86 / React 19 (bumped from
  SDK 51 on 2026-09-29 — see below) — pinned to match `design-system`
  (`@hatch/ui`) exactly.
- Repo is now an **npm workspace** (root `package.json`,
  `workspaces: [frontend, backend, design-system, mobile]`) so `mobile`
  consumes `@hatch/ui` directly with one deduped `react`/`react-native`
  install, instead of vendoring a copy (the old app's actual mistake, per
  ADR 0005). `frontend`/`backend`'s `package.json` `name` fields were
  de-collided to `hatch-frontend`/`hatch-backend` to make this possible.
- Auth: local JWT + `expo-secure-store` (not Clerk — the old app's auth,
  replaced everywhere else by ADR 0008).
- Realtime: `SocketProvider` ported from `frontend/src/realtime/`, swapping
  `visibilitychange` back for RN `AppState`.
- Navigation: Expo Router (file-based), mapping onto the same route shape as
  `frontend/src/App.jsx`.

**Roadmap** (each row = port the matching `frontend/src/services/*` domain +
screens onto Expo Router + `@hatch/ui`; no backend changes at any point):

| # | Domain | Screens |
|---|--------|---------|
| M0 ✅ | Foundation | workspace, scaffold, auth, realtime, nav shell, login — no feature screens |
| M1 ✅ | Home feed + engagement + onboarding | Home, post detail, comments, composer, full onboarding flow (Figma "Onboarding" page reviewed 2026-09-27) |
| M2 ✅ | Profile + connections + settings | Profile (+edit/experience/education/skills), connections, settings |
| M3 ✅ | Communities | list, detail, members, moderator panel, role mgmt |
| M4 ✅ | Events | list, detail, view-all, host |
| M5 ✅ | Jobs + Work | jobs list/prefs/detail; work feed/detail/analytics/portfolio composer |
| M6 ✅ | Company + Recruiting | company, create, job dashboard, new job, applicants list/detail, interviews, schedule interview (2026-09-29) |
| M7 ✅ | Messaging + Realtime | messages, conversation, notifications; live unread badges on Home (2026-09-29) |
| M8 | Search + Verification + Media + Push | search, media pipeline, `PUT /devices` push registration (new capability) |

**M0 delivered:** root workspace; `mobile/` Expo app (`app.json`, `babel.config.js`,
monorepo-aware `metro.config.js`, `tsconfig.json`); `src/utils/config.ts`,
`src/services/{ApiError,client}.ts`, `src/state/AuthProvider.tsx` (SecureStore
port), `src/realtime/SocketProvider.tsx` (AppState port); `app/_layout.tsx`
(providers) + `app/index.tsx` (auth-gated redirect) + `app/(auth)/login.tsx`
(real email/password login) + `app/onboarding.tsx` (placeholder) +
`app/(tabs)/*` (5 placeholder tabs; `profile.tsx` is a real minimal screen
showing `/auth/me` + sign-out, for end-to-end auth verification).

**Not done in M0:** M1–M8 above (each its own pass). Google Sign-In on
mobile and the Expo SDK bump were both later completed — see below.

**Expo SDK 51 → 57 bump (2026-09-29):** a physical-device test via Expo Go
hit "Project is incompatible with this version of Expo Go" — the app-store
Expo Go only supports the current SDK, and 51 had aged 6 majors behind.
Bumped `design-system` and `mobile` together (`npx expo install expo@^57 && npx
expo install --fix` in each, then a full clean reinstall from the workspace
root — a stray root-hoisted `react-native@0.74.5` survived the per-package
installs and only a full `rm -rf node_modules package-lock.json && npm
install` actually deduped it). Real breakage was narrow: `@types/react` and
`typescript` needed manual bumps to 19.x/6.x (not expo-install-managed),
`app.json`'s `newArchEnabled`/`splash` fields moved (New Architecture is
now the only option; `splash` config moved into the `expo-splash-screen`
plugin entry), and React 19's stricter `cloneElement` typing needed an
explicit `TriggerProps` type threaded through `_FloatingPanel` → `Popover`/
`HoverCard`/`_MenuPanel` → `DropdownMenu`/`ContextMenu`. `tsc --noEmit` and
`expo export --platform web` both clean afterward (1154 modules).

**M1 delivered (2026-09-27):** `src/services/{feed,engagement,content}.ts` +
`.hooks.ts` (ports of the matching web modules) + `src/state/ApiProvider.tsx`
+ `src/components/QueryBoundary.tsx`. Full onboarding flow —
`src/features/onboarding/{NameStep,AvatarStep,RoleSelectStep,RoleDetailsStep,
InterestsStep,JoinCommunitiesStep,AllSetStep,OnboardingFlow}.tsx` +
`src/data/{onboardingData,roleForms}.ts` + `src/components/{StepProgress,
ScreenHeader,RoleIcon}.tsx` — built against the actual Figma "Onboarding"
page reviewed this session (not guessed): pill-shaped inputs/role rows, the
real per-role sprite icons and the real "You're all set!" illustration
(`assets/onboarding/{role-icons,all-set-illustration}.png`, downloaded from
Figma), matching Figma's product-blue/pill-radius design language natively
via `@hatch/ui` (no `accentColor` bug to fix here — unlike `frontend/`, which
still runs on Radix's stock "indigo" scale; see the open onboarding-fidelity
thread from the same session for that web-side fix, not yet applied).
`AuthProvider.finishOnboarding` wired in at `app/onboarding.tsx`.
Home/post/comments/composer — `src/features/home/{HomeFeedScreen,
PostDetailScreen,CommentsScreen,PostComposerScreen}.tsx`, routed at
`app/(tabs)/home.tsx`, `app/posts/[id]/{index,comments}.tsx`,
`app/posts/new.tsx`. Deliberately simplified vs. the web app's *current*
(post-M8) versions, matching the web app's own original M1 scope instead:
composer is text + everyone/connections visibility only (no media/community
targeting — those are mobile M8/M3); reactions are a plain like toggle
instead of the 6-key `ReactionPicker`; "more" on a post is a single mute/
delete action instead of the full `PostOptionsMenu`; no unread badges (needs
M7's messages/notifications hooks). All flagged inline with TODOs at their
exact call sites.
Verified: `tsc --noEmit` clean, `expo export --platform ios` bundles all
routes (1078 modules) through Metro. Not verified: a live device/simulator
run against the real backend (no simulator available in this environment).

**M2 delivered (2026-09-27):** `src/services/{profile,connections,settings}.ts`
+ `.hooks.ts` (ports of the matching web modules) + `src/data/settingsData.ts`.
`src/features/profile/{ProfileScreen,EditProfileScreen,EditExperienceScreen,
EditEducationScreen,EditSkillsScreen,ConnectionsScreen}.tsx` +
`src/features/settings/{SettingsScreen,NotificationSettingsScreen,
PrivacySettingsScreen,AccountSettingsScreen,DataLegalSettingsScreen}.tsx`,
routed at `app/(tabs)/profile.tsx`, `app/profile/[username].tsx`,
`app/profile/edit/{index,experience,education,skills}.tsx`,
`app/connections.tsx`, `app/settings/{index,account,privacy,notifications,
data-legal}.tsx`. `SettingsScreen`'s nav is trimmed to the same 5 API-backed
entries the web app already settled on (Integrations/Billing/Campus
Rep/"Your company" skipped — no backend or M6 scope), plus a "Sign out"
action (the placeholder profile tab's sign-out button moved here once
`ProfileScreen` took over that route).
Deliberately simplified vs. web: no avatar/cover photo upload in
`EditProfileScreen` (needs M8's media pipeline); experience/education dates
are plain `YYYY-MM-DD` text fields (no native date-picker dependency
installed yet); `ProfileScreen` has About/Posts/Activities tabs only (no Work
tab — that's M5 scope, once portfolios exist); `ConnectionsScreen` drops the
web's "Message" button on accepted connections (M7 scope); "Security &
Access" (the `/auth/sessions` stub) and legal document content are skipped
(the latter are `ComingSoon`-style stubs on web too — no real content to
port). All flagged inline with TODOs/comments at their exact call sites.
Verified: `tsc --noEmit` clean, `expo export --platform ios` bundles all
routes (1107 modules) through Metro. Not verified: a live device/simulator
run against the real backend.

**Tab-bar correction (2026-09-27):** M0 guessed the bottom tab set as
Home/Events/Work/Jobs/Profile. Reading `frontend/src/components/BottomNav.jsx`
while building M3 showed the real Figma-confirmed 5 tabs are **Home /
Community / Events / Work / Jobs** — Profile is not a tab at all; it's reached
from the avatar on the Home header and the settings gear on the profile
screen itself. Fixed: `app/(tabs)/profile.tsx` moved to `app/profile/index.tsx`
(self-profile, alongside the existing `app/profile/[username].tsx`), added
`app/(tabs)/community.tsx`, and `HomeFeedScreen`'s header is now an
avatar+greeting `Pressable` linking to `/profile`.

**M3 delivered (2026-09-27):** `src/services/communities.ts` + `.hooks.ts` —
ports the read/membership half of the matching web module only (list mine/
recommended, detail, members, feed, join/leave/report, create); the admin/
moderator/analyst half (role changes, ban, join-request approval, reports
queue, analytics) is **not ported** — `ModeratorPanelScreen` and
`RoleManagementScreen` are deferred past this pass, same trimming judgment
as M2's settings sub-screens. `src/features/communities/{CommunitiesScreen,
NewCommunityScreen,CommunityDetailScreen,CommunityMembersScreen}.tsx`, routed
at `app/(tabs)/community.tsx`, `app/community/new.tsx`,
`app/community/[id]/{index,members}.tsx`.
Deliberately simplified vs. web: `CommunitiesScreen` drops the "more to
discover" suggestion strip (pure polish); `CommunityDetailScreen` drops the
Events tab (needs M4's `events.hooks`) and the moderator-panel entry point,
and leave/report use a plain native `Alert` instead of the web's `ReasonSheet`
reason picker (report always sends the generic reason `'Other'` — TODO: a
real picker).
Verified: `tsc --noEmit` clean, `expo export --platform ios` bundles all
routes (1117 modules) through Metro. Not verified: a live device/simulator
run against the real backend.

**M4 delivered (2026-09-27):** `src/services/events.ts` + `.hooks.ts` — ports
the read/RSVP/save/report half of the matching web module (list, detail,
`useCommunityEvents` for the community Events tab); create/update/publish/
cancel/attendees/`.ics` export are **not ported** — `HostEventScreen` and
`EventsViewAllScreen` are deferred. `src/features/events/{EventsScreen,
EventDetailScreen}.tsx`, routed at `app/(tabs)/events.tsx` and
`app/events/[id].tsx`. "Host an event" (both the Events tab and the
community detail's Events tab) shows a "coming soon" `Alert` instead of
navigating to a real form. Report uses a plain `Alert` with the generic
reason `'Other'` instead of `ReasonSheet`. Also went back and wired the
`CommunityDetailScreen` Events tab that M3 had deliberately stubbed out,
now that `events.hooks` exists.
Verified: `tsc --noEmit` clean, `expo export --platform ios` bundles all
routes (1134 modules) through Metro.

**M5 partial (2026-09-27) — Jobs done, Work partial:** `src/services/
{jobs,works}.ts` + `.hooks.ts`. **Jobs**: `src/features/jobs/{JobsScreen,
JobPreferencesScreen,JobDetailScreen}.tsx`, routed at `app/(tabs)/jobs.tsx`,
`app/jobs/preferences.tsx`, `app/jobs/[id].tsx` — full Discover/Saved/Applied
flow, preferences form (all chip groups + salary range + remote/responsive
toggles), save/apply/report; résumé upload (`useResume`/`useSaveResume`) is
**not ported** (needs M8's media pipeline — `JobDetailScreen` already
surfaces the backend's `resume_required` error clearly in the meantime, same
as web). **Work**: `src/features/work/{WorkScreen,WorkDetailScreen}.tsx`,
routed at `app/(tabs)/work.tsx` and `app/work/[id].tsx` — feed with scope/
sort, detail with save + tap-a-skill-to-vouch (replaces the web's `VouchSheet`
multi-select-with-note bottom sheet). **Not yet ported**:
`WorkAnalyticsScreen` (wired to a "coming soon" alert) and
`PortfolioComposerScreen` (portfolio creation — a real block editor, same
scope/effort class as M1's post composer; deferred to a follow-up pass rather
than half-built).
Verified: `tsc --noEmit` clean, `expo export --platform ios` bundles all
routes (1134 modules) through Metro.

## Live device verification (2026-09-27)

Ran the app end-to-end on a real, hardware-accelerated Android emulator
(`Medium_Phone_API_36.0`, WHPX acceleration) against the real backend
(Postgres/Redis/MinIO via the project's `infra/docker/docker-compose.yml`,
NestJS `npm run dev`) with its existing live-tested seed data (admin user,
real posts/communities from earlier manual testing sessions) — not a mock or
a dry run. This surfaced one real bug and several environment-specific
constraints worth recording:

**Real bug found and fixed:** `react-native-svg` (used by every `@hatch/ui`
`Icon`) was never autolinked into the native Android build — `Invariant
Violation: requireNativeComponent: "RNSVGPath" was not found in the
UIManager`, crashing any screen that renders an `Icon`. Root cause: it was
only a *transitive* dependency (`design-system` → `react-native-svg`);
Expo's native autolinking scans the **app's own** `package.json`, not the
whole workspace. Same category of issue as `@shopify/restyle` in M0, but
that one only mattered for JS/Metro resolution — this one needed a native
rebuild. Fixed by adding `react-native-svg` as a direct `mobile/`
dependency (`npx expo install react-native-svg`, resolved to the same
15.2.0 already used by `design-system`, correctly deduped by the workspace).

**Confirmed working, with hard evidence:** the native build succeeds, the
app installs and launches, and — verified via `adb shell uiautomator dump`
(the on-device accessibility-tree dump; **`adb shell screencap` reliably
returned a byte-identical blank image on this specific headless
`-no-window -gpu swiftshader_indirect` emulator config regardless of actual
screen content — a known category of headless-emulator screenshot bug, not
an app problem** — uiautomator dump was the reliable alternative) — the
Login screen renders pixel-correct against the Figma reference: 🌱, "Email"/
"Password" labels, "admin@hatch.local" placeholder, "Show password" toggle,
"Log in" button. Text input via `adb shell input text` into the real
`TextField` components was confirmed working correctly.

**Not fully verified: the login round-trip (tap → backend → home feed).**
Tapping "Log in" correctly flips the button to "Logging in…" (confirming
`LoginScreen`'s submit handler and `AuthProvider.signIn` are wired up), but
the request never reached the backend in this session, and the backend
access log never showed it arriving. This coincided with, and is most
likely explained by, environment instability compounding over a long debug
session rather than an app-code bug:
  - This sandboxed machine has **no admin rights**, so Windows Firewall
    rules couldn't be added for the dev ports. The Android emulator's
    `10.0.2.2` NAT alias (the standard way an emulator reaches the host) hit
    the real Windows network stack and got reset; `adb reverse tcp:PORT
    tcp:PORT` (tunnels over the ADB protocol, bypassing the firewall
    entirely) was used to work around this for the initial connection —
    but **React Native's own dev-support layer hardcodes `10.0.2.2` for
    reconnects/reloads** regardless of the URL the app was first opened
    with, so any reload after the first successful one hit the same
    blocked path again ("Could not connect to development server").
  - Metro itself crashed once mid-session on an HMR module-resolution edge
    case (`Unable to resolve module ./node_modules/expo-router/entry`)
    triggered by live-editing `mobile/` source files while the dev server
    was watching them — restarting Metro fixed it, but this plus several
    forced app restarts/`pm clear`s in a short window left build/runtime
    state that was hard to fully disambiguate from a real bug (one rebuild
    cycle briefly regressed to loading a stale embedded bundle instead of
    fetching from Metro — resolved by a full `gradlew clean` rebuild).
  - None of this is Firewall-rule-shaped or Metro-crash-shaped on a normal
    developer machine with admin rights and a stable, un-interrupted dev
    server — it's specific to debugging inside this sandboxed environment.

**Recommendation:** re-run this same login → home-feed smoke test on a
normal developer machine (or this machine with firewall rules added once,
which just needs one admin-elevated `New-NetFirewallRule` for ports 3000/
8081, or accepting the one-time Windows firewall prompt interactively)
before trusting the mobile app's network layer beyond what's already been
statically verified (`tsc`, bundling, and the rendering proof above).
