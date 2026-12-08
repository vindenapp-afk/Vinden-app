# apps/mobile: Expo app

```sh
cp .env.example .env        # set the API URL (LAN IP of the machine running the stack)
npm run start:lan           # open in Expo Go on a phone
```

| Folder | What it holds |
|---|---|
| `app/` | Expo Router routes (one file per screen) |
| `src/features/<area>/` | screens per product area |
| `src/ui/`, `src/brand/` | UI kit, theme tokens, brand |
| `src/services/` | thin re-exports of `@hatch/api` (packages/api-client) |
| `src/state/`, `src/realtime/` | auth, API, Socket.IO |
