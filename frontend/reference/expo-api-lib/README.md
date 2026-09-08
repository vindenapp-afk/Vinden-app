# Expo API-layer reference (`lib/*.ts`)

These files are a **read-only reference**, copied verbatim from the Expo
(React Native) app that previously lived at `backend/frontend/` before it was
removed from the repo (still in git history at commit `84eb835` if the full app
is ever needed).

That app was fully integrated with the Hatch backend, and this `lib/` folder is
the **authoritative, working spec of the entire API**: exact endpoint paths,
request/response types, cursor-pagination conventions, `map*()` transforms,
formatting helpers, enums, and inline notes on backend quirks.

The web SPA's own integration layer (`frontend/src/services/*`, with providers
in `frontend/src/state/*`) is a **port** of these modules:

- **keep**: endpoint strings, types (as JSDoc), pagination logic, `map*` helpers, enums
- **swap**: the `useApiClient` React-Native hook → `src/services/client.js` fed by `useApi()`;
  `expo-router` route objects → `react-router` paths; `@/components/*` prop types → web prop shapes;
  in `socket.ts`, RN `AppState` → browser `visibilitychange` / `online`

Nothing here is imported by the build. Delete it once every domain has been ported.

Ported so far: `feed.ts`, `engagement.ts`.
