# apps/web: browser app (React + Vite)

```sh
npm run dev --workspace apps/web     # from the repo root; http://localhost:5173, proxies /api and /socket.io to :3000
```

| Folder | What it holds |
|---|---|
| `src/features/<area>/` | screens per product area: auth, onboarding, work, jobs, company, communities, profile, home |
| `src/components/` | shared UI pieces |
| `src/services/` | thin re-exports of `@hatch/api` (packages/api-client) |
| `src/state/`, `src/realtime/` | auth/API providers, Socket.IO |
| `src/App.jsx` | all routes |
