# Hatch mobile (Expo)

Native client for the Hatch backend, rebuilt after the original nested
`backend/frontend/` Expo app was removed (see
`docs/decisions/0005-removed-nested-expo-app.md`). This is a **new** app, not
a restore — it reuses the web SPA's proven API layer instead of the old
Clerk-based one. Full rationale and milestone roadmap:
`docs/development/integration-plan.md` (mobile section).

## Stack

- Expo SDK 57 / React Native 0.86 / React 19 (2026-09-29: bumped from SDK 51
  — Expo Go on the app stores only supports the current SDK, and SDK 51 had
  aged out) — pinned to match `design-system` exactly (see root
  `package.json`'s npm workspace; `@hatch/ui` is consumed directly, never
  vendored). Both packages must move together: a version mismatch means two
  copies of `react-native` in `node_modules`, which RN doesn't tolerate.
- Expo Router (file-based navigation, under `app/`).
- Local JWT auth (`src/state/AuthProvider.tsx`), token in `expo-secure-store`
  — same backend scheme as `frontend/`, not Clerk.
- TanStack Query + a framework-neutral fetch client (`src/services/client.ts`),
  ported from `frontend/src/services/client.js`.
- Socket.IO realtime (`src/realtime/SocketProvider.tsx`), ported from
  `frontend/src/realtime/SocketProvider.jsx` with `AppState` instead of
  `visibilitychange`.

## Running it

```
cp .env.example .env   # then set EXPO_PUBLIC_API_URL to your LAN IP for a physical device
npm install             # from the repo root (npm workspaces)
npm run start --workspace mobile
```

Requires the backend running locally (`docker compose up -d` +
`npm run dev` in `backend/` — see `docs/development/session-handoff.md`).

## Status

M0–M7 done: workspace wiring, auth, realtime, navigation shell, login, full
onboarding flow (built against the real Figma "Onboarding" page), home
feed, post detail, comments, a text-only post composer, profile (view +
edit + experience/education/skills), connections, settings, communities
(list/discover, detail incl. Events tab, members, create), events
(list/detail/RSVP), jobs (discover/saved/applied, preferences,
detail/apply), work (feed/detail/analytics/portfolio composer), company +
recruiting (profile, create, job dashboard/new/view, applicants
list/detail, interviews, schedule interview — reached via Settings → Your
company), and messaging + realtime (inbox, conversation thread,
notifications, live unread badges on Home — text-only, image attachments
deferred to M8's media pipeline). See the roadmap table in
`docs/development/integration-plan.md` for what's left in M8.

**Login/signup restyled against the real Figma export (2026-09-29)**, plus
genuinely new backend capability: email/password **signup** with OTP email
verification, and **password reset** (`EmailAuthService` —
`POST /auth/register`, `/auth/verify-otp`, `/auth/resend-otp`,
`/auth/forgot-password`, `/auth/reset-password`; email delivery via the
local MailHog container, view sent mail at http://localhost:8025).
Previously local auth was a single hardcoded bootstrap admin only, with no
signup or reset path at all.

**Google Sign-In is wired end-to-end** (Google Identity Services on the web
target, `expo-auth-session` on native — untested there, no device/simulator
available in this environment) but the button stays hidden until you set
`EXPO_PUBLIC_GOOGLE_CLIENT_ID` here and the backend's matching
`GOOGLE_CLIENT_ID` — see both `.env.example` files for setup.

Bottom tabs are **Home / Community / Events / Work / Jobs** (matching Figma's
`BottomNav`, confirmed while building M3) — Profile is reached via the
avatar on the Home header, not a tab.

**Note on `react-native-svg`:** it's a direct dependency here even though
`@hatch/ui` (design-system) also depends on it — Expo's native autolinking
only scans the app's own `package.json`, not the whole workspace, so a
transitive-only dependency with native code silently fails to link (see
`docs/development/integration-plan.md`'s "Live device verification" section
for how this was actually found — via a real emulator run, not review).

**Testing on an emulator behind a restrictive firewall:** if `10.0.2.2`
(the standard Android-emulator-to-host alias) is blocked and you can't add a
firewall rule, run `adb reverse tcp:8081 tcp:8081` and `adb reverse tcp:3000
tcp:3000`, then point `.env` at `http://localhost:3000/api/v1` instead of
`10.0.2.2`. Note this only fixes the *initial* connection — React Native's
own dev-support layer reconnects via `10.0.2.2` on reload regardless, so
that path still needs the firewall rule (or Windows' one-time "Allow"
prompt) for a stable day-to-day dev loop.
