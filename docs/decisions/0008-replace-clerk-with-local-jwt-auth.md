# 0008 — Replace Clerk with local JWT auth (edge-portable)

**Status:** Accepted · 2026-09 · supersedes the Clerk parts of [0004](0004-defer-web-authentication.md)

## Context

The backend authenticated every non-`@Public()` route via `ClerkAuthGuard` →
`ClerkService.verifySessionToken` (real Clerk JWT only, plus a `loadtest:` bypass
flag). Clerk added setup friction the project no longer wants, and the intended
future hosting includes **Cloudflare** — so the auth primitives must run
identically on Node and on Workers.

## Decision

A small, **dependency-free** local auth layer (`backend/src/lib/auth/`):

- **HS256 JWT**, signed/verified with **Web Crypto** (`globalThis.crypto.subtle`).
  No `jsonwebtoken` / `jose`.
- **PBKDF2-SHA256** password hashing via Web Crypto. No `bcrypt` / `argon2`
  (native bindings that don't run on Workers).
- **Stateless** tokens (30-day expiry, no server-side session store, no refresh
  token yet).

### Phase 1 (this change) — single admin
- `POST /api/v1/auth/login {email,password}` (`@Public`) → verifies against
  `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (env) → mints a JWT → returns
  `{ token, route, user }`.
- Generate the hash: `npx ts-node backend/scripts/hash-password.ts '<password>'`.
- The admin's user row uses `clerk_id = 'local_admin'`, so the existing
  lookup-by-`clerk_id` in the guard **and** the realtime gateway works with **no
  changes and no Prisma migration**.
- **Single integration point:** `ClerkService.verifySessionToken` gets one branch
  — try `AuthTokenService.verify(token)` first, fall through to Clerk. Both the
  HTTP guard and the WS gateway call this method, so neither changes.
- `JWT_SECRET` config (32+ chars; a production boot with the dev default fails,
  mirroring `AI_SERVICE_TOKEN`). Name matches the var already set in
  `test/setup/test-containers.ts`.
- `identity.service` `listSessions` / `revokeSession` short-circuit for
  `local_*` users (no per-device session store yet).
- Frontend: `POST /auth/login` from a real `LoginScreen`; the token lives in
  `localStorage`; `useAuth().signIn` in `src/state/AuthProvider.jsx`. The mock
  `AuthFlow` + OTP/password steps were deleted.

### Phase 2 (later) — Google sign-in
- `POST /api/v1/auth/google` verifies a Google ID token against Google's JWKS
  with the **same** Web-Crypto verify helper and mints the **same** JWT. Zero
  downstream change — the guard, the gateway, and every frontend call site are
  already token-shape-agnostic.

## Consequences

- Runs unchanged on Node 22 and (later) Cloudflare Workers / Containers.
- No new runtime dependency.
- Clerk code/config is **left in place but unused** this phase.

### Follow-up cleanup (separate change)
- Remove `@clerk/backend`, `ClerkModule` / `ClerkService`, `webhook.controller` +
  `webhook.service` (Clerk user webhooks), and the `/auth/sessions` Clerk
  endpoints. Make `CLERK_*` config optional then drop it.
- Real user registration, password reset, refresh tokens, per-device sessions.
- Rate-limit `POST /auth/login` beyond the global interceptor.
