---
name: frontend-backend-integration
description: Ongoing effort wiring the Vite web SPA (frontend/) to the NestJS backend (backend/); milestone plan + progress
metadata: 
  node_type: memory
  type: project
  originSessionId: db8d4fde-0493-437b-9d08-1f0f4dd71d0f
  modified: 2026-09-08T19:53:26.272Z
---

Goal: turn `frontend/` (Vite + React 19 web SPA, was 100% mock data) into a real
client of `backend/` (NestJS "Hatch API"). Full plan (canonical location, moved
2026-09-08): `d:\Vinden-app\docs\development\integration-plan.md`. **M0–M8 + the
close-the-loops, cleanup, feature/auth/polish, and open-scope close-out passes
are all DONE.** Only the "### Still open" backlog remains (see plan / bottom).

**Resume doc: `docs/development/session-handoff.md`** (commit `8664764`) — current
state, how to restart the stack, auth, the EMS docker-project collision gotcha,
backlog. As of 2026-09-09 **everything is shut down**: backend + frontend dev
servers killed; Vinden Docker infra containers stopped (not removed — volumes
intact). `vite.config.js` now has `host: true` for phone/LAN access.

Hard constraints (from the user, 2026-09-08):
- **NO backend changes.** The NestJS API + logic are frozen. (An early dev-auth-bypass
  attempt was fully `git checkout`-reverted; backend is pristine.)
- **Auth: Clerk REPLACED with local JWT (2026-09-08, commit `90ff84b`, ADR 0008).**
  User pivoted away from Clerk; wants Cloudflare-portable auth. New `backend/src/lib/auth/`
  (`@Global`, zero deps): HS256 JWT + PBKDF2 password hashing, both via **Web Crypto**
  (`crypto.subtle`) so it runs on Node AND Workers. `POST /api/v1/auth/login {email,password}`
  → single admin from `ADMIN_EMAIL`+`ADMIN_PASSWORD_HASH` env → `{token,route,user}`.
  Integration point: `ClerkService.verifySessionToken` tries local JWT first, falls back
  to Clerk — so the HTTP guard AND realtime gateway are unchanged; admin row uses
  `clerk_id='local_admin'`, no migration. Dev password is `devpass123` (hash committed in
  `.env.development`). Frontend: `LoginScreen.jsx` + `AuthProvider.signIn()`; mock AuthFlow
  deleted. `JWT_SECRET` config (prod rejects the dev default).
  **Phase 2 (later):** `POST /auth/google` (verify Google ID token via JWKS, same JWT).
  **Follow-up cleanup:** remove `@clerk/backend`, `ClerkModule`, `webhook.controller`,
  `/auth/sessions`.
- Do the detailed per-domain wiring first ("LLD"); defer arch concerns ("HLD").
- Target is `frontend/`. The `backend/frontend/` Expo app was **DELETED** (`git rm`;
  history `84eb835`). Its `lib/*.ts` API modules were preserved read-only at
  `frontend/reference/expo-api-lib/` — the web `src/services/*` is a PORT of those.
  `.oxlintrc.json` ignores `reference/**`.

**Repo restructured (2026-09-08), code behaviour unchanged:**
- `Hatch DS/` → `design-system/`. New top-level `docs/` — ~25 project `.md` files moved
  out of `backend/` root into `docs/{architecture,api,product,deployment,development/history}`;
  new `docs/{README,setup,api/README}.md`, `docs/architecture/ai-service.md`,
  `docs/decisions/0001-0006*.md`, and **`docs/PRD/hatch-prd.md`** (full 29-section PRD).
- Frontend `src/` reorg: `src/api/` → **`src/services/`**; `src/auth/` + providers →
  **`src/state/`** (`AuthProvider.jsx`, `ApiProvider.jsx`, new `queryClient.js`);
  `src/config.js` + `src/a11y/` → **`src/utils/`**. `components/`, `features/`, `hooks/`,
  `data/` (transitional), `test/` unchanged. ~8 import edits + `main.jsx` rewrite.
- Backend: `diag-workers.ts`/`inspect_svix*.ts` → `backend/scripts/debug/`; `backend/.expo/`
  removed; stale `'frontend/'` dropped from `eslint.config.mjs` ignores; new short
  `backend/README.md`. **`backend/src` untouched.**
- Root `README.md` = monorepo map. New short `frontend/README.md` (62 KB spec →
  `docs/product/frontend-screens.md`).
- Validated: frontend build+lint clean + 87/87 tests; backend typecheck clean + lint 0 errors.

Progress (paths below are POST-restructure):
- **M0 (Foundation) — DONE.** `src/utils/config.js`, `src/services/{client,ApiError}.js`,
  `src/state/{ApiProvider,AuthProvider,queryClient}.js(x)`, `src/components/QueryBoundary.jsx`,
  `.env`/`.env.example`; `package.json` +`@tanstack/react-query` +`socket.io-client`;
  `main.jsx` providers; `vite.config.js` proxy; `test/test-utils.jsx` wraps providers.
  `App.jsx` UNCHANGED (original mock phase flow).
- **M1 (Home feed + Engagement) — DONE (commit `b34cba1`).** `src/services/{feed,engagement,content}.js`
  + `{feed,engagement,content}.hooks.js`. Screens on real API: `HomeFeedScreen`
  (`GET /feed/home` infinite + card menu: react/save/share/mute/report/delete),
  `PostDetailScreen` (`usePost` = `GET /posts/:id`), `CommentsScreen` (`useComments`
  infinite + add/like/delete/report), `PostComposerScreen` (`useCreatePost` = `POST /posts`,
  text+visibility only). `PostOptionsMenu` + `PostCard` take real handler props.
  Deferred: image upload (media pipeline), community-targeted posting (mock ids),
  connect (+) button (M3), blog/work composers.
  Frontend build+lint clean, 83 tests.
- **M2 (Profile + Connections) — IN PROGRESS (commit `6178b3f`).** Done:
  `src/services/{profile,connections}.js` + `.hooks.js`. `ProfileScreen` rewired to
  `GET /profiles/:username` — header + About/Posts/Activities tabs live + connect/
  pending/connected button. Backend: `LocalAuthService` now sets `username:'admin'`
  so the own-profile route resolves. Work tab dropped (needs M6).
- **M2 — DONE (commits `6178b3f`, `d3d1a55`, `fce9a2c`).** Profile view/edit + connections
  + core settings all on the API. New: `services/{profile,connections,settings,identity}.js`
  + `.hooks.js`. Screens live: `ProfileScreen` (header + About/Posts/Activities), `EditProfile`,
  `EditExperience/EditEducation` (add forms, dates→ISO), `EditSkills`, `SecuritySettings`
  (`/auth/sessions`), `NotificationSettings`/`PrivacySettings`/`AccountSettings`/`DataLegal`
  (`/settings/*`), new `ConnectionsScreen` at `/connections` (Requests/Connections tabs,
  accept/decline/withdraw/remove). Placeholders left (no backend): Integrations, Billing,
  CampusRep, SettingsProfile, CommunitiesFeed, SettingsSub; ProfileScreen Work tab (M6).
- **M3 (Communities) — DONE.** New `services/communities.js` + `.hooks.js` (port of
  `reference/expo-api-lib/communities.ts`, reconciled to the live
  `communities.controller` + `admin.controller`). Screens live on the API:
  `CommunitiesScreen` (mine/discover via `GET /communities/{mine,recommended}`,
  join/leave), `CommunityDetailScreen` (`GET /communities/:id` + `/feed`,
  join/leave/report, Feed/About tabs; drops Shared Work→M5, Events→M4),
  `NewCommunityScreen` (`POST /communities`), `CommunityMembersScreen`
  (`GET /communities/:id/members` infinite), `ModeratorPanelScreen` (join-requests
  approve/decline + reports remove/dismiss + analyst analytics via `admin.controller`),
  `RoleManagementScreen` (`PATCH /communities/:id/members/:userId/role`). App.jsx
  community routes de-prop-drilled. `PostComposerScreen` now targets ONE joined
  community (`communityId` on `POST /posts`) — reached via a compose button on
  `/community/:id` (`/posts/new?community=<id>`). Live smoke test 2026-09-08: create/
  detail/feed/members/post-into/analytics/join-requests all round-trip; sole-admin
  leave → 409 must_delete_community (UI hides Leave for admins). Build+lint clean, 81 tests.
- **M4 (Events) — DONE.** New `services/events.js` + `.hooks.js` (port of
  `reference/expo-api-lib/events.ts` → live `events.controller`). Screens on the API:
  `EventsScreen` (Discover/My Events × All/Live/Upcoming/Past/Saved chips via
  `GET /events?scope=&chip=` infinite; dropped the mock Hatch/Community rails +
  community filter sheet), `EventsViewAllScreen` (`/events/all/:section` filters the
  discover list to hatch vs community), `EventDetailScreen` (`GET /events/:id` +
  RSVP/withdraw optimistic + save + `.ics` download + report; capacity/full/cancelled/
  past states gate the RSVP button), new `HostEventScreen` at `/host-event`
  (`POST /events` — datetime-local→ISO, category/type enums, venue|meetingUrl,
  capacity, tags, optional community). `CommunityDetailScreen` gained an Events tab
  (`useCommunityEvents` = `GET /events?communityId=`) + "Host an event" for members.
  Live smoke test 2026-09-08: create/list/detail/rsvp(count↑)/save/ics/sections/
  withdraw(count↓)/cancel all round-trip; seeded full event shows isFull:true.
  Build+lint clean, 85 tests.
- **M5 (Jobs + Work) — DONE.** New `services/{jobs,works}.js` + `.hooks.js`
  (ports of `reference/expo-api-lib/{jobs,works}.ts`).
  **Jobs** (`jobs.controller`): `JobsScreen` (Discover/Saved/Applied → `GET /jobs`,
  `/jobs/saved`, `/jobs/applied` infinite; gated on `GET /jobs/preferences`),
  `JobPreferencesScreen` (`PUT /jobs/preferences` — role + workModes + jobTypes
  required, enum chips, dropped the mock résumé-upload UI), `JobDetailScreen`
  (`GET /jobs/:id`, optimistic save + apply; `resume_required` 422 → friendly
  prompt). List-level `useToggleSaveJob`.
  **Work** (`works.controller` + `GET /portfolios/:id`): `WorkScreen`
  (`GET /works/feed?scope=&sort=` infinite, inline card — bypasses the
  mock-heavy WorkPostCard), `WorkDetailScreen` (`GET /portfolios/:id` +
  `GET /works/:id/vouches` + `POST/DELETE /works/:id/vouches` via `VouchSheet`;
  comments link reuses M1), `WorkAnalyticsScreen` (`GET /me/work-analytics`).
  `WorkUploadFlow` route → ComingSoon (portfolio composer + media = M8).
  App.jsx: all jobs+work routes de-prop-drilled; removed `communities`/
  `workPosts`/`followedWorkAuthors`/`vouchSessionCount` mock state + `COMMUNITIES`/
  `WORK_POSTS` imports. Live smoke test 2026-09-08: prefs save → ranked `/jobs`
  feed; save→saved list; apply→422 resume_required; works feed + portfolio
  detail + vouch (count 3→4) + withdraw + analytics all round-trip.
  Build+lint clean, 86 tests.
- **M6 (Company + Recruiting) — DONE.** New `services/{company,recruiting}.js` + `.hooks.js`
  (ports of `reference/expo-api-lib/{company,recruiting}.ts` → `company.controller`
  + `ApplicationsRecruiterController` + `InterviewsController`). Screens on the API:
  `CompanyScreen` (`GET /companies/:id` header + follow + Overview/Jobs/People/About
  tabs, Dashboard button when `viewer.role`), `CreateCompanyFormScreen`
  (`POST /companies`, desc capped at 100), `JobDashboardScreen`
  (`GET /companies/:id/jobs/panel?tab=&window=` + status/delete via
  `POST .../status` / `DELETE .../:jobId`), `NewJobScreen`
  (`POST /companies/:id/jobs` — **response is `{id}` not `{jobId}`**; hiringContactId
  = current user), `JobViewScreen` (`GET .../summary` → stat tiles + applicant
  preview), `ApplicantsListScreen` (`GET .../applicants?status=` infinite),
  `ApplicantDetailScreen` (`GET /applications/:id` + `PATCH /applications/:id/status`
  pipeline moves), `InterviewsScreen` (`GET /companies/:id/interviews?tab=`),
  `ScheduleInterviewScreen` (`POST /applications/:id/interviews`). App.jsx: company
  routes de-prop-drilled, `:candidateId` → `:applicationId`; removed `employerJobs`/
  `employerInterviews` mock state + `INITIAL_*` imports. The 5 company `*.test.jsx`
  rewritten to hook mocks (30 mock-data tests → 14). Live smoke test 2026-09-08:
  create company → mine/header → create job → panel → summary(counts) →
  applicants(empty) → status→paused → delete all round-trip. Build+lint clean, 70 tests.
- **M7 (Messaging + Realtime) — DONE.** New `src/realtime/SocketProvider.jsx`
  (port of `reference/expo-api-lib/socket.ts` — RN `AppState` → browser
  `visibilitychange`; `useSocket`/`useSocketEvent`/`useSocketEmit`/`useReconnectSocket`;
  ws-only, 30s heartbeat, fresh-token `auth` cb; auth = `useAuth().getToken`, the
  same local JWT the gateway's `verifySessionToken` accepts). Wired into `main.jsx`
  inside `<ApiProvider>`. New `services/{messages,notifications}.js` + `.hooks.js`
  (ports of the matching libs → `conversations`/`messages`/`notifications` controllers).
  `MessagesScreen` (`GET /conversations` infinite + `/conversations/unread-counts`
  merged; live `CONVERSATION_NEW/UPDATED` + `MESSAGE_NEW` + `UNREAD_COUNTS` → invalidate),
  `ConversationScreen` (`GET /conversations/:id/messages` infinite oldest→newest,
  `POST .../messages` send, `POST .../read` on newest change, `PATCH
  .../participants/me` mute; live `MESSAGE_NEW` prepend w/ dedupe, `TYPING`
  indicator, emits `CONVERSATION_OPEN/CLOSE` + `TYPING_START/STOP`), `NotificationsScreen`
  (`GET /notifications?category=&datePreset=` infinite + category tabs + date
  dropdown + `PUT /notifications/mark-read`; live `NOTIFICATION_BADGE` → invalidate).
  `HomeFeedScreen` header bell/envelope got live unread badges
  (`useNotificationCount` / `useTotalUnreadMessages`, both non-suspense + socket-fed).
  `ConversationScreen.test.jsx` rewritten to hook+socket mocks (7→5). Live smoke
  test 2026-09-08: `/conversations`, `/conversations/unread-counts`, `/notifications`
  (+category/datePreset filters), `/notifications/unread-counts`, `mark-read` all
  round-trip. Build+lint clean, 69 tests. (Two-browser live exchange not scripted —
  needs a second seeded user; the socket auth path is the same one M1b proved.)
- **M8 (Search + Verification + Media + polish) — DONE. 🎉 M0–M8 COMPLETE.**
  New `services/{search,media,verification}.js` + `.hooks.js`.
  **Search**: `SearchScreen` rewritten to `GET /search?q=&type=` (All/Posts/People/
  Communities/Events, debounced `useQuery`, `type=all` bucket vs `type=X` `{results}`
  normalised) + `GET/DELETE /search/recent` (recent list + clear).
  **Media pipeline**: `uploadMedia(client,file,kind)` = `POST /media/presign` →
  `client.putBinary(uploadUrl,file,contentType)` → `POST /media/:id/complete` →
  `{mediaId,cdnUrl}`. Wired into `PostComposerScreen` (real `<input type=file>`,
  optimistic preview via objectURL, `postType:'media'` + `mediaIds:[id]`; dropped
  the gradient placeholder picker + `SELF_PROFILE` import). `useMediaUpload()` hook
  exported for avatar/cover/poster reuse.
  **Verification**: `useVerification(postId)` (`GET /works/:id/verification`) +
  `useRequestVerification` (`POST .../verification`); `WorkDetailScreen` gained an
  owner-only VerificationPanel (state badge + confidence/score + "Request
  verification").
  **Polish**: removed the last `POSTS`/`posts` mock state from `App.jsx`;
  `SearchScreen` de-prop-drilled; deleted 3 fully-dead components
  (`EventFilterSheet`, `VouchersModal`, `WorkUploadFlow`).
  Live smoke test 2026-09-08: `/search` (all + typed) + `/search/recent`, presign →
  **PUT to MinIO (200)** → complete → `POST /posts {postType:'media'}` with the CDN
  url resolved, `/works/:id/verification` all round-trip. (Had to `mc mb
  hatch-uploads` — the dev MinIO bucket wasn't provisioned; not a code issue.)
  Build+lint clean, 69 tests.

- **"Close the loops" pass — DONE (2026-09-08).** Four API-backed stubs finished:
  (1) **avatar+cover upload** in `EditProfileScreen` `<PhotoHeader>` →
  `useMediaUpload` → `PATCH /profiles/me {avatarMediaId}` / `{coverImageUrl:cdnUrl}`
  (no `coverMediaId` in the schema); (2) **résumé upload** in `JobPreferencesScreen`
  `<ResumeField>` → `useResume`/`useSaveResume` (`GET`/`PUT /jobs/resume`);
  (3) **message image attachments** — `messages.js` `sendImageMessage`,
  `useSendMessage` returns `{...mutation, sendImage}`, `ConversationScreen`
  paperclip → `kind:'chat_image'` → `POST .../messages {contentType:'image',
  attachmentMediaId}`; (4) **onboarding wiring** — `AuthProvider.finishOnboarding(data)`
  takes the whole flow object, uploads `avatarFile`, then best-effort
  `POST /onboarding/{role,interests,communities}` (try/catch, off the critical
  path) + `complete`. `buildRolePayload()` remaps `ROLE_FORMS` field ids
  (`level`→`eduLevel`, `experience`→`experienceLevel`, `type`→`employmentType`,
  `rateMin/Max`→`minRate/Max`, `portfolio`→`portfolioUrl`) to `roleSchema`; returns
  null when required fields missing. Smoke-tested: résumé/avatar presign→PUT→
  complete→PATCH round-trip. Build+lint clean, 69 tests.

- **Cleanup batch 1–3 — DONE (2026-09-08).**
  (1) **Clerk fully removed**: `@clerk/backend` + `svix` deps gone; `ClerkService`
  gutted to local-JWT + `loadtest:` only (names kept so guard/gateway/test-mocks
  are untouched); `auth.guard` JIT-provision path removed; `identity.service`
  sessions are stateless no-ops + `purgeAccount` doesn't call Clerk;
  webhook.controller/service/test + `clerkWebhookUserDataSchema` +
  `inspect_svix*` scripts deleted; `CLERK_*` out of config/env/spec fixtures.
  `/auth/sessions` endpoints kept (return empty) → no SPA change. Backend
  typecheck clean, **875/875 tests**, lint 0.
  (2) **MinIO `createbuckets`** one-shot added to
  `infra/docker/docker-compose.yml` (minio healthcheck + `mc mb --ignore-existing
  hatch-uploads` + download policy) — bucket auto-provisions on `up`.
  (3) **`frontend/scripts/realtime-smoke.mjs`** — two Socket.IO clients
  (`demo_ada`/`demo_grace` via `LOAD_TEST_AUTH_BYPASS=true`, now in `backend/.env`),
  DM over REST → other socket gets `MESSAGE_NEW` live + inbox unread + history.
  **Passes.** README "Run it locally" fully rewritten (local-JWT auth, no Clerk,
  seed users, loadtest bypass, createbuckets, smoke commands).

- **Feature + auth + polish batch — DONE (2026-09-08).**
  (A) **`PortfolioComposerScreen`** (`/work/new`) → `POST /portfolios` (block editor:
  blank-line→paragraph, `# `→heading, cover→image block; skills/intents/verification
  links); **`BlogComposerScreen`** (`/write-a-blog`) → `POST /blogs`. `content.js`/
  `.hooks.js` gained `createBlog`/`createPortfolio` + `textToPortfolioBlocks`.
  (B) **Google Sign-In**: backend `lib/auth/google-verify.util.ts` (RS256 vs Google
  JWKS, Web Crypto) + `GoogleAuthService` (upsert `clerk_id=google_<sub>`, same
  local JWT) + `POST /auth/google` + `GOOGLE_CLIENT_ID` (optional → 503 unset);
  frontend `AuthProvider.signInWithGoogle`, `src/utils/googleSignIn.js` (GIS),
  LoginScreen button gated on `VITE_GOOGLE_CLIENT_ID`.
  (C) **Playwright** `frontend/e2e/smoke.spec.js` + `npm run e2e` — login/post/
  notifications+messages, **3/3 pass** live. vitest `include:['src/**']` so it skips
  e2e.
  (D) **Rate-limit toasts** — `src/state/ToastProvider.jsx` wired into `queryClient.js`
  `QueryCache`/`MutationCache` onError → any 429 shows one deduped toast. Mounted in
  main.jsx above QueryClientProvider.
  (E) **`SettingsScreen`** nav trimmed to the 7 API-backed entries; mock-only screens
  hidden (routes kept). README + docs/setup + plan updated.

- **Open-scope close-out — DONE (2026-09-08, commit `159e248`).** Three items:
  (1) **ProfileScreen Work tab** — new `WorkTab` filters `useProfilePosts` to
  `postType === 'work'`, renders `PostCard`s linking to `/work/:id`; self-view
  gets an "Add Work" CTA. Tabs now `About/Posts/Work/Activities` for everyone.
  (2) **Onboarding role payload** — `ROLE_FORMS` field ids reconciled 1:1 with the
  backend `roleSchema` (`level`→`eduLevel`, `fieldOfStudy`→`field`,
  `experience`→`experienceLevel`, `type`→`employmentType`,
  `rateMin/rateMax`→`minRate/maxRate`, `portfolio`→`portfolioUrl`).
  `RoleDetailsStep` stores the segmented value under `config.segmented.id`;
  `buildRolePayload` is now whitelist-and-coerce (no remap) with a numeric
  helper for rates.
  (3) **Portfolio block editor** — `PortfolioComposerScreen` replaces the
  `textToPortfolioBlocks` textarea hack with a real add/reorder/delete block
  editor (`heading/paragraph/list/code/link/image/divider`), per-block image
  upload; `toApiBlocks` → ordered `{ordinal,blockType,contentText?,mediaId?}`.
  Live smoke: `POST /portfolios` mixed-block payload → 201, order preserved.
  Lint clean, 69 tests, build OK. `textToPortfolioBlocks` is now dead code.

**Remaining backlog** (plan "### Still open"):
- `/socket.io` prod config (leave `VITE_WS_URL` empty).
- cosmetic `ClerkService`→`SessionAuthService` rename.
- drop the now-dead `textToPortfolioBlocks` from `content.js`.
- Wire the hidden settings screens if/when endpoints exist.
- HLD: Cloudflare hosting, CI activation (+ run the Playwright e2e there).
- Per-domain recipe: port from `frontend/reference/expo-api-lib/<domain>.ts` →
  `src/services/<domain>.js` (+ `.hooks.js`), wrap screens in `<QueryBoundary>`.

Verification: `docker compose -f backend/infra/docker/docker-compose.yml up -d`, backend
`npm run dev` (:3000), frontend `npm run dev` (:5173). Paste a real token into
`frontend/.env` `VITE_DEV_TOKEN` to see authed data.
