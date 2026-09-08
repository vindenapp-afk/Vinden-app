# 0004 — Defer web-client authentication behind a seam

**Status:** Accepted · 2026-09

## Context

The backend authenticates every non-public route with a **Clerk** bearer JWT
(global `ClerkAuthGuard`; the realtime gateway verifies the same token). The web
SPA has no auth yet. Wiring Clerk (`@clerk/clerk-react`) requires a Clerk
project, a real sign-in UI, and matching configuration — work that would block
the more valuable task of wiring screens to the API.

An earlier attempt added a backend dev-auth bypass; it was reverted to keep the
API frozen.

## Decision

- **No backend changes.** The API stays exactly as-is.
- The frontend gets an **auth seam**: `frontend/src/state/AuthProvider.jsx`
  exposes `useAuth()` → `{ status, user, route, getToken, setToken, clearToken,
  refresh, signOut }`. Today `getToken()` returns a token from `VITE_DEV_TOKEN`
  (or `localStorage`), or `null`.
- Authenticated endpoints return **401** with no token — accepted for now. For
  local testing, paste a real backend token into `frontend/.env` as
  `VITE_DEV_TOKEN`.
- Real auth is a later milestone: swap the body of `AuthProvider.jsx` for Clerk
  and replace the mock sign-in screen. Nothing else changes — `useApi()` and
  every call site are already token-agnostic.

## Consequences

- Integration work proceeds without an auth dependency.
- The app is not end-to-end usable by an unauthenticated visitor until auth lands.
- The seam guarantees the eventual Clerk wiring is contained to two files.
