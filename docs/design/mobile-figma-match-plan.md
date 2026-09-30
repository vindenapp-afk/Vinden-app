# Plan — Match the mobile app to the Figma export (all screens)

## Context
The user wants the **mobile app (`mobile/`) to look exactly like the Figma export** in `C:\Users\ASUS\Downloads\hatch all`, following the user flow, and the app to be stable on their phone (Expo Go). So far: the auth Landing + Login screens were rebuilt and verified to ≈2 px (commit `d6b7723`); Home feed and Communities list were matched earlier; a root ErrorBoundary was added. The rest is unmatched.

**Scope (counted from the export):** 283 app screens + 41 design-system reference frames = 324 (the user's "~320").

| # | Section (export folder) | Screens | Mobile today |
|---|---|---:|---|
| 1 | Auth & entry (`01`: Authentication, Hatch Pro, Spotlight, Cover, Web auth) | 24 | Landing+Login done; create/verify/reset exist, unaudited |
| 2 | Onboarding (`01`: Onboarding) | 20 | Flow exists, never audited |
| 3 | Home (`02`) | 56 | Feed matched; most sheets/variants missing |
| 4 | Events & Jobs (`03`) | 19 | Screens exist, unaudited; filter sheets missing |
| 5 | Profile, Settings, Company (`04`) | 60 | Screens exist, unaudited; several views missing |
| 6 | Messages & Notifications (`05`) | 20 | List/chat/notifications exist; community chat missing |
| 7 | Communities (`06`) | 40 | List matched; admin/mod/analyst/sections missing |
| 8 | Work (`07`) | 44 | Feed/detail/analytics exist; AI-layer flows missing |
| — | Design System (`08`) | 41 | Reference only (tokens, components, icons) — not screens |

Out of scope: `Authentication (Web)` (2, web-only), `Cover` (1, marketing), design-system frames as screens.

## Decisions (confirmed with the user)
- **Font:** Inter as a stand-in for Graphik. Load Inter under the existing names `Graphik-Regular` / `Graphik-Medium` via `expo-font` in `mobile/app/_layout.tsx` — `@hatch/ui` text variants already reference those names (`design-system/src/theme/tokens.ts` `textVariantsRamp`), so no design-system change. Font files go in `mobile/assets/fonts/` (on D:). Swappable if Graphik is supplied.
- **Screens with no backend** (AI-layer flows, Hatch Pro, Campus Rep, Spotlight, community chat, auto-add moderators — roughly 40–60; exact list fixed in the manifest): **build the UI exactly as designed, reachable, with sample data and a small "Preview" tag; never write fake data to the server.** Backend stays frozen; each such screen gets a one-line note listing the endpoints it would need.
- **Order:** flow order (sections 1→8 above).

## Method — the same loop for every flow (batch of related screens)
1. **Read** the design PNGs for the flow (frame is 393 pt wide @2× → px ÷ 2 = pt; the frame includes a 59 pt iOS status area, so offset from the safe-area top = design y − 59).
2. **Measure** margins, heights, radii, type sizes, colours; map colours to theme tokens (`design-system/src/theme/theme.ts`) — fix tokens only if a colour truly isn't in them.
3. **Implement** in the existing screen (e.g. `mobile/src/features/<area>/*Screen.tsx`, routes in `mobile/app/`), or add a new one. Reuse: `@hatch/ui` atoms (`Box`, `Text`, `Button`, `Tag`, `Avatar`, `IconButton`, `TextField`…) and the existing shared pieces `mobile/src/features/auth/authUi.tsx` (AuthScreen, PillButton, ProviderButton), `PillField`, `mobile/src/components/ScreenHeader.tsx`, `QueryBoundary.tsx`, `StepProgress.tsx`, `home/FeedFilterSheet.tsx` (sheet pattern). Data always through `@hatch/api` hooks via `mobile/src/services/*` shims (add a hook to `packages/api` only if a needed endpoint has none — e.g. blogs composer uses existing `createBlog`).
4. **Verify visually:** render in the browser at 393×852 @2× with `.local/tools/shot.js` (web Metro on :8082), place it next to the design PNG, and compare element positions. Target ≤ 3 pt difference and exact token colours. Record result in the manifest.
5. **Verify code:** `npx tsc --noEmit` (mobile) every batch; `npx expo export --platform android` per section (catches any broken route); web tests/build if `packages/api` or shared code changed.
6. **Commit per flow** (under the user's name, **no Claude trailer**), not pushed unless the user says so. Generated artefacts (shots, logs, manifests' scratch) live in `D:\Vinden-app\.local\` — nothing on C:.
7. **Phone check per section:** user reloads Expo Go; I fix what they report.

## Phase 0 — Foundation (before any section)
- Inter font loaded + wired (above); hold splash until fonts ready.
- `docs/design/screen-manifest.md`: one row per screen → design file path, mobile route/component, status (`done` / `restyle` / `new` / `preview` / `skip`), backend-backed yes/no, verified date. Generated once from the export listing, updated as work proceeds.
- `.local/tools/compare.js`: side-by-side (design | app) image for fast review; reuse `shot.js`.
- Shared primitives built once when first needed (bottom sheet via RN `Modal` following `FeedFilterSheet`, chip row, list row, segmented header) and reused by later sections.
- Metro note: start Metro **without** `CI=1` in the user's own terminal for live reload (CI mode disables file watching — caused stale bundles earlier).

## Sections (what changes)
1. **Auth & entry (24):** finish Create Password (2), Error States (3), Reset Password (4), Sign Up Verify OTP (3) on `authUi` — files `mobile/app/(auth)/create-account.tsx`, `reset-password.tsx`, `mobile/app/verify-otp.tsx`, `account-verified.tsx`; Hatch Pro (2) and Spotlight (1) as preview screens. Landing + Login already done.
2. **Onboarding (20):** audit/restyle `mobile/src/features/onboarding/*` — Username (2), Student (3), Working Professional (3), Founder (3), Freelancer (3), Adding multiple roles (4), Interests, Join Communities, All set.
3. **Home (56):** Home + Perfect Home variants (6) on `HomeFeedScreen`; + Add New menu (2); + Create Blog (4, new, `createBlog` exists); + New Post variants (10) on `PostComposerScreen`; Comment (2); Connection (3); Full View (5) on `PostDetailScreen`; Post Options (2); Reaction (9, backend reactions exist); Search (11) on the new `SearchScreen`; Send/share (1).
4. **Events & Jobs (19):** `EventsScreen`, `EventDetailScreen`, Filter sheets (7, new), `JobsScreen`, Empty State, Saved & Applied.
5. **Profile, Settings, Company (60):** own / connection / stranger profile views (≈16) on `ProfileScreen`; Edit Profile (4); Inner Pages (4); Settings (12) + Options (2); Campus Rep (3, preview); Company (2), Company View (4), Create a Company (1), Job Dashboard (6), New Job (3); Spotlight (1, preview).
6. **Messages & Notifications (20):** chat (6) on `ConversationScreen`; Message View/Search (4); Notifications + filter/options (4); Community Chat (6, preview unless the existing group-conversation API covers it).
7. **Communities (40):** Communities/Community (5) and Sections (4); New Community/Event/Post (10); Admin / Moderator / Analyst views (10) on the existing moderator screens; Leave (3), Report (3), Auto-add moderators (1, preview), AI-layer additions (3, preview).
8. **Work (44):** Work + Read (5), Section 1 (6), Create Work (6), Work View variants (9); Upload Flow (6), Vouch Flow (6), Analytics & Profile (5), Work View AI layer — the four "AI Layer" groups are preview unless an existing endpoint backs them (works/vouches/analytics/verification endpoints already exist and will be used where they fit).

## Pacing / checkpoints
~45 flows. Finish and commit one section, then pause for the user's phone review before the next. Expect several sessions; Phase 0 + Section 1 first.

## Risks
- Design frames are iOS (Dynamic Island); Android insets differ → always position relative to safe-area, not absolute.
- Expo Go: no push, no Google sign-in; a dev build would be needed for those (not part of this plan).
- Data-dependent screens need seed data (demo users exist); empty-state frames need an empty account.
- Preview screens must be clearly labelled so they aren't mistaken for working features.

## Verification (end of each section)
1. Side-by-side compare images for every screen in the section, all within tolerance (manifest updated).
2. `npx tsc --noEmit` in `mobile/`; `npx expo export --platform android` succeeds.
3. If shared code touched: `frontend` tests (69) + build, `backend` untouched.
4. User reloads Expo Go (`exp://192.168.1.229:8081`), walks the section's flow, reports differences.
5. Commit (user's name only). After approval, a copy of this plan is saved to `docs/design/` in the repo (D:).
