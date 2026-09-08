# Hatch — Product Requirements Document

**Status:** Living document · Last updated 2026-09
**Sources:** `docs/product/hatch-product-spec.md` (behavioural spec), `docs/product/frontend-screens.md` (web screen spec), `docs/product/vinden-verification.md`, `docs/architecture/system-architecture.md`, and the code (`backend/src/modules/*`, `backend/prisma/schema.prisma`).

> **How to read this.** Each feature area is tagged:
> **[Implemented]** — built and covered by tests on the backend (861 unit tests);
> **[Web: partial]** — backend done, web SPA wiring in progress;
> **[Web: mock]** — exists in the web SPA on mock data only;
> **[Proposed]** — not built; explicitly a future improvement.
> The backend API is feature-complete for MVP; the web client is being wired to it screen by screen.

---

## 1. Product overview

Hatch is a **mobile-first professional networking platform** that combines a
LinkedIn-style identity graph with community, events, a jobs marketplace with a
built-in ATS, and a portfolio ("Work") layer whose engagement primitive is a
**vouch** — a peer endorsement of a specific skill demonstrated by a specific
piece of work — rather than a like. An AI subsystem ("Vinden") verifies that
Work posts represent genuine effort (GitHub history, document provenance).

The platform is delivered as:

- a **NestJS API** (`backend/`) — modular monolith, `/api/v1`, Clerk auth, Prisma/Postgres, Redis, BullMQ, S3;
- a **web SPA** (`frontend/`) — Vite + React, currently being wired to the API;
- a **design system** (`design-system/`, `@hatch/ui`) — token-first, Expo/RN.

## 2. Problem statement

Existing professional networks optimise for reach and vanity metrics. For
early-career people, founders, and freelancers this produces three failures:

1. **Credibility is unverifiable.** A profile lists skills and projects with no
   proof; endorsements are reciprocal noise.
2. **Discovery is shallow.** "People you may know" and keyword job search ignore
   what someone has actually built and what they are actually looking for.
3. **The graph is monolithic.** There is no first-class notion of the community,
   cohort, or event a relationship came from.

Hatch's bet: make **demonstrated work** the unit of reputation, scope
relationships to **communities and events**, and match jobs on **intent +
embeddings** rather than keywords.

## 3. Target users

- **Students** (college / high-school) building a first portfolio and network.
- **Founders** showcasing a startup, finding collaborators, hiring.
- **Working professionals** growing a reputation, exploring moves.
- **Freelancers** advertising availability, rates, and proof of past work.
- **Recruiters / company admins** posting jobs and running a lightweight ATS.

Geography: India-first (infra in `ap-south-1`), English-only for MVP.

## 4. Personas

| Persona | Goals | Frustrations Hatch addresses |
|---|---|---|
| **Aisha, 2nd-year CS student** | Build a portfolio, join her college + interest communities, land an internship | No credible way to show class/side projects; internships buried in generic feeds |
| **Rohan, solo founder** | Show the product, recruit a co-founder, hire first 2 engineers, raise awareness | Cold outreach ignored; no place that ties "what I built" to "who I need" |
| **Meera, 5-yr product designer** | Curate best work, be discoverable for senior roles, mentor in a community | Endorsements are meaningless; recruiters can't see depth |
| **Sam, freelance developer** | Advertise availability + rates, prove past delivery, get project leads | Portfolio and "open to work" live in five different places |
| **Priya, recruiter / company admin** | Post roles, see ranked applicants, schedule interviews without a separate ATS | Full ATS is overkill; LinkedIn recruiter is expensive and keyword-only |

## 5. Product goals

1. Make a Hatch profile a **credible** professional record — verified work, vouched skills.
2. Deliver a feed and discovery surface that ranks on **connection + topic + demonstrated work**, not engagement bait.
3. Give founders/recruiters an **end-to-end hire flow** (post → rank → interview) inside the product.
4. Make **communities and events** first-class contexts for relationships and content.
5. Keep the client fast and the platform operable by a small team (modular monolith, async side-effects, clear extraction seams).

## 6. Non-goals

- Not a general social network / no algorithmic virality mechanics.
- No paid ads or promoted posts in MVP.
- No full enterprise ATS (offer letters, background checks, HRIS sync).
- No video-first / short-form product in MVP (`short_video`, `podcast`, `product` post types are schema placeholders, **[Proposed]**).
- No multi-language / i18n in MVP.
- No public web profiles / SEO surface in MVP.
- Native mobile apps are deferred (a nested Expo app was removed — ADR 0005).

## 7. Core features

| # | Area | State |
|---|---|---|
| 7.1 | Authentication & session | **[Implemented]** (Clerk / Google OAuth) · **[Web: mock]** |
| 7.2 | Onboarding (name, avatar, role, role details, interests, communities) | **[Implemented]** · **[Web: mock]** |
| 7.3 | Home feed (posts, articles, work, event cards; filters; infinite scroll) | **[Implemented]** · **[Web: partial]** — read + reactions wired |
| 7.4 | Content authoring (text/media post, Markdown blog, Work portfolio) | **[Implemented]** · **[Web: mock]** |
| 7.5 | Engagement (6 reaction types, threaded comments, repost, save, share, report, mute) | **[Implemented]** · **[Web: partial]** |
| 7.6 | Profile (Activities / About / Work / Posts tabs; edit; experience/education/skills/social links) | **[Implemented]** · **[Web: mock]** |
| 7.7 | Connections (request / accept / remove; states: none, pending, accepted, blocked) | **[Implemented]** · **[Web: mock]** |
| 7.8 | Communities (visibility, member roles, posting access, moderation, invites, join requests, roles/analytics) | **[Implemented]** · **[Web: mock]** |
| 7.9 | Events (categories, RSVP states, capacity, speakers, tags, `.ics` export, feed cards) | **[Implemented]** · **[Web: mock]** |
| 7.10 | Jobs — seeker (preferences, embedding match, discover, save, apply, saved/applied) | **[Implemented]** · **[Web: mock]** |
| 7.11 | Company + recruiter panel (create company, post job, applicants, ATS stages, interviews) | **[Implemented]** · **[Web: mock]** |
| 7.12 | Work section (portfolios, **vouches**, intents/"missing piece", creator analytics, community sharing) | **[Implemented]** · **[Web: mock]** |
| 7.13 | Vinden verification (GitHub / PDF proof-of-work scoring via AI sidecar) | **[Implemented]** · **[Web: n/a]** |
| 7.14 | Messaging (1:1 + group conversations, content types, permissions/roles, hide/delete scopes) | **[Implemented]** · **[Web: mock]** |
| 7.15 | Realtime (Socket.IO gateway: new message, typing, read receipts, unread counts, notification badge) | **[Implemented]** · **[Web: mock]** |
| 7.16 | Notifications (categories, date filter, per-type/per-user mute, preferences, push devices) | **[Implemented]** · **[Web: mock]** |
| 7.17 | Search (All / Posts / People / Communities / Blogs; recent searches) | **[Implemented]** · **[Web: mock]** |
| 7.18 | Settings (account, profile, privacy & visibility, notifications, integrations, communities & feed, security/sessions, data & legal, billing) | **[Implemented]** · **[Web: mock]** |
| 7.19 | Media pipeline (direct-to-S3 presigned upload; CDN URLs) | **[Implemented]** · **[Web: proposed]** |
| 7.20 | Billing / Hatch Pro | **[Proposed]** (settings screen is a placeholder) |
| 7.21 | Campus Representative programme | **[Proposed]** (flagged "coming soon" in spec) |

## 8. Feature requirements (per area)

### 8.1 Authentication & session — [Implemented]
- Sign-in via Clerk with **Google OAuth** as the only method for MVP (Apple, email OTP → V2).
- Backend never runs an OAuth callback: the client completes Clerk sign-in, then calls `GET /api/v1/auth/me` for the **routing decision** (`onboarding` | `home`) plus the user payload (id, username, email, name, avatar).
- Just-in-time user provisioning: if the Clerk `user.created` webhook hasn't landed, the auth guard provisions a `pending_onboarding` row from Clerk on first request.
- Account lifecycle (`AccountStatus`): `pending_onboarding` → `active`; `suspended`; `pending_deletion` (login blocked except the un-delete route) → purge after 30 days (anonymise authored content, hard-delete relationship/private rows).
- Multiple concurrent device sessions allowed; listed + revocable in Settings → Security (`GET /auth/sessions`, `DELETE /auth/sessions/:id`, Clerk-backed).
- Edge cases: OAuth cancelled → back to landing; token verification failed → retry; offline → preserve input; session expired → landing.

### 8.2 Onboarding — [Implemented]
- Steps: **Name** (first required, letters only, ≤50; last optional) → **Avatar** (24 presets or upload; skippable; default assigned) → **Role** (exactly one of Student / Founder / Working Professional / Freelancer; multi-role → V2) → **Role details** (role-specific form, mostly skippable, minimum one key field to proceed) → **Interests** (skippable, but if not skipped must pick ≥3 topics) → **Join communities** (recommended list; no skip, Continue always enabled) → **Completion** (sets `is_onboarding_complete = true`).
- Resume: `onboarding_step` (INT) + `is_onboarding_complete` (bool) drive resume-from-last-step on re-login.
- `OnboardingGuard` blocks non-onboarded users from gated routes; `@SkipOnboardingCheck()` exempts onboarding + `/auth/me` + media upload + webhooks.
- Role detail fields (validated by Zod discriminated union):
  - Student: education level, field/year/degree (required together for college), optional college email.
  - Founder: startup name (required), industry, stage, team size, funding stage, optional URL.
  - Professional: job title (required), industry, experience level, employment type, career goals (≤5).
  - Freelancer: primary skill (required), category, type, min/max rate (min ≤ max, non-negative), portfolio URL, location, status, project prefs.

### 8.3 Home feed — [Implemented] / [Web: partial]
- `GET /feed/home` — cursor pagination only (keyset on `(created_at, id)`), `limit ≤ 50`. **Not filterable server-side** by type; the client narrows loaded cards by `post_type`.
- Feed composition: posts from connections, followed public accounts, and joined communities; chronological (most-recent first); signals include `fromConnection`, `topicMatch`.
- Card contents: author (name, headline, avatar, verified badge), content / title+summary (article, work), media, relative time, counts (like, comment, repost, share, save), viewer's reaction, saved/reposted flags, connection state, and for `post_type='event'` an embedded event projection (no body — the card *is* the content).
- Filters (client): All / Post / Work / Blog / Event (+ Short / Podcast / Product hidden — V2).
- "Read more" past 2–3 lines; infinite scroll; pull-to-refresh; bottom nav hides on scroll-down.
- Empty state: "No posts yet. Follow people or join communities to see posts."

### 8.4 Content authoring — [Implemented]
- **Post** (`POST /posts`): text (≤10,000 chars) and/or images (carousel; no mixed image+video), optional location, tags (≤10), visibility (`everyone` | `connections`), optional post-to-one-community, draft, schedule +24h. Editable within a **4-hour window**.
- **Blog / article** (`POST /blogs`): a post of `post_type='article'` with a 1:1 blog row; body is a **Markdown string** (`contentMd`, stored verbatim, rendered client-side), title, description, one cover image, tags, status (published | draft | scheduled). `PATCH /blogs/:postId` within the 4-hour window.
- **Work / portfolio** (`POST /portfolios`): title, `workType` (case_study | research | code | marketing | other), dates / "currently working", visibility (everyone | connections | only_me), self-project flag, optional linked project, external links (GitHub / Figma / YouTube / docs), an **ordered block set** (headings, paragraphs, lists, dividers, tags, media, code, embeds), contributors, skills, and **intents** (see 8.12). `PATCH /portfolios/:postId` revalidates against the *create* schema — an edit must send the complete object.

### 8.5 Engagement — [Implemented] / [Web: partial]
- Reactions (`ReactionType`): `like`, `celebrate`, `support`, `love`, `insightful`, `funny`. One per user per post; change or remove freely (`POST`/`DELETE /posts/:id/react`).
- Comments: threaded (≤3 levels), ≤1,000 chars, comment likes, soft-delete shows "This comment was deleted." (`/posts/:id/comments`, `/comments/:id/like`, `/comments/:id`).
- Repost + Save: toggle endpoints returning `{ reposted }` / `{ saved }`. Saved posts accessible from profile.
- Share: `POST /posts/:id/share` records a counter + event; the OS share sheet is the client's job.
- Moderation: report post/comment (free-text reason ≤200 chars; a comment can be reported once), mute a post's author (`POST /posts/:id/mute-author`, un-mute by user id), block.
- Rapid likes debounced (latest wins).

### 8.6 Profile — [Implemented]
- `GET /profiles/:username` → `{ user, connectionState, vouchedSkills }`. Also `/profiles/:username/timeline-activities` (activity log, cursor) and `/profiles/:username/posts` (feed shape).
- Own profile: cover, avatar, badges (verified / campus-rep medal / Hatch-Pro crown), name, headline (≤100), location, connection count, edit + settings entry, tabs **Activities / About / Work / Posts**.
- About tab: About Me (≤1,500), Experience (title, company, employment type, dates, location, work mode, description ≤1,000), Education (institution, degree, course, dates, description ≤1,000), Skills (tags), Social links (LinkedIn / X / Instagram / GitHub).
- Edits: `PATCH /profiles/me` + `POST`/`DELETE /profiles/me/{experiences|educations|skills|social-links}`. Changes reflect immediately platform-wide.
- Stranger vs connection views: connection actions always available; contact/email shown only if the profile allows; highlighted/pinned posts (≤3).

### 8.7 Connections — [Implemented]
- `ConnectionState`: `none`, `pending`, `accepted`, `blocked`. Request once → "Request Pending". Accept / decline / disconnect / block. Connection count denormalised on `User`.

### 8.8 Communities — [Implemented]
- `CommunityVisibility`, `CommunityPostingAccess`, `CommunityMemberRole` (member / moderator / admin / owner), `CommunityMemberStatus`, invites (`CommunityInviteStatus`), join requests (`CommunityJoinRequestStatus`), guidelines, tags, per-day analytics.
- Create community; join / leave (duplicate join is a no-op showing "already joined"); post into a community (feed scoped via `communityFeed`); moderator panel (remove posts, manage members); role management; capacity-safe operations use `$queryRaw` where needed.

### 8.9 Events — [Implemented]
- `EventCategory`, `EventType`, `EventPriceType` (free | paid), `EventStatus` (upcoming | live | past | cancelled), `EventAttendeeState` (RSVP states), capacity + `isFull`, speakers, tags, guidelines.
- Capacity-safe RSVP (raw SQL). `.ics` export: `GET /events/:id/calendar.ics`, hand-rolled RFC-5545, `text/calendar`, visibility-gated. Events appear in the home feed as compact cards.

### 8.10 Jobs — seeker — [Implemented]
- `JobPreference` (roles, locations, work mode, salary expectations, …) → `SeekerMatchProfile` + `JobEmbedding` for vector re-ranking (`MATCH_POOL_SIZE` preference-filtered jobs re-ranked per feed page; embedding key lives only in the AI sidecar).
- Discover / save (`JobSave`) / hide (`JobHide`) / apply (`JobApplication`, `ApplicationStatus`) / saved / applied lists. `JobStatus`, `JobUrgency`, `EmploymentType`, `WorkMode`, `SalaryPeriod`, `JobSkillRequired`, `JobLocation`.

### 8.11 Company + recruiter panel — [Implemented]
- `Company` (+ locations, benefits, culture media, social links, `CompanySize`, `CompanyType`, `InvestmentStage`), `CompanyMember` (`CompanyMemberRole`), `CompanyFollow`.
- Create company → post job → applicants list → **ATS stage changes** (`ApplicationStatus`) → schedule interview (`Interview`, `InterviewMode`, `InterviewStatus`) → résumé parse via AI sidecar (`CandidateResume`, `ResumeParseStatus`), auto-scoring worker (`AtsScoringWorker`).

### 8.12 Work section (social & engagement layer) — [Implemented]
- **Vouch replaces Like.** `WorkVouch` — a voucher endorses a specific **skill** on a Work post (free-text note; `portfolios.vouch_count` denormalised, self-healed by a nightly reconcile). `vouchedSkills` surfaced on the profile with vouch/voucher counts.
- **Intents / "Missing Piece"** (`WorkIntent`, `WorkIntentType`: showcasing, collaborators, opportunities, feedback, beta_testers, investors, hiring; `WorkIntentStatus`) — what the creator wants from posting this work.
- **Creator analytics**: `WorkView` (+ `WorkViewSource`), `WorkLinkClick` (+ `WorkLinkType`), `WorkDailyStat` — impressions, link clicks, vouches over time.
- **Community sharing**: `WorkCommunityShare` — cross-post a Work item to a community.

### 8.13 Vinden verification — [Implemented]
- `WorkVerification` (`WorkVerificationStatus`, `WorkVerificationSourceType`) — the AI sidecar (`POST /v1/verify/github`, `/v1/verify/pdf`) scores whether a Work post reflects genuine effort (commit history depth/spread, document provenance). Verified work earns the profile badge. Scoring model: `backend/ai-service/vinden-verification-scoring-system.md`.

### 8.14 Messaging — [Implemented]
- `Conversation` (`ConversationType`: direct | group), `ConversationParticipant` (`ConversationRole`, `ConversationPermission`, `MessageNotifLevel`), `Message` (`MessageContentType`: text, image, post-share, profile-share, …; `MessageDeletedScope`: me | everyone), `MessageHide`.
- Message a user only if connected (or a group you're in). `UserDevice` (`DevicePlatform`) for push.

### 8.15 Realtime — [Implemented]
- Socket.IO gateway, `auth.token` = Clerk JWT, websocket-only transport, per-user room, Redis presence key (60s TTL, 30s client heartbeat), Redis adapter for multi-node fan-out.
- Server→client: `MESSAGE_NEW`, `MESSAGE_UPDATED`, `MESSAGE_DELETED`, `CONVERSATION_NEW`, `CONVERSATION_UPDATED`, `TYPING`, `READ_UPDATED`, `UNREAD_COUNTS`, `NOTIFICATION_BADGE`, `pong`, `ERROR`.
- Client→server: `ping`, `CONVERSATION_OPEN`/`CLOSE`, `NEW_MESSAGE_SUBMIT`, `MESSAGES_DELIVERED`, `TYPING_START`/`STOP`.

### 8.16 Notifications — [Implemented]
- `NotificationCategory` (Activities, Connections, Events, Mentions, …). Feed sorted by recency; unread highlighted; category tabs with per-category unread badges; date filter (Today / Yesterday / Last 7/30 days / This/Last month / custom range).
- Per-notification actions: mark read, turn off this type, mute this user, block, delete, report.
- `UserNotificationSettings` — per-type toggles grouped (General / Social / Community / Events / Products / Jobs / Security), global mute.
- Generated asynchronously off domain events; deep-links to the related entity. Grouping ("John and 3 others liked…") for rapid bursts.

### 8.17 Search — [Implemented]
- `SearchDocument` full-text index (`$queryRaw` FTS). Tabs: All / Posts / People / Communities / Blogs (Podcast → V2). `UserRecentSearch` with "Clear all". Query ≤100 chars.

### 8.18 Settings — [Implemented]
- Sections: Company (disabled MVP), Account (email/mobile w/ verification, language, location), Profile (name, pronouns), Privacy & Visibility (per-field visibility toggles; posts/community/contact/email visibility enums; blocked-accounts list), Notifications, Integrations (LinkedIn / GitHub / Figma connect toggles), Communities & Feed (journey point, interests, feed algorithm toggles), Security & Access (linked Google account, active sessions), Data & Legal (export, delete account), Billing & Payments (**[Proposed]**), Campus Representative (**[Proposed]**, hidden).

### 8.19 Media pipeline — [Implemented]
- `POST /media` → presigned S3 PUT → client uploads bytes directly (never through the API) → reference `mediaId`. `MediaAsset` (`MediaKind`, `MediaStatus`); post-processing worker; CDN URL resolution (CloudFront in prod, MinIO locally). Image ≤5 MB (avatar), ≤50 MB (post media); JPG/PNG/WebP.

## 9. User journeys

1. **New student → first post.** Google sign-in → onboarding (name, avatar, Student + college details, 3 interests, joins "IIT Bombay" + "React India") → lands on Home → taps **+ Add New → Add Work** → fills Get-Started + Project screens + content blocks → Publish → Work appears on profile + optionally shared to a community → a senior dev **vouches** "React" → student gets a notification and a vouched-skill on their profile.
2. **Founder → first hire.** Onboarding as Founder → creates a **Company** → posts a **Job** (role, skills, salary, urgency) → seeker with matching `JobPreference` sees it high in Jobs discover → applies → résumé parsed + auto-scored → founder opens **Applicants**, moves the candidate through ATS stages → **schedules an interview** → both parties notified; `.ics` available.
3. **Professional → passive discovery.** Sets Job Preferences to "Open to freelance" + "Networking only" → does not browse jobs → recruiter finds them via **Search → People** → sends a connection request → on accept, can message → shares a role via a direct message (`post-share` content type).
4. **Community moderator.** Owns "Design India" → reviews **join requests** → a member's post violates guidelines → opens **Moderator panel** → removes the post, warns the member → community daily analytics show the spike.
5. **Event RSVP.** Sees an **event card** in the feed → opens detail → RSVPs (capacity-safe; if full → waitlist state) → adds to calendar via `.ics` → gets 24h + 1h reminder notifications.

## 10. User stories (representative)

- As a **student**, I can publish a project as a Work post with links and contributors so recruiters see proof, not claims.
- As any **user**, I can vouch for a specific skill on someone's Work so endorsements mean something.
- As a **founder**, I can post a job and see applicants ranked by fit without leaving Hatch.
- As a **recruiter**, I can move an applicant through stages and schedule an interview with a generated calendar invite.
- As a **community owner**, I can gate posting, approve joins, and remove content.
- As any **user**, I can control per-field profile visibility and mute/block noisy accounts.
- As any **user**, I can see and revoke my active sessions.
- As a **member**, I can message only my connections (or groups I'm in) and share a post/profile into a chat.
- As any **user**, I can filter notifications by category and date and turn off a notification type.

## 11. Functional requirements

- FR-1 All state-changing endpoints require a valid Clerk bearer token unless `@Public()`.
- FR-2 Non-onboarded users are blocked from gated routes and routed to onboarding.
- FR-3 List endpoints paginate by opaque cursor and return `nextCursor`; no offset pagination.
- FR-4 Mutations accept an `Idempotency-Key` and must be safe to retry.
- FR-5 Domain side-effects (notifications, search indexing, activity log, ATS scoring, analytics rollups) run asynchronously via BullMQ — never in the request path.
- FR-6 Media bytes never transit the API; upload is presigned-PUT direct to object storage.
- FR-7 Post/blog/portfolio edits are rejected after a 4-hour window.
- FR-8 Soft delete (`deleted_at`) everywhere; hard deletes only in the account-purge job.
- FR-9 Reaction, repost, and save are idempotent toggles.
- FR-10 Cross-module code access on the backend goes through the module's `index.ts` barrel.
- FR-11 The web client is token-agnostic: all API calls flow through one injected client (`useApi()`); swapping the auth provider changes no call sites.

## 12. Non-functional requirements

- **Availability:** graceful shutdown drains in-flight BullMQ jobs on SIGTERM; rolling deploys.
- **Observability:** OpenTelemetry traces, Prometheus `/metrics` on a private port, Sentry, pino structured logs with request-id (AsyncLocalStorage), Grafana dashboards for API-RED / queues / realtime / DB drift.
- **Consistency:** Prisma migrations are the single schema source of truth; two DB URLs (pooled runtime, direct migrations).
- **Portability:** local dev via docker-compose mirrors prod topology (Postgres, 2× Redis, S3, mail).
- **Testability:** unit (`*.spec.ts`, 861 tests) + integration (`*.test.ts`, testcontainers) + k6 load suite; frontend Vitest + Testing Library (87 tests).
- **Accessibility (web):** every screen has a level-1 heading; custom tap targets are keyboard-accessible (runtime retrofit); Radix primitives for focus management.

## 13. Authentication & authorization requirements

> Auth is moving **from Clerk to a local, edge-portable JWT layer** — see [ADR 0008](../decisions/0008-replace-clerk-with-local-jwt-auth.md). Below reflects the current (Phase 1) state.

- **Identity / session:** the backend's own **HS256 JWT** (`Authorization: Bearer`
  for REST, `auth.token` for the Socket.IO handshake), signed/verified with Web
  Crypto (`src/lib/auth`) so it runs identically on Node and Cloudflare Workers.
  30-day expiry, stateless (no session store, no refresh token yet). `JWT_SECRET`
  config; a production boot with the dev default fails.
- **Login (Phase 1):** `POST /api/v1/auth/login {email,password}` — a single
  bootstrap admin from `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (PBKDF2-SHA256 via
  Web Crypto; hash generated by `backend/scripts/hash-password.ts`). The admin
  user row uses `clerk_id = 'local_admin'` → no schema/guard/gateway change.
- **Login (Phase 2, [Proposed]):** `POST /api/v1/auth/google` verifies a Google
  ID token against Google's JWKS and mints the **same** JWT — zero downstream change.
- **Verification seam:** `ClerkService.verifySessionToken` tries the local JWT
  first, then falls back to Clerk. Clerk code/config remains but is unused; a
  follow-up removes it (`@clerk/backend`, `ClerkModule`, `webhook.controller`,
  `/auth/sessions`).
- **Global guards (order):** `ClerkAuthGuard` (name unchanged for now) → `OnboardingGuard`.
- **Account status gating:** `suspended` / `pending_deletion` blocked (except the un-delete route).
- **Authorization model:** ownership checks in services (own post/profile/company); community roles (`member` < `moderator` < `admin` < `owner`); company roles (`CompanyMemberRole`); conversation roles/permissions. Role capacity guards use `$queryRaw`.
- **Test/load bypass:** `LOAD_TEST_AUTH_BYPASS` accepts `Bearer loadtest:<clerkId>` — **boot failure if `NODE_ENV=production`**.
- **Web auth:** `frontend/src/state/AuthProvider.jsx` → `POST /auth/login`, token in `localStorage`, sent via the shared API client. Real `LoginScreen` (the mock OTP/password flow was deleted).

## 14. Data requirements

> Full reference: [`../architecture/database.md`](../architecture/database.md). Source of truth: `backend/prisma/schema.prisma`.

- **Store:** PostgreSQL 16 via Prisma. ~75 models / ~55 enums across domains: identity/profile/settings, connections, media, communities, content (posts + blog + portfolio), engagement, search, messaging, events, company, jobs/ATS, job-matching (pgvector), work social layer, Vinden verification, notifications, analytics, dead-letter jobs.
- **Extensions:** `citext` (email/username), `pg_trgm` (fuzzy search), `vector` (pgvector — 1024-dim job/seeker matching, `Unsupported()` columns written via `$executeRaw`).
- **Connectivity:** two URLs — `DATABASE_URL` (pooled, runtime), `DIRECT_DATABASE_URL` (direct, migrations only).
- **IDs:** UUIDv7, generated app-side (`src/lib/db/id.helper.ts`); time-ordered, so `id` sort == insertion order.
- **Naming:** `snake_case` tables (`@@map`), `camelCase` Prisma fields (`@map`). Join tables use composite PKs.
- **Timestamps:** `TIMESTAMPTZ` throughout; `created_at` / `updated_at` / `deleted_at` (+ `@db.Date` for date-only ranges).
- **Soft delete:** `deleted_at` on user-visible entities (`users`, `posts`, `comments`, `communities`, `events`, `companies`, `jobs`, `conversations`, `messages`); every read path filters it.
- **Denormalised counters** on parent rows (connections, post like/comment/repost/share/save, portfolio vouch/view, community members, company followers, event attendees, conversation last-message) — updated in-path by workers, **reconciled nightly**.
- **Projection / read-model tables** (raw ids, no relations): `activity_log`, `community_analytics_daily`, `search_documents`, `work_daily_stats`, `work_views`, `work_link_clicks`, `post_author_mutes`, `user_connections`, `dead_letter_jobs`.
- **Integrity via constraints:** `@@unique` on every toggle/edge (one reaction per user/post, no double RSVP, no duplicate apply, one report per entity); raw-SQL `CHECK`s (`chk_repost_self`, `chk_comment_depth`, `user_id <> connection_id`) + normalised-pair `UNIQUE` on connections.
- **Indexing:** keyset-pagination composite indexes (`(<filter>, created_at DESC)` / `id DESC`) on every list; no `OFFSET` / `COUNT(*)` on the hot path; GIN/`pg_trgm` on search; pgvector ANN index on the embedding columns.
- **Migrations:** Prisma migrate is the single source of truth (`migrate dev` local, `migrate deploy` CI/prod, via the direct URL). Expand/contract only — new columns nullable/defaulted. Constraints Prisma can't model are hand-written SQL inside the migration.
- **Retention / lifecycle:** account purge 30 days after a deletion request (reversible until it fires) — Clerk user deleted first, private/relationship rows hard-deleted, `users` row anonymised, authored content kept actorless. Raw analytics-event retention policy is an open question (§27).
- **Seed:** `backend/prisma/seed.ts` builds a full demo dataset (all four roles, every post type, communities/events/jobs/conversations) so every screen renders non-empty locally.

## 15. Backend requirements

- NestJS 11 modular monolith; `src/{modules,lib,common,workers}`; `/api/v1` prefix; Swagger at `/api/docs`.
- Two Redis instances — **mandatory split**: cache Redis (LRU) for rate-limit / idempotency / presence / pubsub; queue Redis (`noeviction`) for BullMQ.
- `PROCESS_ROLE` = `api` | `worker` | `all` — one image, two ECS services, independent autoscaling.
- Config: Zod-validated env (`config.schema.ts`); production `superRefine` refuses dev defaults / bypass flags / MinIO endpoint / missing CDN.
- Event bus: domain events → BullMQ dispatcher → fan-out consumer queues (activity log, notifications, search index, analytics rollup, ATS scoring, export). Dead-letter queue with a replay script.

## 16. Frontend requirements

- Vite + React 19, `react-router-dom` v7, Radix Themes (Indigo / Slate).
- `src/{components,features,hooks,services,state,utils,data,test}` — `features/*` = per-domain screens; `services/*` = ported API layer; `state/*` = providers (auth, api, query client); `data/*` = transitional mock fixtures.
- TanStack Query for all server state: infinite queries on `nextCursor`, optimistic mutations for reactions/save/repost/connect, one `QueryClientProvider`.
- One injected API client (`useApi()`); typed `ApiError` (status, `detail`, `redirect`); 429 → shared rate-limit toast; suspense + retryable error via `<QueryBoundary>`.
- Dev server proxies `/api` + `/socket.io` to `:3000` (same-origin in dev).
- **[Proposed]:** real auth, realtime client, media upload, per-domain wiring for all ~90 screens (roadmap M1–M9 in `.claude/plans/`).

## 17. Design-system requirements

- `@hatch/ui` — token-first for Expo / React Native. Three layers: `tokens/tokens.json` → generated `src/theme/tokens.ts` → ~25-name semantic theme (`theme.ts` + `darkTheme.ts`) → atoms + components that consume tokens only (no raw hex/px — ESLint-enforced).
- Machine-readable `specs/` (one `.md` per atom/component) + generated `INDEX.md` so an agent reads only what a screen needs.
- Guardrails (`npm run verify`): token build, index gen, typecheck, token lint, spec↔code validate, WCAG-AA contrast (light + dark), golden-screen visual diff.
- **Known gap:** the web SPA uses Radix Themes (web), not `@hatch/ui` (RN). Convergence is **[Proposed]**, out of scope now.

## 18. API requirements

See [`../api/README.md`](../api/README.md). Summary: `/api/v1`, Clerk bearer, Zod request/response schemas, cursor pagination + `nextCursor`, `Idempotency-Key`, per-principal rate limiting (429), UUIDv7 ids, problem-details errors, Swagger at `/api/docs`, per-stage design guides in `../api/stage-*.md`.

## 19. Error & edge-case handling

- Global `HttpExceptionFilter` → problem-details JSON; a `redirect` field steers the client (e.g. onboarding).
- Empty success bodies (204, or void handlers) are common — clients read body as text and only parse if non-empty.
- Feed/profile/list screens: distinct **loading**, **error+retry**, and **empty** states (empty copy specified per surface in the product spec).
- Content: block publish with no text and no media; "save as draft?" on discard; media too large / wrong format → reject with copy; offline → save draft.
- Notifications for deleted post/user/left-community → "content no longer available" placeholder; notifications from blocked users hidden; dedupe by (action, actor, target).
- Connections: request once → pending; can't message non-connections.
- Events: RSVP when full → waitlist; invalid custom date range → error.
- Onboarding: field-level validation with exact copy (see spec §Onboarding "Other Cases").

## 20. Analytics & events

- **Domain events** (BullMQ) are the analytics backbone: `post.created`, `post.reacted`, `comment.created`, `connection.requested/accepted`, `community.joined`, `onboarding.completed`, `experience.added`, `profile.updated`, `event.rsvp`, `work.vouched`, `job.applied`, `session.revoked`, `user.deleted`, `media.uploaded`, …
- Consumers: `ActivityLogWorker` (profile Activities tab), `AnalyticsRollupWorker` (community + work daily stats), search indexer, notification generator.
- Work-specific: `WorkView` / `WorkLinkClick` / `WorkDailyStat` power the creator analytics dashboard.
- **[Proposed]:** a product-analytics pipeline (funnel metrics, retention) beyond the operational dashboards.

## 21. Security requirements

- No secret ever reaches the client; embedding/model API keys live only in the AI sidecar.
- `helmet`, 1 MB JSON body cap, `trust proxy 1` (correct client IP behind the ALB for rate limiting).
- CORS: explicit allowlist in prod (`*` refused at boot); open in dev only.
- Prod boot refuses: auth-bypass flags, dev AI token, `localhost` AI URL, MinIO endpoint, missing CloudFront domain.
- Prod uploads bucket is private (CloudFront OAC only).
- Webhooks (Clerk via Svix) signature-verified; raw body preserved for verification.
- Soft-delete + 30-day purge with Clerk-user deletion first (can't re-auth mid-purge).
- **[Proposed]:** rate-limit tuning per route class review; abuse/spam heuristics; 2FA (via Clerk).

## 22. Performance requirements

- Feed reads: keyset pagination, no `COUNT(*)`, bounded page size (≤50); `MATCH_POOL_SIZE` caps job re-ranking work per page.
- Client: route-level code-splitting (every screen a lazy chunk); TanStack Query dedupe + `staleTime` to avoid refetch storms and 429s; stable `getToken` reference (ref trick) to prevent effect loops.
- Realtime: websocket-only (no long-poll upgrade dance); 30s heartbeat vs 60s presence TTL.
- Media off the API server entirely.
- k6 load suite guards against order-of-magnitude read regressions in CI.

## 23. Scalability considerations

- Modular monolith with **pre-cut extraction seams**: realtime messaging, notification fan-out, and search indexing can each become a service without a rewrite (they already communicate via events + their own queues).
- `api` / `worker` process split scales HTTP load and queue backlog independently.
- Redis adapter makes Socket.IO horizontally scalable.
- Postgres via Neon (managed, autoscaling) + pooled connection URL.
- Denormalised counters + nightly reconcile keep hot reads O(1).

## 24. Success metrics

- **Activation:** % of sign-ups that complete onboarding; % that publish a first post/Work within 7 days.
- **Credibility loop:** vouches given per active user per week; % of Work posts that are Vinden-verified; % of profiles with ≥1 vouched skill.
- **Graph growth:** accepted connection requests per user; communities joined per user; % of feed impressions from communities.
- **Hiring loop:** jobs posted per company; applications per job; % of applications reaching an interview stage; time-to-first-interview.
- **Engagement quality:** comments-per-post and vouches-per-Work (favoured over raw likes); D7 / D30 retention.
- **Reliability:** API p99 latency, error rate, queue lag, realtime delivery latency (dashboards already defined).

## 25. MVP scope

**In:** Clerk/Google auth, full onboarding, home feed + text/media/article/work posts, 6 reactions + threaded comments + repost/save/share/report/mute, profile (4 tabs) + edit + experience/education/skills/social, connections, communities (+ moderation/roles/invites/join-requests), events (+ RSVP + `.ics`), jobs seeker (preferences + embedding match + apply), company + recruiter ATS (stages + interviews), Work section (portfolios + vouches + intents + creator analytics + community share), Vinden verification (GitHub/PDF), messaging (1:1 + group) + realtime, notifications (+ preferences + push devices), search (5 tabs), settings (all sections except Billing/Campus-Rep), media pipeline.

**Backend:** all of the above is **[Implemented]** and tested.
**Web:** feed read + reactions wired; the rest is **[Web: mock]** pending the M1–M9 integration roadmap; real auth/realtime/media wiring is **[Proposed]**.

## 26. Future scope

- Post types: `short_video`, `podcast`, `product` (launch) — schema placeholders today.
- Email OTP + Apple sign-in; 2FA.
- Multi-role onboarding; post to multiple communities.
- Hatch Pro / billing; Campus Representative programme.
- Native mobile apps (Expo app was removed — ADR 0005; recoverable from `84eb835`).
- Public/SEO web profiles; "copy link" surfaces already anticipate this.
- Design-system convergence (web adopts `@hatch/ui` or a shared token layer).
- Product-analytics pipeline; recommendation engine v2; realtime feed updates.
- Repo: npm/pnpm workspaces; reinstate CI at repo root (ADR 0006).

## 27. Open questions

1. Verification badge visual + trust tiers ("to be ideated" in the spec).
2. Feed ranking weights (connection vs topic vs demonstrated-work) — currently chronological + boolean signals.
3. Group-conversation permission matrix defaults.
4. Paid events — payment provider and payout flow (schema has `EventPriceType=paid` but no payment integration).
5. Community "feature access" tiers — what unlocks at what size.
6. Data-export format and scope (GDPR-style) for Data & Legal.
7. Web design-system: adopt `@hatch/ui`, build a web sibling, or keep Radix Themes long-term?

## 28. Dependencies

- **Clerk** (identity) — Google OAuth, session JWTs, webhooks via **Svix**.
- **PostgreSQL** (Neon in prod), **Redis** ×2 (ElastiCache), **S3 + CloudFront** (MinIO + local CDN in dev), **Mailhog** (dev mail).
- **Groq** + an embeddings provider — via the FastAPI **AI sidecar** only.
- **AWS**: ECS Fargate, ECR, Secrets Manager, VPC (Terraform in `infra/terraform/`).
- **FCM** for push (`PUSH_DRIVER=fcm`; `log` no-op in dev).
- Node 22; Python 3.11+ (sidecar).

## 29. Risks & assumptions

| Risk / assumption | Mitigation / note |
|---|---|
| Web client is a prototype; large wiring effort remains | Backend is proven (Expo app + 861 tests); reference API layer at `frontend/reference/expo-api-lib/`; staged roadmap M1–M9 |
| Web auth deferred → app not end-to-end usable yet | Contained to one file (ADR 0004); `VITE_DEV_TOKEN` unblocks testing |
| CI workflows currently inert (nested) | ADR 0006; run checks locally per package until reinstated |
| Vinden scoring accuracy / gaming | Multi-signal scoring; human report/appeal path; badge is advisory not gating |
| Embedding-match cost at scale | `MATCH_POOL_SIZE` cap; model recorded per vector for safe swap |
| Denormalised counters drift | Nightly reconcile jobs |
| Single Postgres | Neon autoscaling + pooled URL; read model uses keyset pagination, no heavy aggregates on the hot path |
| Design-system fork (web vs RN) | Documented (ADR-worthy follow-up); not blocking |
| India-first infra (`ap-south-1`) assumes India-first users | Acceptable for MVP; multi-region is future scope |
