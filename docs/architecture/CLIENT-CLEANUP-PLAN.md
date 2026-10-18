# Client cleanup plan (web, mobile, shared API client)

Written 17 Oct 2026 while Codex was changing `frontend/` and `mobile/` (PR #35), so the client side
got a plan instead of overlapping code. Backend counterparts are in [ARCHITECTURE.md](ARCHITECTURE.md)
and `docs/api/API-AUDIT.md`.

## Where the clients stand
| Package | Size | Tests | Notes |
|---|---|---|---|
| `frontend/` (React, Vite, JavaScript) | 180 files | 35 test files (Vitest) | largest screens 300–485 lines (`ProfileScreen`, `AuthProvider`) |
| `mobile/` (Expo, TypeScript) | 218 files | **none** | largest screens 645–888 lines (`ProfileScreen`, `PortfolioComposerScreen`) |
| `packages/api` (shared client + TanStack Query hooks) | 41 files | **none** | every request of both apps goes through `client.ts` |

## Priorities (each a small PR, in this order)

### 1. Mobile Google sign-in that works on a real build
Today `mobile/src/utils/googleSignIn.ts` uses Expo AuthSession with the **web** client id and the app's
custom-scheme redirect. Google refuses custom-scheme redirects for web clients, so native sign-in is
expected to fail at Google's screen (PR #35 hides the button when unconfigured, which is right).
1. `npx expo install @react-native-google-signin/google-signin` and add its config plugin to
   `mobile/app.json`.
2. Native path in `googleSignIn.ts`: `GoogleSignin.configure({ webClientId: GOOGLE_CLIENT_ID })`,
   `await GoogleSignin.signIn()` → `idToken` → `POST /auth/google` (unchanged). Keep the GIS web path
   for Expo web. The token's audience is the web client id, which the backend accepts.
3. Create the Android OAuth client (package `com.vindenapp.app` + EAS SHA-1); see
   [google-oauth.md](../deployment/google-oauth.md).
4. Verify on an EAS development build (Expo Go cannot load the native module).

### 2. Tests for the shared client (`packages/api`)
`client.ts` carries the session logic for both apps (token injection, `onSessionRenewed`, session
scopes that abort stale requests, deadlines, upload requests, `ApiError` parsing). Add Vitest specs
(the frontend workspace already runs Vitest): token header, renewal header handling, abort on
session change, problem-details → `ApiError` (`status`, `type`, `detail`, `request_id`), empty bodies.

### 3. Mobile test harness
`jest-expo` + `@testing-library/react-native`; first specs for `AuthProvider` (bootstrap, expiry,
account isolation), `config.ts` (release guard: no dev token outside `__DEV__`) and the Google button
visibility (configured / not configured). Add the suite to `infra/codebuild/ci/mobile.yml`.

### 4. Contract types from the OpenAPI document
Generate request types from `docs/api/openapi.json` (`openapi-typescript`) into
`packages/api/src/generated/` and use them in the hand-written client functions; CI fails when the
generated file is stale (same pattern as the backend drift tests). Response types follow as the
backend adds response DTOs (API-AUDIT A4).

### 5. Split the largest screens
Extract sections into components with their own hooks: mobile `ProfileScreen` (888),
`PortfolioComposerScreen` (757), `CommunityDetailScreen` (710), `EventDetailScreen` (654),
`FeedPostCard` (645); web `ProfileScreen` (485), `AuthProvider` (415). No behaviour change; add a
render test per extracted component.

### 6. Errors shown to users
Map `ApiError.type` (stable codes, API-AUDIT B5 as the backend adds them) to user messages in one
place per app, and show `request_id` on unexpected errors so support can find the server log.

### Later
- Web TypeScript: `allowJs` + gradual conversion, starting with `state/` and `utils/`.
- Realtime client: one shared event-name list with the backend (`MESSAGE_NEW`, …).
