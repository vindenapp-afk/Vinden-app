# Hatch — Web SPA (`frontend/`)

Vite + React 19 web client for the Hatch platform. Radix Themes UI (Indigo/Slate,
matching the Figma variables), `react-router-dom` v7, TanStack Query for data.

Started as a mock-data prototype; being wired to the NestJS backend
([`../backend/`](../backend/)) screen-by-screen. See the integration roadmap in
`.claude/plans/` and the current status in the repo-root `README.md`.

## Run

```bash
npm install
cp .env.example .env          # defaults are fine for local dev
npm run dev                   # http://localhost:5173  (proxies /api + /socket.io → :3000)
```

Run the backend alongside it (`cd ../backend && npm run dev`). Authenticated
endpoints return 401 until auth is wired — paste a valid backend token into
`.env` as `VITE_DEV_TOKEN` to exercise them.

| Command | |
|---|---|
| `npm run build` | production build → `dist/` |
| `npm run preview` | serve the build |
| `npm run lint` | oxlint |
| `npm test` / `npm run test:watch` | Vitest + Testing Library |

## Structure (`src/`)

```
main.jsx  App.jsx  index.css     entry + shell
components/     shared UI primitives (PhoneShell, PostCard, sheets, nav, …) + co-located *.test.jsx
features/       one folder per domain — screen components (auth, onboarding, home,
               communities, company, events, jobs, messages, profile, work, app)
hooks/         cross-feature hooks (usePersistedState, useSearchToggle)
services/      API layer — client.js + ApiError.js + per-domain modules (feed, engagement, …)
               ported from ../reference/expo-api-lib/
state/         React context/providers — AuthProvider, ApiProvider, queryClient
utils/         config.js (env), a11y/
data/          mock fixtures — TRANSITIONAL, shrinks to zero as screens move to real APIs
test/          Vitest setup + renderWithProviders
```

- `components/` is kept flat on purpose (~30 shared primitives).
- `data/` is legacy mock data; each `features/*` screen drops its import when wired to `services/`.

## Docs

Testing guide: [`TESTING.md`](TESTING.md). The full screen-by-screen behaviour
spec (every flow, state, and edge case) is
[`../docs/product/frontend-screens.md`](../docs/product/frontend-screens.md).
