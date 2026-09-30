# Hatch Mobile App & Cross-Platform Sharing — Product Requirements Document

**Status:** Living document · Last updated 2026-09-27
**Owner:** Engineering (Piyush Soni)
**Parent document:** [`hatch-prd.md`](./hatch-prd.md) — the product-wide PRD. This document covers one initiative inside it: the native mobile client and the API layer it shares with the web app. Read the parent PRD first for product context (personas, feature list, backend contract); this doc does not repeat it.
**Related:** [ADR 0003](../decisions/0003-web-client-is-the-vite-react-spa.md) (web as primary client), [ADR 0005](../decisions/0005-removed-nested-expo-app.md) (the old Expo app's removal — reversed by this initiative), [ADR 0008](../decisions/0008-replace-clerk-with-local-jwt-auth.md) (local JWT auth), [`docs/development/integration-plan.md`](../development/integration-plan.md) (engineering execution log, milestone-by-milestone).

---

## 1. Summary

Hatch is rebuilding a native mobile app (`mobile/`, Expo/React Native), reversing an earlier decision to defer native clients (ADR 0005) in favor of the web SPA alone. Rather than re-deriving the API integration from scratch, the mobile app reuses the web app's already-proven service layer — and partway through this build, that reuse was formalized into a shared package (`@hatch/api`) that both clients now import, eliminating a growing duplication problem between the two codebases. In parallel, both clients are being audited screen-by-screen against the team's Figma source of truth and brought into visual alignment.

This document exists so anyone joining this effort — engineering, design, or product — can see what's being built, why, what's done, and what isn't, without reading the full commit history.

## 2. Background & problem statement

- **The mobile app was removed once already.** A nested Expo app under `backend/frontend/` was deleted (commit `1a3d8ee`, recoverable at `84eb835`) because it had rotted into repo clutter — a duplicated copy of the design system, stray asset exports, and Clerk-based auth that had already been replaced everywhere else. ADR 0005 documented that removal and the product direction settled on the web SPA as *the* client (ADR 0003).
- **The product still needs a native app.** A responsive web page cannot provide push notifications, a home-screen presence, or native performance — all things Hatch's roadmap assumes. The removal was about cleanup, not a permanent decision against native.
- **Rebuilding it naively would have repeated the original mistake.** The original app vendored its own copy of the design system and its own API client. This time, the design system (`@hatch/ui`) is a real shared package the app installs, not a copy — and the API/business-logic layer started the same way (ported file-by-file from the web app's proven implementation) but that approach itself began accumulating the exact duplication problem ADR 0005 was reacting to: ~20 domains' worth of API-call functions, query hooks, and data mappers existing twice, one copy per client, silently drifting apart. That duplication was caught and eliminated mid-build (§6.3).
- **Design fidelity was assumed, not verified.** Screens were built against the team's existing Figma file, but no systematic pass had confirmed the web app itself matches that file. That audit is now underway (§6.4) and surfaced real gaps within the first screen reviewed.

## 3. Goals

1. Ship a native Android/iOS Hatch app with feature parity to the web app's implemented screens, built on the same backend contract (no backend changes).
2. Never let the web and mobile clients' business logic (API calls, caching, data shaping) diverge again — one shared implementation, not two.
3. Bring both clients into verified visual alignment with the Figma source of truth, screen by screen, rather than assuming alignment.
4. Keep the web app fully functional throughout — this is additive work, not a rewrite of what already ships.

## 4. Non-goals

- Not re-litigating ADR 0003 (web remains a first-class client, not deprecated).
- Not a backend rewrite — the mobile app and the shared package consume the existing `/api/v1` contract unchanged.
- Not full design-system convergence (web adopting `@hatch/ui`, or vice versa) — the two clients keep their own UI component layers (Radix Themes for web, Shopify Restyle for native); only the Figma *fidelity* of each is in scope, not merging their component systems. That convergence is tracked as future scope in the parent PRD (§17, §26).
- Not shipping to app stores in this phase — this covers development-complete, device-verified functionality; store submission (signing, listings, review) is a later, separate effort.
- Media upload, in-app search, and push registration are explicitly out of scope for the milestones completed so far (§5) — they're scoped into M8, not started. Messaging UI (M7) is now done (§5).

## 5. Scope & milestone status

The mobile app is built in the same domain-by-domain sequence the original web integration used (see the parent PRD's engineering log). Each milestone ports one or more domains: API/hooks (via the shared package, §6.3) plus native screens built on `@hatch/ui`.

| # | Domain | Status | Notes |
|---|---|---|---|
| M0 | Foundation | ✅ Done | Workspace scaffold, local JWT auth, realtime socket client, navigation shell, login (2026-09-29: restyled against the real Figma export, plus signup/OTP/password-reset and Google Sign-In — see below) |
| M1 | Home feed + engagement + onboarding | ✅ Done | Home, post detail, comments, text composer, full onboarding flow |
| M2 | Profile + connections + settings | ✅ Done | Profile incl. edit/experience/education/skills, connections, settings |
| M3 | Communities | ✅ Done | List, detail, members, moderator panel, role management |
| M4 | Events | ✅ Done | List, detail, RSVP |
| M5 | Jobs + Work | ✅ Done | Jobs discover/saved/applied/preferences/detail/apply; Work feed/detail/analytics/portfolio composer |
| M6 | Company + Recruiting | ✅ Done | Company profile/create, job dashboard, new job, job view, applicants list/detail, interviews, schedule interview; reached via Settings → Your company |
| M7 | Messaging + Realtime UI | ✅ Done | Messages list, conversation screen, notifications screen, live unread badges on Home |
| M8 | Search + Verification + Media + Push | 🟡 Built, not device-verified | Search screen, avatar/cover/résumé/post-image/chat-image upload, Vinden verification panel on Work detail, push token registration (`PUT /devices`). Typecheck clean; not yet exercised on an emulator/device. Push: backend sends via FCM, so Android registers the FCM token; iOS delivery needs Firebase configured in the app |

**Deliberately deferred within completed milestones** (not gaps, explicit scope cuts): real reason-picker action sheets (currently a native `Alert` with static reasons); native date pickers for experience/education forms (plain `YYYY-MM-DD` text fields instead); `WorkAnalyticsScreen`'s and `PortfolioComposerScreen`'s cover-image fields (text-only block editor, matching the post composer's same scope cut); rich notification preview cards (M7 — the real API mapper never populates one, only mock data did on web); group-admin management screens (M7, not built).

**Auth capability beyond the original milestones (2026-09-29):** local auth
was, until now, a single hardcoded bootstrap admin plus Google sign-in with
no way to actually create an account. Login/Create Account/Verify
OTP/Account Verified/Reset Password were all restyled against the real
Figma auth export, and the backend gained the capability those screens
needed: `EmailAuthService` (`POST /auth/register`, `/auth/verify-otp`,
`/auth/resend-otp`, `/auth/forgot-password`, `/auth/reset-password`) —
6-digit OTP email verification via MailHog locally, `LocalAuthService.login`
now authenticates these accounts too. Mobile's Google Sign-In button is
wired end-to-end (GIS on web, `expo-auth-session` on native) but stays
hidden until `EXPO_PUBLIC_GOOGLE_CLIENT_ID` + the backend's matching
`GOOGLE_CLIENT_ID` are actually set — see `mobile/.env.example`.

**Verified on a real device:** the app was built, installed, and exercised on a hardware-accelerated Android emulator and, separately, run as a web preview via React Native Web (`expo start --web`) for fast iteration. Both surfaced and led to fixing two real bugs: a `react-native-svg` native-autolinking gap (a transitive-only dependency silently failing to link) and a login screen that never navigated away after a successful sign-in (no route guard reacted to the auth-state change). Full device-verification notes: [`docs/development/integration-plan.md`](../development/integration-plan.md#live-device-verification-2026-09-27).

## 6. Requirements

### 6.1 Functional

- FR-1 Every mobile screen calls the same backend endpoints, with the same request/response shapes, as its web equivalent — no parallel API surface.
- FR-2 Auth token storage is platform-appropriate (`expo-secure-store` on native, `localStorage` on web) but exposed through an identical `getToken()` contract to the shared client, so business logic never branches on platform.
- FR-3 Every screen ported from web preserves that screen's validation rules, error states, and optimistic-update behavior exactly (e.g. reaction toggles, save/apply mutations) — the mobile UI may look different, but the data behavior must not.
- FR-4 New mobile-only capability (push notifications) is additive to the shared backend contract (`PUT /devices`), not a divergent one.

### 6.2 Non-functional

- NFR-1 The mobile app and the web app must both build and pass their existing test suites after any shared-package change — a change that fixes one client cannot silently break the other.
- NFR-2 No native-only or web-only business logic duplicated across the two clients' own source trees going forward (see §6.3's enforcement mechanism).
- NFR-3 Design-fidelity fixes must not regress existing behavior — every fix is verified against the relevant screen's test coverage before being considered done.

### 6.3 Shared API layer (`@hatch/api`)

**Problem.** By M6, the mobile app's `src/services/*` directory mirrored the web app's `src/services/*` directory almost file-for-file — ~20 domains, each with an API-call layer, TanStack Query hooks, and view-model mappers, duplicated with only the type annotations differing. A backend contract change or bug fix in that logic had to be applied twice, and nothing enforced that it would be.

**Resolution.** The framework-neutral parts (API-call functions, query hooks, data mappers, shared constants — everything with no dependency on `localStorage`, `expo-secure-store`, or the DOM) were extracted into a new workspace package, `packages/api` (`@hatch/api`), consumed by both `frontend/` and `mobile/`. What stays genuinely per-client: token storage and the thin `ApiProvider` that wires the shared client to each app's own `AuthProvider`. Both apps' old `src/services/*` files are now one-line re-export shims (`export * from '@hatch/api/feed'`), so no screen or component had to change.

This also means the six domains the mobile app hadn't reached yet (M7/M8: identity, media, messages, notifications, search, verification) moved into the shared package unchanged — those milestones will never have to duplicate them in the first place.

**Verification:** mobile `tsc --noEmit` clean; mobile's Metro web bundle builds clean; web's production build (`vite build`) succeeds; web's full test suite passes (69/69). One real, pre-existing-but-newly-surfaced bug was found and fixed in the process: a duplicate React instance (the web app's React 19 vs. the workspace-hoisted React 18 pulled in for mobile) that broke `@tanstack/react-query` inside the web test runner — fixed with explicit module aliasing in Vite's config.

### 6.4 Figma design-fidelity audit

**Problem.** Screens across both clients were built against the team's Figma file, but fidelity was never systematically verified — screens may have drifted from the source of truth, or never matched it precisely to begin with.

**Approach.** Each screen is compared against its Figma frame — originally via Figma's MCP design-context tooling, then (once that hit its plan's rate limit) against a full local export of the file (9 zip archives covering every page, 324 screens total, plus the design system and raw assets — see §9). Scope is being taken one Figma page at a time, starting with **Onboarding**.

**Status so far (Onboarding page, frontend web client):**

| Screen | Finding | Status |
|---|---|---|
| Name step | Matches Figma — header copy, progress bar, field placeholders, button state all correct | No change needed |
| Avatar step — picker structure | Matches (preset grid + divider + upload affordance) | No change needed |
| Avatar step — avatar artwork | Figma specifies 24 fully illustrated character avatars; the client rendered flat colored circles with a generic icon as a placeholder | ✅ Fixed — see §6.5 |
| Avatar step — upload button | Figma specifies an outline/accent-colored button with an eye icon; the client used a grey surface button with an upload icon | ✅ Fixed |
| Role select | Matches structurally; Figma highlights the selected row with an outline only, the client also tints its background | Minor, not fixed |
| Role details (Student form, taken as representative) | Matches exactly — title, subtitle, all field labels and options. The client corrects a typo present in the Figma copy ("Collage" → "College") | No change needed |
| Interests | Header/subtitle copy and layout match. Two real gaps: the topic list was missing 4 of Figma's topics (Sci-Fi, Fantasy, Comics, Board Games), and the screen wasn't skippable despite Figma showing a Skip control and the product spec requiring it | ✅ Fixed |
| Join communities | Header and card actions match. The step-progress bar was missing entirely (every other step has one) | ✅ Fixed |
| Join communities — card richness | Figma cards carry a real cover photo, a circular community-icon badge, category tag chips, and a member-avatars social-proof line ("Join Alicia, Marcus and 2K more") with two stats. `COMMUNITIES` (`frontend/src/data/mockData.js`) already carried `tags`, `socialProof`, `memberCountLabel`, `postsCountLabel`, and `membersList` — the screen just wasn't rendering them. Added `icon` (emoji badge) and `photo` (cropped from the Figma export, `frontend/public/communities/*.jpg`) as the two genuinely missing fields, then rewired the card to use all of it | ✅ Fixed |
| All set | Copy and button match exactly. Two gaps: the screen had no header at all ("You're all set!" + back arrow), and its illustration was a hand-drawn approximation (built while Figma's export was rate-limited, per the code's own comment) rather than the real artwork | ✅ Fixed — both, once the real illustration was recovered from the export |

Mobile's onboarding flow was built directly against this same Figma page during M1 and is believed closely aligned already, but has not been through this same explicit audit pass.

**Onboarding page: audit complete, no open items.** Every screen has been reviewed at least once and every confirmed gap fixed, except the Role select cosmetic difference (§ above, minor, not fixed).

A visual gallery of the exported reference screens, with per-screen audit status, is published at [`claude.ai/artifact/L9ubF1gb7RXgHo6xS6rdS3`](https://claude.ai/artifact/L9ubF1gb7RXgHo6xS6rdS3).

**Status so far (Home page, frontend web client) — 1 of 56 exported screens reviewed:**

| Screen | Finding | Status |
|---|---|---|
| Main feed | Header (avatar + greeting, search/messages/notifications icons), the collapsible "All ▾" filter (`FeedFilterBar`), "+ Add New", and post-card layout (`PostCard`: name/role/time, connect button, expandable text with "Read more", reactions row) all match structurally | No change needed |
| Main feed — avatars | Figma's mock post authors have real photos; the live client's demo users don't, so `PostCard` falls back to flat-color circles | Not a code gap — seed-data limitation, not tracked as a fix |

The Home page's export has 55 more screens not yet reviewed (connection states, reaction states, comment sheet, search results across 8 tabs, full-post/video view, the blog/work composers). Scope for a future pass.

### 6.6 Design-token cross-check

**Approach.** `design-tokens.json` (from the asset export, §9) exposes Figma's full token graph: 818 color primitives (the standard Radix Colors library, imported wholesale — not Hatch-specific, so low drift risk), a 236-variable semantic "Theme" layer (Product/Neutral/Error/Warning/Success/Info, each as Solid + Translucent 1–12 ramps — this *is* Hatch-specific curation and the meaningful comparison target), plus Radius, Scaling, text styles, and the fonts actually used across the file. This was checked against `design-system/tokens/tokens.json`, the hand-authored source `@hatch/ui`'s theme is generated from.

**Limitation.** The semantic layer's values are Figma variable *aliases* (pointing to other variables by internal id), and the export doesn't carry each variable's own id — so an alias chain can't be fully resolved offline. Verification instead spot-checked the underlying primitive values directly (which *are* literal hex in the export) for every semantic color family in use.

**Result — no drift found.** The Product/accent ramp (design-system steps 1–12) matches Figma's `Variables/Product/50–900` scale exactly, step for step, in both light and dark mode. `danger`/error (Radix Red), `warning` (Radix Amber), and `success` (Radix Green) all match exactly at steps 9 and 11 (the ones `@hatch/ui` actually uses), in both modes. The configured type family (`Graphik-Regular`/`Graphik-Medium`) is confirmed present in the file's actual font usage. Spacing uses a clean 4/8px-based scale consistent with every reviewed screen's visible grid. `design-system/tokens/tokens.json`'s own comments already noted these primitives were "extracted via use_figma" previously — this check confirms that extraction has held up and shows no sign of drift since.

**Not exhaustively checked:** all 236 semantic variables individually (spot-checked the 4 in active use instead, per the alias limitation above), the 60 Radius and 45 Scaling variables, and the 36 text styles' exact size/line-height/letter-spacing values beyond the font-family check.

### 6.5 Avatar artwork fix

The 24 illustrated avatars have no individual export anywhere in the Figma file or its asset bundle — only as a rendered composite inside the full Avatar-step screenshot. Recreating them as 24 separate hand-drawn assets was out of scope; instead, the composite was cropped once into a single sprite sheet (`frontend/public/onboarding-avatars.png`, 6 cols × 4 rows) and the picker now renders each cell via CSS `background-position`, matching the pattern already used for the design system's own icon sprites. `PRESET_AVATARS` (`frontend/src/data/mockData.js`) carries each avatar's grid coordinates; the picked-avatar preview circle and the grid swatches both use it. Verified against the existing onboarding test suite (69/69 passing after updating one assertion to the richer avatar shape `{id, color, col, row}`).

## 7. User impact

- **End users:** gain a native app with push notifications, home-screen presence, and native performance, covering everything through Jobs/Work/Company/Recruiting (M0–M6) plus messaging and notifications (M7). Search and media upload remain web-only until M8.
- **Design/product stakeholders:** get a verifiable, screen-by-screen record of where each client does and doesn't match the design source of truth, instead of an assumption of fidelity.
- **Engineering:** a single place to fix API/business-logic bugs or ship backend-contract changes, instead of two.

## 8. Success metrics

- **Parity:** number of web-implemented domains with a corresponding, feature-complete mobile screen (currently 16 of 18; target 18 of 18 at M8).
- **Duplication:** zero business-logic files present in both `frontend/src/services/` and `mobile/src/services/` as real implementations (both are now shims by construction — regressions would show up as a re-introduced non-shim file in either directory).
- **Design fidelity:** number of Figma-reviewed screens with zero open findings, per client, tracked page-by-page as the audit proceeds.
- **Stability:** both clients' test suites and production builds stay green through every milestone (tracked per-PR, not a lagging metric).

## 9. Open questions

1. ~~**Figma file access.**~~ **Resolved 2026-09-28.** Figma's MCP integration remained limited to the Onboarding page, but the full file was separately exported to local PNGs via Figma's own browser export (9 zip archives: every page's screens, the 41-board design system, and the raw assets — 163 images, 3,091 icons, `design-tokens.json` with 1,159 variables). The audit and any further asset work now runs off these local exports; the MCP tool is no longer the bottleneck.
2. ~~**Figma API rate limit.**~~ **Resolved 2026-09-28**, same export — the illustrated-avatar asset (§6.4) was recovered from it and shipped (§6.5).
3. **App store submission scope.** Not yet decided whether store listing/signing/review work is tracked under this initiative or a separate one.
4. **Mobile-side Figma audit.** Should mobile's onboarding (built against Figma directly, not yet formally audited) go through the same explicit review as web, or is "built against the reference" sufficient given it was done more recently?
5. ~~**M7/M8 sequencing.**~~ **Resolved 2026-09-29** — Messaging + Realtime (M7) was built next; M8 (Search + Verification + Media + Push) is now the open milestone.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Shared-package refactor introduces a subtle behavioral regression in one client while fixing the other | Both clients' full build + test suite re-verified after every shared-package change (see §6.3 verification) |
| Continued native-vs-web divergence if a future contributor adds logic directly to a client's `services/` shim instead of `@hatch/api` | Shim files contain nothing but a re-export — any real logic added there is a visible, reviewable anomaly, not a silent duplicate |
| The local Figma export (9 zips, ~600MB) lives outside version control, on one machine | Not yet mitigated — worth deciding whether any of it (the sprite sheets, `design-tokens.json`) should be committed to the repo now that it's in active use by shipped code (§6.5) |

## 11. Dependencies

- Figma — design source of truth. MCP integration for live queries (plan-tier rate limited); a full local export (9 zips, exported 2026-09-28) is the practical day-to-day reference until/unless that's revisited.
- Existing backend (`backend/`) — unchanged by this initiative; both clients consume `/api/v1` as-is.
- `@hatch/ui` design system — native client's component layer (pre-existing, not part of this initiative's scope).
- npm workspaces (`frontend/`, `mobile/`, `design-system/`, `packages/api/`, `backend/`) — the mechanism making the shared package possible.
