# Vinden — Product Requirements Document

> **6 Nov 2026 scope change:** Events, blogs/articles, podcast and product posts, billing, integrations and campus representatives were removed, and the UI was redesigned (dense and professional). Sections 3 and 6 reflect this; user stories, data models and acceptance criteria below that still mention events or blogs are historical.

**Status:** Draft v2, 24 October 2026. **Owner:** Piyush Soni. **Format:** AI-prototyping-ready PRD (JTBD, stories, components, data, API, acceptance criteria).

> **Reverse-engineered.** Vinden was built before this PRD. Everything below was reconstructed from the code (`services/api/prisma/schema.prisma`, `docs/api/routes.md`, `apps/web/`, `apps/mobile/`, `infra/`), the repo docs, the staging QA report of 18 Oct 2026 and live health checks on 24 Oct 2026. Where the repo gives no answer (business targets, pricing, legal text) the section says **Not defined** or marks a value **Proposed**. Jobs-to-be-done and metrics are inferred and need owner sign-off.
>
> Status tags: **Built** (source exists and is connected) · **Fixed** (fixed 24 Oct, retest pending) · **Partial** · **Deferred** (deliberately not built) · **Unverified** (built, not accepted end-to-end). "Hatch" is the old codename: `hatch-*` AWS resources and `@hatch/api` still use it.

---

## 1. Overview

**Feature / Project Name:** Vinden — a professional network built on proof of work.

**Problem Statement:**
Résumés and profiles are self-claimed, so employers cannot tell real ability from claims, and early-career people have no easy way to show evidence of what they built or to find peers and opportunities. Existing networks reward claims and connections, not demonstrated work.

**Proposed Solution:**
A network where members publish work with portfolio evidence, collect peer vouches and automated verification scores, and use that evidence inside communities, events and a jobs marketplace with a lightweight applicant tracker.

**AI Build Summary:**
> Build a mobile-first professional network with a React 19 + Vite web app and an Expo / React Native app sharing one API client (`@hatch/api`). Backend is a NestJS 11 modular monolith (Prisma 6, PostgreSQL 16 with pgvector, Zod validation, Socket.IO, BullMQ on Redis) split by process role (`api`, `worker`) with a stateless FastAPI AI sidecar for work verification and résumé parsing. Every write commits the domain row and an outbox record in one transaction; side effects run in idempotent workers. Auth is local HS256 JWT bound to a revocable server session. Deploy on AWS ECS Fargate (ap-south-1) behind CloudFront + WAF, with RDS, ElastiCache, S3 and SES, managed by Terraform. Hard constraints: no billing at launch, WCAG 2.2 AA target, object-level authorisation on every read and write, and no secrets outside Secrets Manager.

---

## 2. Goals & Success Metrics

**Primary Goal:** A member can prove a skill with real work and turn that proof into a connection, a community or a job application.

**Success Metrics** *(Proposed. The repo defines none; owner to confirm. Production was live from 18 to 25 Oct 2026 without real users, so there is no baseline yet. Set numeric targets after at least 4 weeks of production data, not before.)*

| Metric | Definition | Measurable from |
|---|---|---|
| Activation | Share of new accounts that finish onboarding and publish a first post or work within 7 days | `User.createdAt`, `User.isOnboardingComplete`, first `Post.createdAt` |
| Evidence rate | Share of active members with at least one verified work item or one received vouch | `WorkVerification.status`, `WorkVouch` |
| Hiring loop, seeker side | Job applications per active job seeker per month | `JobApplication` |
| Hiring loop, recruiter side | Active companies that posted a job and reviewed at least one applicant in the month | `Job.status`, `JobApplication.status` |

*Gap:* there is no "onboarding completed at" timestamp (only a boolean and a step number), so activation is approximated by time to first post or work. Add the timestamp if exact activation timing matters.

**Guardrail metrics** (must not get worse while the metrics above grow)
- Verification health: share of work items that end failed or unverifiable (`WorkVerification`), since scores can be wrong or unfair.
- Trust and safety: reports per 1,000 posts (`Report`).
- Reliability: the engineering targets below.

**Engineering targets** *(Proposed in `HLD.md`, not yet measured)*
- API availability 99.9% monthly; read p95 ≤ 300 ms, write p95 ≤ 500 ms.
- Outbox to consumer p95 ≤ 5 s; RPO ≤ 5 min; RTO ≤ 30 min for single-AZ loss (unproven).

**Anti-goals:**
- Not a payments or subscription product at launch. Older pricing plans are history, not commitments.
- Not a guarantee of authorship or competence. A verification score is a signal.
- Not a general social network. Content serves work, communities, events and jobs.

---

## 3. Scope & Constraints

**In scope**
- Auth (email + OTP, Google), onboarding, profiles, connections and blocking.
- Posts (text, media), portfolio work, reactions, comments, saves, reposts, search.
- Communities (public/private, roles, moderation).
- Work verification and peer vouches; jobs, résumés, company recruiting, applicants, interviews.
- Direct and group messaging, notifications and push; settings, privacy, data export and account deletion.

**Out of scope for the first release**
- Billing and subscriptions, GitHub/Figma/LinkedIn integrations, campus representatives, events, blogs and podcast/product posts: **removed from the product on 6 Nov 2026** (code, tables and screens deleted; see migration `20261106120000_remove_events_blogs_billing`).
- Apple sign-in, password change, Settings > Advanced.
- Editing a published post (screen says "not available yet").
- iOS acceptance (WebSocket origin behaviour verified on Android only).

**Technical constraints**
- **Platforms:** web (desktop and phone width) and Android (`com.vindenapp.app`, new Play listing). iOS unverified.
- **Auth:** local JWT, 7-day sliding session tied to a `user_sessions` row; revocation also drops live sockets. 5 attempts per 15 min per IP and per account on credential routes.
- **Accessibility:** WCAG 2.2 AA targeted; custom controls get keyboard access via a shared `.tap-target` retrofit. No screen-reader test has been run.
- **Offline:** not supported. Mobile has session recovery for transient failures; messaging recovers history after reconnect.
- **Performance:** see targets in section 2. Production-size load test not done.
- **Data and compliance:** soft delete, 30-day grace, then purge; export job; data in AWS Mumbai. Legal retention policy **Not defined**.

---

## 4. Jobs to Be Done (JTBD) *(inferred)*

| Priority | Job Statement |
|----------|---------------|
| 1 | When I apply for opportunities and my résumé is only claims, I want to publish real work with evidence, so I can be trusted without a referral. |
| 2 | When I review someone's work, as a peer or a recruiter, I want evidence and a clear signal, so I can vouch or shortlist with confidence. |
| 3 | When I am new to a field, I want to meet people who do similar work and find communities and events, so I can learn and build a network. |
| 4 | When I look for a job or hire for one, I want matches based on demonstrated skills, so both sides save time. |
| 5 | When I run a community or an event, I want tools to manage it and reach members, so I can grow it. |

*The product's problem has two sides: the person who shows proof (job 1) and the person who judges it (job 2). Vouching is part of job 2.*

---

## 5. User Stories

| ID  | Role | Action | Benefit | JTBD Ref |
|-----|------|--------|---------|----------|
| US1 | New member | I want to sign up, verify my email and finish onboarding | so that I get a working account and a relevant feed | J3 |
| US2 | Member | I want to build my profile (headline, experience, skills, links) | so that people see who I am | J1 |
| US3 | Member | I want to publish a post and see reactions and comments | so that I take part in the network | J3 |
| US4 | Member | I want to publish work and get it verified and vouched | so that I can prove my skills | J1, J2 |
| US5 | Member | I want to connect with people and message them | so that I build relationships | J3 |
| US6 | Member | I want to join communities and RSVP to events | so that I learn and meet peers | J3 |
| US7 | Job seeker | I want to set preferences, save jobs and apply with a résumé | so that I find opportunities | J4 |
| US8 | Recruiter | I want to create a company, post jobs and review applicants | so that I hire verified talent | J2, J4 |
| US9 | Organiser | I want to create and moderate a community or host an event | so that I grow a group | J5 |
| US10 | Member | I want notifications that say who did what and open it | so that I never miss activity | J3 |
| US11 | Member | I want to control privacy, sessions, data export and deletion | so that I stay in control of my data | J1 |

---

## 6. Proposed Experience

**Design Direction:**
Mobile-first, one responsive web app plus a native app, same API. Brand "Sunrise" for native and onboarding, "Horizon" for web (Night Navy `#07142F`, Horizon Blue `#1565D8`, Dawn Orange `#F7841E`, Sun Gold `#FFD23F`). Inter typography, lowercase heavy wordmark. Visual direction since 6 Nov 2026: dense and professional (slate neutrals, one blue accent, hairline borders, small radii; tokens in `apps/web/src/design.css` and `apps/mobile/src/brand/tokens.ts`). From 768 px the web app has a top bar (search, Home, Work, Jobs, Communities, Messages, Notifications, Create, account menu) and a centred column with an optional right rail; below 768 px a four-tab bottom bar (Home, Community, Work, Jobs).

**Key Screens / States** (65 web routes; main groups)
- Auth and onboarding: email-first login, OTP, reset, role, interests, username, communities.
- Home feed, post composer, post detail, comments, notifications, search.
- Work: discover, My Work, Saved, composer (source, details, intent, community, publish), detail with vouches and analytics.
- Communities (6 screens), Jobs (3), Company (10), Messages (2), Profile (editors included), Settings.
- **Empty states:** actionable empty feed, "No conversations yet", "No comments yet. Be the first.", "Nothing here yet" in notifications.
- **Error states:** retryable error panel with rate-limit variant ("Slow down a moment"), "Could not connect" with a retry that keeps the saved session, field-level messages from the server.
- **Loading states:** content-only loader inside a screen; full-shell loader only while a route chunk downloads.

**Interaction Model**
- Primary flow: email, OTP, onboarding, home, then post, work, community or job.
- Optimistic UI with server reconciliation (TanStack Query); realtime events invalidate queries.
- Unavailable features show a plain "not available yet" screen, never a fake success.
- Undo/redo: none.

**Accessibility Notes**
- Keyboard: custom clickable elements get a tab stop, role and Enter/Space activation.
- Screen reader: icon-only controls need `aria-label`; legal links are real links.
- Contrast: checked by `npm run check:contrast -w apps/mobile` (base and branded themes, light and dark). Some tap targets are under 44 px (open decision).

**Figma / Design Link:** not in repo (source export was a local folder; removed inventory is in git history).

---

## 7. Component Inventory

**Web shared components** (`apps/web/src/components`)

| Component | Type | Description | Linked Stories |
|-----------|------|-------------|----------------|
| PhoneShell, DesktopNav, BottomNav, ScreenHeader, SettingsHeader | Layout / Navigation | Responsive shell, sidebar, tab bar, headers | all |
| PostCard, PostOptionsMenu, ReactionPicker, PublicationLink | Display / Action | Feed card, options, reactions, linked publication | US3, US4 |
| VouchSheet, ReasonSheet, BottomSheet | Modal | Vouch with skill and note, report with reason, generic sheet | US4, US11 |
| CommunityCard, EventCard, JobCard, PersonRow | Display | Cards and rows for lists | US5, US6, US7 |
| NotificationCard | Display | Actor avatar and name, text, time, open on click | US10 |
| FeedFilterBar, Chip, StepProgress, ToggleSection | Form / Display | Filters, chips, onboarding progress, toggles | US1, US3 |
| PasswordRules, EmptyState, QueryBoundary, RouteFallback | Form / Display | Password rules, empty and error states, loading boundary | US1 |
| Logo, StatusBar, FIcon | Display | Brand mark, status bar, generated icon set | all |

**Mobile UI kit** (`apps/mobile/src/ui`): restyle theme with light and dark modes, tokens, and the atoms the app uses (Box, Text, Button, IconButton, Badge, Tag, TextField, TextArea, Select, Checkbox, Avatar, Icon, Spinner). The standalone `@hatch/ui` design-system package was removed on 7 Nov 2026.

---

## 8. Data Models

Simplified from `services/api/prisma/schema.prisma` (83 models). Core entities only.

```typescript
interface User {
  id: string;                          // UUID
  authSubject: string;                 // login identity key
  primaryEmail?: string; username?: string;
  firstName?: string; lastName?: string;
  headline?: string; pronouns?: string; location?: string; aboutMe?: string;
  avatarUrl?: string; coverImageUrl?: string;
  isVerified: boolean; isOnboardingComplete: boolean; onboardingStep: number;
  accountStatus: 'pending_verification' | 'pending_onboarding' | 'active'
               | 'suspended' | 'pending_deletion' | 'deleted';
  connectionCount: number;
  deletedAt?: string;                  // soft delete; purge after 30 days
}

interface UserSession { id: string; userId: string; createdAt: string; expiresAt: string; revokedAt?: string }

interface Post {
  id: string; authorId: string;
  postType: 'text'|'media'|'podcast'|'product'|'article'|'work'|'event'|'job';
  contentText?: string; publication?: object;       // podcast/product metadata
  visibility: 'everyone' | 'connections' | 'only_me';
  communityId?: string; status: string; scheduledFor?: string;
  isRepostOf?: string;
  likeCount: number; commentCount: number; repostCount: number; saveCount: number;
  createdAt: string; editedAt?: string; deletedAt?: string;
}

interface Comment { id: string; postId: string; authorId: string; parentCommentId?: string;
                    contentText: string; depth: number; likeCount: number }

interface Portfolio {                   // a "work" item, attached to a Post
  postId: string; title: string; shortDescription?: string; workType: string;
  githubUrl?: string; figmaUrl?: string; youtubeUrl?: string; docsUrl?: string;
  vouchCount: number; viewCount: number;
}
interface WorkVerification {            // async result from the AI sidecar
  postId: string; status: string; sourceType?: string; confidence?: number;
  workScore?: number; detectedSkills: string[]; skillScores?: object;
  strongSignals?: object; weakSignals?: object; concerns?: object;
  failureReason?: string; requestedAt: string; completedAt?: string;
}
interface WorkVouch { id: string; postId: string; voucherId: string; skill: string;
                      weight: number; note?: string; quiet: boolean }

interface UserConnection { userId: string; connectionId: string; state: string; requestedBy: string }

interface Community { id: string; name: string; visibility: 'public'|'private';
                      postingAccess: string; memberCount: number; createdBy?: string }
interface CommunityMember { communityId: string; userId: string; role: string; status: string }

interface Event { id: string; creatorId: string; communityId?: string; title: string;
                  startAt: string; endAt: string; timezone: string; venue?: string;
                  meetingUrl?: string; eventType: 'mega_event'|'cohort'|'ama'|'workshop'|'career'|'other';
                  capacity?: number; attendeeCount: number; status: string }
interface EventAttendee { eventId: string; userId: string; state: string }

interface Company { id: string; /* name, locations, benefits, members */ }
interface Job { id: string; companyId: string; roleTitle: string; employmentType: string;
                workMode: string; salaryMin?: number; salaryMax?: number; salaryCurrency: string;
                status: 'draft'|'active'|'paused'|'closed' }
interface JobApplication { id: string; jobId: string; applicantId: string; resumeMediaId: string;
                           status: string; matchScore?: number; skillMatchScore?: number }
interface JobPreference { userId: string; role: string; workModes: string[]; jobTypes: string[];
                          salaryMin?: number; salaryMax?: number }   // salaryMin must be <= salaryMax

interface Conversation { id: string; type: 'direct'|'group'|'community'; title?: string;
                         lastMessageAt?: string }
interface Message { id: string; conversationId: string; senderId: string; contentType: string;
                    contentBody?: string; replyToMessageId?: string; clientNonce?: string }

interface Notification { id: string; recipientId: string; category: string; notifType: string;
                         actorId?: string; templateDisplayText: string;
                         entityType: string; entityId: string;
                         aggregateCount: number; isRead: boolean; createdAt: string }
// API list adds: actor { id, name, avatarUrl } (name, avatar attached 24 Oct 2026)
```

Reliability tables (not user-facing): `DomainEventOutbox`, `EventConsumerReceipt`, `IdempotencyRecord`, `DeadLetterJob`.

---

## 9. API / Integration Surface

215 operations under `/api/v1`, generated in `docs/api/routes.md`, schemas in `docs/api/openapi.json`. Errors follow a problem-details shape; validation errors carry `errors: [{ path, message }]`.

| Area | Ops | Key endpoints |
|------|-----|---------------|
| communities | 32 | `POST /communities`, `GET /communities/{id}/feed`, members, invites, moderation |
| company | 29 | `POST /companies/{id}/jobs`, `GET .../jobs/{jobId}/applicants`, interviews |
| content | 26 | `POST /posts`, `GET/PATCH/DELETE /posts/{id}`, `/comments`, `/react`, `/save`, `/repost`, `/report` |
| messaging | 18 | conversations, messages, read state, attachments |
| works | 15 | work create and list, vouches, analytics, shares |
| settings | 14 | account, privacy, notifications, data export, account deletion |
| events | 13 | `GET/POST /events`, RSVP, speakers |
| profile / jobs | 12 / 12 | profile sections and links; `GET /jobs`, `POST /jobs/{id}/apply`, `/save`, preferences |
| identity | 11 | `POST /auth/login`, `/auth/verify-otp`, `GET /auth/me`, sessions list and revoke |
| connections / onboarding | 6 / 5 | `GET/POST /connections`, `PATCH/DELETE /connections/{id}` |
| search, notifications, verification, media, feed, integrations, billing, health | 3, 3, 2, 2, 1, 4, 4, 2 | `GET /feed/home`, `POST /media/presign`, `GET /notifications` |

- **Auth:** bearer JWT on almost every route (10 public). Rate limits on 25 operations. 12 operations usable during onboarding.
- **Realtime:** Socket.IO, WebSocket transport only; user and conversation rooms; Redis adapter, no sticky sessions.
- **External integrations:** Amazon SES (email), Groq or Bedrock (LLM), Pinecone (embeddings), Stripe (billing, not launched), push provider, S3 presigned upload and CloudFront reads.

---

## 10. State Management Map

| State | Location | Persistence | Notes |
|-------|----------|-------------|-------|
| Server data (feed, profile, jobs, ...) | TanStack Query cache | Session | Single source in the client; invalidated by mutations and realtime events |
| Signed-in user and route decision | `AuthProvider` context | Session token in storage | `/auth/me` decides onboarding vs home; session loss vs offline are distinguished |
| Current page and params | URL (React Router) | None | Deep links work |
| Drafts, filters, remembered tabs | `usePersistedState` (localStorage) | Persistent | Cleared by "Clear local data"; per-viewer convenience only |
| Live events and unread | `SocketProvider` | Connection | Invalidates queries; history is re-fetched after reconnect |
| Cache, rate limits, presence | Cache Redis (server) | Disposable | LRU |
| Queue jobs | Queue Redis (server) | Durable | `noeviction`; SQL outbox can replay |
| Truth | PostgreSQL | Persistent | Everything else can be rebuilt from it |
| Files | S3 | Persistent | Direct upload via presigned URL |

---

## 11. Tech Stack (as built)

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Web | React 19, Vite, React Router, TanStack Query | Fast SPA, one data layer shared with mobile hooks |
| Web UI | Radix Themes, Lucide icons | Accessible primitives |
| Mobile | Expo 58, React Native 0.88, restyle UI kit in `apps/mobile/src/ui` | One codebase, tested on Expo Go |
| Shared client | `@hatch/api` package | Same hooks and types on both clients |
| Backend | NestJS 11 modular monolith, Zod, Prisma 6 | One image, role chosen by `PROCESS_ROLE` |
| Realtime and jobs | Socket.IO, BullMQ | Redis adapter, 15 queues |
| Database | PostgreSQL 16 + pgvector (RDS), pgbouncer in dev | System of record and vectors |
| Cache / queue | Two Redis replication groups (ElastiCache) | Cache is disposable, queue is durable |
| AI | FastAPI sidecar, Groq or Bedrock, Pinecone | Stateless, no DB access |
| Auth | Local HS256 JWT + `user_sessions`; Google ID-token exchange | Revocable, enforced on sockets |
| Hosting | AWS ap-south-1: ECS Fargate, ALB, CloudFront + WAF, S3, SES, Secrets Manager | Same topology as the dev stack |
| IaC and CI/CD | Terraform with CodeBuild and CodePipeline (built, then archived under a git tag when AWS was torn down on 25 Oct 2026); GitHub Actions for pull-request CI | Reproducible releases; CI without AWS |

---

## 12. Suggested File Structure

```
Vinden-app/
├── services/api/            # NestJS API + workers
│   ├── prisma/         # schema.prisma, migrations
│   ├── src/modules/    # identity, profile, content, communities, events, works,
│   │                   # jobs, company, messaging, notifications, settings, ...
│   ├── src/workers/    # BullMQ consumers (notifications, search, verification, ...)
│   ├── src/infra/      # config, db, redis, queue, events, storage, auth
│   └── src/domain/     # shared business rules (verification, assessment, ...)
├── services/ai/        # FastAPI sidecar
├── services/sandbox-runner/  # sandbox prototype (off by default)
├── apps/web/           # React web app (features/<area>, components, services)
├── apps/mobile/        # Expo app (src/features, src/ui, src/brand)
├── packages/api-client/  # @hatch/api shared client and hooks
├── infra/              # terraform, codebuild, docker, observability
├── scripts/            # stack, aws, ci tooling
└── docs/               # PRD, DECISIONS, DEVELOPMENT, QUALITY, architecture, api, deployment
```

---

## 13. Acceptance Criteria

Legend: `[x]` passed in staging QA on 18 Oct 2026 · `[ ]` not yet verified, or fixed 24 Oct and awaiting retest (noted).

**US1 — Sign up and onboarding**
- [ ] Email, password and OTP create a verified account *(email flows not tested in QA)*
- [ ] Onboarding saves name, role, interests, username, communities and lands on home
- [ ] Resend code works; wrong or expired code shows a clear error
- [ ] Error state: unavailable API shows "Could not connect" and keeps the saved session

**US2 — Profile**
- [x] Headline, location, about and a LinkedIn link persist after reload
- [ ] A malformed link shows an error message *(Fixed, retest)*
- [ ] Settings > Profile name change persists on the server *(Fixed on `development`, never deployed)*
- [ ] Another user sees the profile according to its privacy audience *(needs second account)*

**US3 — Posts**
- [x] A text post publishes once on double-click, persists and shows the correct author
- [x] Reaction persists and a double-click does not double count; deleted post returns "Post not found"
- [x] Markup typed into a post renders as plain text, no script runs
- [ ] Comment box is visible on desktop and a comment posts *(Fixed, retest)*
- [ ] Line breaks look the same in feed and detail *(Fixed, retest)*
- [ ] Save shows feedback and a saved list exists *(Open)*

**US4 — Work and verification**
- [x] A work item can be created and appears in My Work
- [ ] Verification finishes with a score, or shows failed/unverifiable with a reason
- [ ] A vouch records skill and note and updates the count
- [ ] Status never shows "Awaiting verification" and "Not verified" together *(Open)*

**US5 — Connections and messages**
- [ ] Request, accept, decline, withdraw, remove and block behave atomically *(needs second account)*
- [ ] Message sends, appears for the other user in real time and survives reconnect
- [ ] A blocked user cannot message or find the blocker

**US6 — Communities and events**
- [x] A private community is created once and shows Private, 1 member, Joined · Admin
- [x] An event is created once; RSVP shows "1 going" and Withdraw and persists
- [ ] Event avatars appear only for real attendees *(Fixed, retest)*
- [ ] Join, leave and posting inside a community work; moderation is role-restricted
- [ ] An event's meeting link is shown to attendees *(Open)*

**US7 — Jobs**
- [x] Preferences with no salary range save and show the header
- [ ] Min above max shows a visible error and saves nothing *(Fixed, retest)*
- [ ] Apply with a résumé creates an application with a match score *(no jobs existed on staging; nothing is deployed now)*

**US8 — Recruiting**
- [ ] A company is created, a job is posted, applicants and interviews are manageable

**US9 — Organiser tools**
- [ ] Admin can edit a community, approve requests and remove members; non-admins cannot

**US10 — Notifications**
- [x] Mark as read persists and lowers the badge
- [ ] Each row shows actor name and avatar and opens the post or request *(Fixed, retest)*
- [ ] Accept control on a connection-request notification *(Open)*; Mute, Report, Turn off work *(Open)*

**US11 — Privacy and data**
- [x] A privacy toggle (Location) persists after reload
- [ ] Sessions list marks "This device" *(Fixed, retest)*
- [ ] Data export arrives; account deletion schedules a 30-day purge and can be cancelled
- [ ] Terms of Service and Privacy Policy show approved text *(Blocked: text not written)*

---

## 14. Open Questions & Risks

- **Q:** Approved Terms of Service and Privacy Policy text. — *Owner: PM / Legal. Launch blocker.*
- **Q:** Success metrics and targets (section 2 is proposed). — *Owner: PM.*
- **Q:** Private-community preview: hide description and exclude from search (recommended) or leave? — *Owner: PM.*
- **Q:** Apply a profile's privacy audience to feeds, or keep per-post visibility only? — *Owner: PM.*
- **Q:** Retention rules for authored content after account deletion. — *Owner: PM / Legal.*
- **Risk:** Verification can be wrong or unfair; shown as a signal with concerns listed — *Mitigation: keep wording, add appeal or re-run later.*
- **Risk:** Third-party failures (LLM, email, push) — *Mitigation: deadlines, retries, dead-letter queue, visible failed states.*
- **Risk:** Media is not malware-scanned — *Mitigation: type and size checks today; add scanning.*
- **Risk:** RTO/RPO and production load unproven — *Mitigation: failover drill and a production-size load test before scaling.*
- **Risk:** Web and mobile screens are separate implementations and can drift — *Mitigation: shared `@hatch/api` hooks, shared acceptance checklist.*
- **Tradeoff:** Modular monolith over microservices, to keep operations simple. At-least-once effects with idempotent consumers instead of exactly-once.

---

## 15. Rollout & Next Steps

**Release state (25 Oct 2026)**
- **Nothing is deployed.** Staging (15 Oct) and production (v1.0.0, 18 Oct, `d0f9a1f2`) were destroyed on 25 Oct to stop a cost of about $20 a day with no users. The AWS account keeps only its audit and Terraform-state bootstrap (about $1 to $2 a month); promotional credits stay available.
- **`development`** holds every fix: QA findings V-01 to V-11, the connection fixes, the Android package and the profile-save fix. None of the 24 Oct fixes was ever retested on a live environment.
- **QA verdict 18 Oct:** NOT READY on the then-current build.

**MVP scope:** everything in section 3 "in scope", launched without billing.
- Includes: all 11 user stories above.
- Excludes: billing, integrations, post editing, Apple sign-in, iOS acceptance.

**Phase 2+ ideas**
- Billing and plans, GitHub / Figma / LinkedIn verification adapters.
- Edit post, password change, Advanced settings, private-community preview rules.
- Device and location info on sessions, malware scanning, richer admin tools.

**Sign-off needed from**
- [ ] PM (metrics, scope, open decisions)
- [ ] Engineering lead (SLOs, recovery drills)
- [ ] Design (screen-by-screen fidelity, accessibility pass)
- [ ] Legal (Terms, Privacy, retention)

**Next steps**
1. Retest V-01, V-02 and V-04 on the local stack (`npm run stack:up`), since staging no longer exists — *Owner: Piyush*.
2. Write and approve Terms and Privacy text — *Owner: PM / Legal*.
3. Run the QA that needs setup: second account, mobile and narrow width, email inbox, disposable account for deletion, physical Android device — *Owner: Piyush*.
4. Housekeeping: set the Google web client ID if web Google sign-in is wanted — *Owner: Piyush*.

---

*Sources: `services/api/prisma/schema.prisma`, `docs/api/routes.md`, `docs/architecture/HLD.md`, `docs/DECISIONS.md`, `docs/QUALITY.md`, `docs/design/vinden-reference-ui.md`, the 18 Oct QA report, and live health checks on 24 Oct 2026. The old `PROJECT.md` and earlier PRD draft are in git history.*
