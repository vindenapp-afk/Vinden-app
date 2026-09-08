# 0003 — The web client is the Vite + React SPA (`frontend/`)

**Status:** Accepted · 2026-09

## Context

The repo briefly contained **two** clients:

- `frontend/` — a Vite + React 19 web SPA (Radix Themes, `react-router-dom`),
  originally a mock-data prototype.
- `backend/frontend/` — an Expo Router (React Native) app that *was* fully
  integrated with the API (typed `lib/*.ts` client, Clerk auth, ~57 screens).

The product direction is a **web** application, and having two client codebases
in one repo was a constant source of "which frontend?" confusion.

## Decision

- The **web SPA (`frontend/`)** is the client that gets integrated with the API.
- The nested Expo app was removed (see [0005](0005-removed-nested-expo-app.md)).
- Its API-layer modules were preserved read-only at
  `frontend/reference/expo-api-lib/` — they are the authoritative, working spec
  of every endpoint and are ported into `frontend/src/services/*` domain by domain.

## Consequences

- One client, one place to look.
- React Native code is not reusable in the web SPA (different primitives), so the
  port is manual — but the reference makes it mechanical.
- If a native app is ever needed again, the full Expo app is recoverable from git
  history at `84eb835`.
