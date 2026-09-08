# 0005 — Removed the nested Expo app (`backend/frontend/`)

**Status:** Accepted · 2026-09

## Context

`backend/frontend/` held a full Expo Router (React Native) app — 304 tracked
files, ~5.5 MB, including its own `node_modules` config, a duplicate copy of the
design system (`backend/frontend/hatch-ds/`), and a `Notion/` folder of exported
PDFs. It was integrated with the API but is not the product direction
(see [0003](0003-web-client-is-the-vite-react-spa.md)). Nested inside `backend/`,
it also muddied "where is the backend?".

## Decision

Remove `backend/frontend/` entirely (`git rm -r`). Before deleting, copy its
API-layer modules (`lib/*.ts`, 21 files) to `frontend/reference/expo-api-lib/` as
a **read-only port reference** — these encode every endpoint path, request/response
type, pagination convention, and backend quirk, and the web `src/services/*` layer
is a direct port of them.

## Consequences

- `backend/` now contains only backend concerns.
- The full Expo app is recoverable from git history at commit `84eb835` if a
  native client is ever revived.
- `frontend/reference/expo-api-lib/` is deletable once every domain has been
  ported to `frontend/src/services/`.
- The `backend/CLAUDE.md` / `AGENTS.md` "Frontend" sections were updated to point
  at `../frontend/`.
