# Vinden — Product Requirements Document

**Status:** Draft v3, 10 December 2026. **Owner:** Piyush Soni. **Format:** AI-prototyping-ready PRD (JTBD, stories, components, data, API, acceptance criteria).

> **Reverse-engineered.** Vinden was built before this PRD. Everything below is reconstructed from the code (`services/api/prisma/schema.prisma`, `docs/api/routes.md`, `apps/web/`, `apps/mobile/`), the architecture blueprint ([status](architecture/blueprint-status.md)) and the local-stack QA of 10 Dec 2026. Where the repo gives no answer (business targets, pricing, legal text) the section says **Not defined** or marks a value **Proposed**. Jobs-to-be-done and metrics are inferred and need owner sign-off.
>
> Status tags: **Built** (source exists and is connected) · **Partial** · **Deferred** (deliberately not built) · **Unverified** (built, not accepted end-to-end). "Hatch" is the old codename; `@hatch/api` and some identifiers still use it.
>
> **Scope history.** 6 Nov 2026: events, blogs/articles, podcast and product posts, billing, integrations and campus representatives were removed and the UI was redesigned. Later in November the product narrowed to **Jobs + Work**: text/media posts, the home feed, connections and messaging were removed too (post types are now only `work` and `job`). 8 Dec 2026: work evidence comes from GitHub (a GitHub App, repositories the user chooses) or links; uploaded PDF/PPTX files are no longer a verification source. Earlier PRD versions are in git history.

---

## 1. Overview

**Feature / Project Name:** Vinden — hiring on proof of work.

**Problem Statement:**
Résumés and profiles are self-claimed, so employers cannot tell real ability from claims, and early-career people have no easy way to show evidence of what they built. Existing networks reward claims and connections, not demonstrated work.

**Proposed Solution:**
Candidates submit real projects (a GitHub repository at a locked commit, or links). Vinden verifies the work once, runs a short AI interview about it, and produces a role-specific assessment report. When the candidate applies to a job, the company receives a frozen, read-only evidence package (verified works, reports and the commits they were verified at) next to the résumé, inside a lightweight applicant tracker. Communities and peer vouches add social proof.

**AI Build Summary:**
> Build a mobile-first hiring product with a React 19 + Vite web app and an Expo / React Native app sharing one API client (`@hatch/api`). Backend is a NestJS 11 modular monolith (Prisma 6, PostgreSQL 16 with pgvector, Zod validation, Socket.IO, BullMQ on Redis) split by process role (`api`, `worker`), with a stateless FastAPI AI sidecar for work verification, the AI interview, résumé parsing and embeddings. Every state change commits its domain row and an outbox record in one transaction; side effects run in idempotent workers. Auth is a local HS256 JWT bound to a revocable server session. GitHub access uses a GitHub App with encrypted user tokens. It runs locally on a Docker Compose stack; nothing is deployed. Hard constraints: no billing yet (free project allowance), WCAG 2.2 AA target, object-level authorisation on every read and write, verification results final once finished, and no secrets in code, logs or reports.

---

## 2. Goals & Success Metrics

**Primary Goal:** A candidate can prove a skill with a real project and turn that proof into a job application a company can trust.

**Success Metrics** *(Proposed. The repo defines none; owner to confirm. There are no real users yet, so there is no baseline. Set numeric targets after real usage, not before.)*

| Metric | Definition | Measurable from |
|---|---|---|
| Activation | Share of new accounts that finish onboarding and submit a first work within 7 days | `User.createdAt`, `User.isOnboardingComplete`, first `Post` of type `work` |
| Evidence rate | Share of active candidates with at least one verified work | `WorkVerification.status`, `confidence` |
| Interview completion | Share of verified GitHub works whose AI interview completes | `AiInterviewSession.status` |
| Hiring loop, seeker side | Applications per active job seeker per month | `JobApplication` |
| Hiring loop, recruiter side | Companies that posted a job and moved at least one applicant in the month | `Job.status`, `JobApplication.status` |

**Guardrail metrics** (must not get worse while the metrics above grow)
- Verification health: share of works that end `failed` or `unverifiable`, split into provider outages and real evidence gaps.
- Interview cost: spend per interview against the per-session budget (`AiProviderCall` ledger).
- Trust and safety: reports per 1,000 works (`Report`).

**Engineering targets** *(Proposed in `HLD.md`, not yet measured)*
- API availability 99.9% monthly; read p95 ≤ 300 ms, write p95 ≤ 500 ms.
- Outbox to consumer p95 ≤ 5 s. RPO and RTO not yet agreed.

**Anti-goals:**
- Not a payments product yet: submissions beyond the free allowance are deferred.
- Not a guarantee of authorship or competence. A verification score is a signal; the AI assessment supports, never replaces, a hiring decision.
- Not a general social network: there is no general feed, messaging or connection graph.

---

## 3. Scope & Constraints

**In scope**
- Auth (email + password + OTP, password reset, optional Google), onboarding, profiles, blocking.
- Work: a GitHub project (one-time submission, commit locked at publish) or links; one-time verification; AI project interview; assessment report; vouches; comments, saves; works feed; work analytics.
- Communities (public/private, roles, moderation, invites, join requests); work and job cards shared into communities.
- Jobs: preferences, discovery, saves, résumé upload and parsing, apply with an evidence package preview; companies, job posting, applicant pipeline, interview scheduling.
- Notifications (in-app, realtime), settings, privacy, data export, account deletion with a 30-day grace period (signing in again during the grace period cancels the deletion).

**Out of scope / deferred**
- Payments for submissions beyond `FREE_PROJECT_LIMIT` (default 3; deleted works still count).
- Sandbox (dynamic) verification: a prototype, off by default ([threat model](security/sandbox-threat-model.md)).
- Real speech (STT/TTS) for the interview: text mode only, fake speech providers.
- Native GitHub OAuth on mobile (connect works on web only), GitHub webhooks.
- Removed: events, blogs, podcast/product posts, text/media posts, home feed, connections, messaging, billing, integrations, campus representatives; PDF/PPTX verification sources.
- Apple sign-in, password change, editing a published work, iOS acceptance.

**Technical constraints**
- **Platforms:** web (desktop and phone width) and Android (`com.vindenapp.app`). iOS unverified. Mobile has the AI interview, assessment report and evidence package screens (added 11 Dec 2026); GitHub connect stays web-only.
- **Auth:** local JWT, 7-day sliding session tied to a `user_sessions` row; revocation also drops live sockets. Credential routes allow 5 attempts per 15 min.
- **Verification:** a submitted GitHub project is verified once at its locked commit with the author's token (private repos work). A finished result (`completed` or `unverifiable`) is final; only a failed run may retry. A newer commit needs a new work.
- **AI interview:** one per submitted, verified work; a per-session budget is reserved before each provider call and never exceeded; consent version `interview-2026-12-09`.
- **Accessibility:** WCAG 2.2 AA targeted. No screen-reader test has been run.
- **Offline:** not supported.
- **Data and compliance:** soft delete, 30-day grace, then purge (personal data, résumés, interview answers, evidence copies). Interview answer text is cleared after 180 days and reports deleted after 730 days (defaults, pending legal review). Legal text for Terms and Privacy **Not defined**.

---

## 4. Jobs to Be Done (JTBD) *(inferred)*

| Priority | Job Statement |
|----------|---------------|
| 1 | When I apply for jobs and my résumé is only claims, I want to submit real work and have it checked, so I can be trusted without a referral. |
| 2 | When I review a candidate, I want verified evidence and a clear, explained signal, so I can shortlist with confidence. |
| 3 | When I look for a job or hire for one, I want matches based on demonstrated skills, so both sides save time. |
| 4 | When I am new to a field, I want communities of people who do similar work, so I can learn and get vouched for. |
| 5 | When I run a community, I want tools to manage it and its members. |

*The product has two sides: the person who shows proof (job 1) and the person who judges it (job 2).*

---

## 5. User Stories

| ID  | Role | Action | Benefit | JTBD Ref |
|-----|------|--------|---------|----------|
| US1 | New member | I want to sign up, verify my email and finish onboarding | so that I get a working account | J1 |
| US2 | Member | I want to build my profile (headline, experience, education, skills, links) | so that companies see who I am | J1 |
| US3 | Candidate | I want to connect GitHub and submit a project at a locked commit | so that my real work is the evidence | J1 |
| US4 | Candidate | I want my work verified, and to see why it passed or what to improve | so that I can prove my skills and trust the result | J1 |
| US5 | Candidate | I want to take a short AI interview about my project and get an assessment report | so that my understanding is shown, not only my code | J1, J2 |
| US6 | Job seeker | I want to set preferences, save jobs, upload a résumé and apply, seeing exactly what I share | so that I apply with evidence and stay in control | J3 |
| US7 | Recruiter | I want to create a company, post jobs, review applicants with their evidence and schedule interviews | so that I hire on verified work | J2, J3 |
| US8 | Member | I want to join communities, share work into them and vouch for others' skills | so that I learn and build credibility | J4 |
| US9 | Organiser | I want to create and moderate a community | so that I grow a group | J5 |
| US10 | Member | I want notifications that say who did what and open the right screen | so that I never miss activity | J1, J3 |
| US11 | Member | I want to control privacy, sessions, data export and deletion | so that I stay in control of my data | J1 |

---

## 6. Proposed Experience

**Design Direction:**
Mobile-first, one responsive web app plus a native app, same API. Dense, professional visual direction (slate neutrals, one blue accent, hairline borders, small radii; tokens in `apps/web/src/design.css` and `apps/mobile/src/brand/tokens.ts`), Inter typography, lowercase wordmark. From 768 px the web app has a top bar (search, Work, Jobs, Communities, Notifications, Create, account menu); below 768 px a three-tab bottom bar (Work, Community, Jobs). Mobile uses the same three tabs.

**Key Screens / States** (50 web routes; main groups)
- Auth and onboarding: email-first login, OTP, reset, role, interests, username, communities.
- Work: discover feed, work detail (status badge, verification panel, AI interview entry, assessment report, vouches), composer with GitHub project picker and confirmation, AI project interview, analytics.
- Jobs: discovery, detail with an apply preview, preferences, applied list with "Evidence you shared".
- Company (8 screens): profile, dashboard, new job, job view, applicants, applicant detail with the evidence package, interviews, scheduling.
- Communities (5 screens), Profile (editors included), Settings (account, privacy, notifications, security, GitHub, data and legal), notifications, search.
- **Empty states:** "No vouches yet", "Nothing here yet" in notifications, "No verified works yet" in the apply preview, "No evidence package" for old applications.
- **Error states:** retryable error panels, inline error text on failed actions (verification request, status change, report load), rate-limit variant ("Slow down a moment").
- **Loading states:** content-only loaders; polling while verification, the next interview question or the report is being prepared.

**Interaction Model**
- Candidate flow: sign up, connect GitHub, submit a project (confirm the free submission), wait for verification, take the AI interview, read the report, apply to jobs (preview, then share).
- Recruiter flow: create a company, post a job, review applicants and their frozen evidence, move them through the pipeline (Reject and Make offer ask first), schedule interviews.
- TanStack Query with server reconciliation; realtime events invalidate queries.
- Unavailable features show a plain "not available yet" screen, never a fake success.

**Accessibility Notes**
- Keyboard: custom clickable elements are real buttons or links; the interview moves focus to each new question and supports Ctrl+Enter.
- Screen reader: icon-only controls carry `aria-label`; status text uses `role="status"` / `role="alert"`.
- Contrast: checked by `npm run check:contrast -w apps/mobile`. Small controls get an invisible hit area of at least 44 px (mobile `hitSlop`; on web, touch screens only), with no visual change.

**Figma / Design Link:** not in repo.

---

## 7. Component Inventory

**Web shared components** (`apps/web/src/components`)

| Component | Type | Description | Linked Stories |
|-----------|------|-------------|----------------|
| PhoneShell, DesktopNav, BottomNav, AppTopBar, SettingsHeader | Layout / Navigation | Responsive shell, top bar, tab bar, headers | all |
| WorkCard, JobCard, CommunityCard, PersonRow | Display | Cards and rows for lists | US3, US6, US8 |
| AssessmentReport | Display | Candidate view or detailed company view of the report | US5, US7 |
| EvidencePackage | Display | Frozen evidence: verified works, concerns, scores with a legend, commits | US6, US7 |
| VouchSheet, ReasonSheet, BottomSheet | Modal | Vouch with skill and note, report with reason, generic sheet | US8, US11 |
| NotificationCard | Display | Actor, text, time, opens the destination | US10 |
| Chip, StepProgress, PasswordRules, QueryBoundary, RouteFallback | Form / Display | Chips, onboarding progress, password rules, error and loading boundaries | US1 |

**Mobile UI kit** (`apps/mobile/src/ui`): restyle theme with light and dark modes, tokens, and the atoms the app uses (Box, Text, Button, IconButton, Badge, Tag, TextField, TextArea, Select, Checkbox, Avatar, Icon, Spinner).

---

## 8. Data Models

Simplified from `services/api/prisma/schema.prisma` (75 models). Core entities only.

```typescript
interface User {
  id: string; authSubject: string;          // login identity key
  primaryEmail?: string; username?: string; firstName?: string; lastName?: string;
  headline?: string; location?: string; aboutMe?: string; avatarUrl?: string;
  isOnboardingComplete: boolean; onboardingStep: number;
  accountStatus: 'pending_verification' | 'pending_onboarding' | 'active'
               | 'suspended' | 'pending_deletion' | 'deleted';
  deletedAt?: string;                        // soft delete; purge after 30 days
}
interface UserSession { id: string; userId: string; createdAt: string; expiresAt: string; revokedAt?: string }

interface Post {                              // a work or a shared job card
  id: string; authorId: string; postType: 'work' | 'job';
  visibility: 'everyone' | 'only_me';
  status: 'published' | 'draft' | 'scheduled' | 'pending_verification';
  communityId?: string; createdAt: string; deletedAt?: string;
}
interface Portfolio {                         // the work itself
  postId: string; title: string; shortDescription?: string; workType: string;
  githubUrl?: string; figmaUrl?: string; youtubeUrl?: string; docsUrl?: string;
  vouchCount: number; viewCount: number;
}
interface GithubConnection { userId: string; login: string; /* token encrypted, never returned */ status: string }
interface WorkSubmission {                    // one-time GitHub submission
  postId: string; userId: string; repoFullName: string; branch: string;
  commitSha: string; lockedAt: string;        // never changes
}
interface WorkVerification {
  postId: string; status: 'pending' | 'processing' | 'completed' | 'unverifiable' | 'failed';
  sourceType?: string; confidence?: number; workScore?: number;   // 0..100; verified at >= 60
  strongSignals?: object; weakSignals?: object; concerns?: object;
  failureReason?: string; completedAt?: string;
}
interface WorkVouch { id: string; postId: string; voucherId: string; skill: string; note?: string }

interface AiInterviewSession {
  id: string; postId: string; userId: string; roleFamily: string;
  status: 'in_progress' | 'completed' | 'budget_exhausted' | 'abandoned';
  budgetPaise: number; spentPaise: number; reservedPaise: number;
  consentPolicyVersion?: string; consentedAt?: string;
}
interface AssessmentReport { id: string; postId: string; userId: string; commitSha: string; report: object }

interface Community { id: string; name: string; visibility: 'public'|'private'; memberCount: number }
interface CommunityMember { communityId: string; userId: string; role: string; status: string }

interface Company { id: string; /* name, locations, benefits, members */ }
interface Job { id: string; companyId: string; roleTitle: string; employmentType: string;
                workMode: string; salaryMin?: number; salaryMax?: number;
                status: 'draft'|'active'|'paused'|'closed' }
interface JobApplication { id: string; jobId: string; applicantId: string; resumeMediaId: string;
                           coverLetter?: string; status: string; matchScore?: number }
interface ApplicationEvidence {               // frozen at apply; a DB trigger blocks UPDATE
  applicationId: string; payload: object; payloadSha256: string; createdAt: string;
}
interface JobPreference { userId: string; role: string; workModes: string[]; jobTypes: string[];
                          salaryMin?: number; salaryMax?: number }   // salaryMin <= salaryMax

interface Notification { id: string; recipientId: string; category: string; notifType: string;
                         actorId?: string; templateDisplayText: string;
                         entityType: string; entityId: string; isRead: boolean; createdAt: string }
```

Reliability tables (not user-facing): `DomainEventOutbox`, `EventConsumerReceipt`, `IdempotencyRecord`, `DeadLetterJob`, `AiProviderCall` (interview cost ledger), `EvidenceAccessLog`.

---

## 9. API / Integration Surface

174 operations under `/api/v1`, generated in `docs/api/routes.md`, schemas in `docs/api/openapi.json`. Errors follow a problem-details shape; validation errors carry `errors: [{ path, message }]`.

| Area | Ops | Key endpoints |
|------|-----|---------------|
| communities | 32 | `POST /communities`, `GET /communities/{id}/feed`, members, invites, join requests, moderation |
| company | 29 | `POST /companies/{id}/jobs`, `GET .../jobs/{jobId}/applicants`, `GET /applications/{id}`, interviews |
| content | 18 | `POST /portfolios`, `GET/DELETE /posts/{id}`, comments, saves, reports |
| settings | 17 | account, privacy, notifications, `POST/GET /settings/account/export`, account deletion |
| works | 15 | `GET /works/feed`, vouches, analytics, shares |
| jobs | 14 | `GET /jobs`, `GET /jobs/apply-preview`, `POST /jobs/{id}/apply`, preferences, résumé, applied evidence |
| profile / identity | 12 / 11 | profile sections; login, register, OTP, reset, Google, `GET /auth/me`, sessions |
| onboarding / github | 5 / 5 | onboarding steps; GitHub status, connect, callback, repositories, disconnect |
| assessment, search, notifications, verification, media, health | 4, 3, 3, 2, 2, 2 | `POST /works/{id}/interview`, `GET /works/{id}/assessment`, `POST /works/{id}/verification`, `POST /media/presign` |

- **Auth:** bearer JWT on almost every route (9 public). Explicit rate limits on 24 operations. 12 operations usable during onboarding.
- **Realtime:** Socket.IO, WebSocket transport only; per-user rooms; Redis adapter, no sticky sessions.
- **External integrations:** GitHub App (user tokens, repository read), Groq or Bedrock (LLM), Pinecone (embeddings), SMTP (Mailhog locally), S3-compatible storage (MinIO locally) with presigned upload and download.

---

## 10. State Management Map

| State | Location | Persistence | Notes |
|-------|----------|-------------|-------|
| Server data (works, jobs, profile, ...) | TanStack Query cache | Session | Invalidated by mutations and realtime events; polling while verification, interview or report is pending |
| Signed-in user and route decision | `AuthProvider` context | Session token in storage | `/auth/me` decides onboarding vs app |
| Current page and params | URL (React Router / Expo Router) | None | Deep links work |
| Drafts, filters, remembered tabs | `usePersistedState` (localStorage) | Persistent | Cleared by "Clear local data" |
| Live events and unread | `SocketProvider` | Connection | Invalidates queries |
| Cache, rate limits, presence, export keys | Cache Redis (server) | Disposable | LRU |
| Queue jobs | Queue Redis (server) | Durable | `noeviction`; SQL outbox can replay |
| Truth | PostgreSQL | Persistent | Everything else can be rebuilt from it |
| Files | S3-compatible storage | Persistent | Direct upload via presigned URL |

---

## 11. Tech Stack (as built)

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Web | React 19, Vite, React Router, TanStack Query, Radix Themes | Fast SPA, accessible primitives, one data layer shared with mobile hooks |
| Mobile | Expo SDK 58, React Native 0.88, restyle UI kit | One codebase, tested on Expo Go |
| Shared client | `@hatch/api` (`packages/api-client`) | Same hooks and types on both clients |
| Backend | NestJS 11 modular monolith, Zod, Prisma 6 | One image, role chosen by `PROCESS_ROLE` |
| Realtime and jobs | Socket.IO, BullMQ (14 queues) | Redis adapter, outbox-driven side effects |
| Database | PostgreSQL 16 + pgvector, PgBouncer | System of record and vectors |
| Cache / queue | Two Redis instances | Cache is disposable, queue is durable |
| AI | FastAPI sidecar: Groq (GPT-OSS models locally) or Bedrock; Pinecone | Stateless, no DB access |
| Auth | Local HS256 JWT + `user_sessions`; Google ID-token exchange; GitHub App user tokens (AES-256-GCM) | Revocable, enforced on sockets |
| Runtime | Docker Compose stack (`scripts/stack/stack.mjs`): edge, 2× api, 2× worker, PgBouncer, Postgres, 2× Redis, MinIO, AI sidecar, web, Mailhog | Local-first; nothing is deployed |
| CI | `scripts/ci/local.sh` (no hosted workflow) | Same checks by hand or as a pre-push hook |

---

## 12. File Structure

See [CODE-MAP](architecture/CODE-MAP.md) for where each feature lives.

```
Vinden-app/
├── apps/web/                 # React web app (features/<area>, components, services)
├── apps/mobile/              # Expo app (app/ routes, src/features, src/ui, src/brand)
├── packages/api-client/      # @hatch/api shared client and hooks
├── services/api/             # NestJS API + workers, Prisma
│   └── src/{modules,workers,domain,infra,common}
├── services/ai/              # FastAPI sidecar (verification, interview, resume, embed)
├── services/sandbox-runner/  # sandbox prototype (off by default)
├── infra/                    # docker, edge
├── scripts/                  # stack, ci, qa, reliability, docs
└── docs/                     # PRD, DECISIONS, DEVELOPMENT, QUALITY, architecture, api, security
```

---

## 13. Acceptance Criteria

Legend: `[x]` passed on the local stack (10 Dec 2026: browser QA at 1071×666 and 390×844, `stack smoke` 13/13, `scripts/stack/e2e.mjs` 88/88) · `[ ]` not yet verified (reason noted).

**US1 — Sign up and onboarding**
- [x] Email, password and OTP create a verified account *(API and Mailhog, purge check of 10 Dec)*
- [ ] Onboarding saves name, role, interests, username, communities and lands in the app *(not re-run in a browser)*
- [ ] Resend code works; wrong or expired code shows a clear error
- [x] Forgot-password answers the same for unknown emails

**US2 — Profile**
- [x] Experience is saved and shown to recruiters as self-reported
- [ ] A malformed link shows an error message *(not re-run)*
- [ ] Another user sees the profile according to its privacy audience *(blocking covered by e2e; audiences not re-run)*

**US3 — GitHub submission**
- [x] GitHub status shows the free allowance and never a token; connect without an App answers 503
- [x] A draft cannot carry a GitHub project; a client-sent `githubUrl` is ignored
- [ ] Publishing asks for confirmation with the repo, commit lock and submissions left *(built; not exercised: no GitHub App configured locally)*
- [ ] A real repository is locked at its default-branch head and verified *(needs a GitHub App)*

**US4 — Verification**
- [x] Submitted work stays `pending_verification` and hidden from others until it passes
- [x] No verifiable source ends `unverifiable`; the owner is notified and the work stays unpublished
- [x] The owner sees the status badge, the verification panel, scores on 0-100 scales and the check date
- [ ] A finished result hides "Request verification" and says it is final *(built; needs a finished GitHub run)*

**US5 — AI interview and report**
- [x] The work page shows the AI project interview card and the candidate's report with limitations
- [ ] Role must be chosen and the disclosure accepted before starting; questions poll and resume *(built; not run end-to-end in a browser)*
- [ ] Idle sessions end as `abandoned` after 7 days *(scheduler sweep; not observed live)*

**US6 — Jobs**
- [x] Min salary above max shows a visible error and saves nothing (V-02)
- [x] Apply opens a preview listing the résumé, profile and each verified work; Cancel does not apply
- [x] Apply with a résumé creates an application; it appears in the applied list *(e2e)*
- [x] "Evidence you shared" opens the frozen package

**US7 — Recruiting**
- [x] Company, job, applicant pipeline (review, shortlist, interview) and interview scheduling work *(e2e)*
- [x] Applicant detail shows the evidence legend, concerns and the live profile marked as self-reported
- [x] Reject asks for confirmation
- [x] A missing or foreign application answers 404

**US8 / US9 — Communities and vouches**
- [x] Create, join, invite, member count; an unverified work cannot be shared into a community *(e2e)*
- [x] A job shared into a community appears as a job card *(e2e)*
- [ ] A vouch records skill and note and updates the count *(not re-run)*
- [ ] Admin moderation is role-restricted *(not re-run)*

**US10 — Notifications**
- [x] Each row shows the actor and opens the destination (V-04)
- [x] Mark as read lowers the unread count *(e2e)*
- [x] Comment box is visible on desktop and narrow widths and a comment posts (V-01)
- [x] Live updates in the browser: a new notification appears without a reload *(Q-01 fixed, see QUALITY)*

**US11 — Privacy and data**
- [x] Data export: request, ready, 5-minute download link on Data & Legal
- [x] Account purge after the grace period removes résumés (rows and files) and profile details
- [x] Deletion cancel within the grace period: signing in again reactivates the account *(11 Dec 2026)*
- [ ] Terms of Service and Privacy Policy show approved text *(Blocked: text not written)*

---

## 14. Open Questions & Risks

- **Q:** Approved Terms of Service and Privacy Policy text. — *Owner: PM / Legal. Launch blocker.*
- **Q:** Retention windows (180 / 730 days) and whether a company's evidence copy survives account deletion (today: deleted). — *Owner: PM / Legal.*
- **Q:** The remaining verification and interview owner decisions in `.local/improve/PLAN.md`. Ownership checks, retryable outages, prompt injection and the cost cap were decided and built on 11 Dec 2026 ([D13](DECISIONS.md#d13--verification-hardening-round-2)). — *Owner: Piyush.*
- **Q:** Real STT/TTS/LLM providers and prices for the interview. — *Owner: Piyush.*
- **Q:** Payments beyond the free allowance. — *Owner: PM.*
- **Q:** Success metrics and targets (section 2 is proposed). — *Owner: PM.*
- **Risk:** Verification can be wrong or unfair — *Mitigation: concerns and limitations shown to both sides, "AI supports, never replaces" wording; appeal not built.*
- **Risk:** Third-party failures (LLM, GitHub, email) — *Mitigation: deadlines, classified provider errors, retries for transient ones, dead-letter queue, a requeue command, visible "temporarily unavailable" state.*
- **Risk:** Media is not malware-scanned — *Mitigation: type and size checks today.*
- **Risk:** Web and mobile are separate implementations and drift (mobile lacks the interview, report and evidence screens).
- **Tradeoff:** Modular monolith over microservices; at-least-once effects with idempotent consumers.

---

## 15. Rollout & Next Steps

**Release state (10 Dec 2026)**
- **Nothing is deployed** and no deployment is planned; the target is the app running locally on the Docker stack. Earlier AWS environments were destroyed on 25 Oct 2026.
- Current work is on the `improve/quality` branch (not pushed).

**Next steps** *(each needs the owner's approval)*
1. Create the GitHub App and run a real verification end-to-end.
2. Decide the owner decisions in `.local/improve/PLAN.md`.
3. Mobile parity for the interview, report and evidence screens.
4. Terms and Privacy text.

**Sign-off needed from**
- [ ] PM (metrics, scope, open decisions)
- [ ] Engineering lead (SLOs, recovery drills)
- [ ] Design (fidelity, accessibility pass)
- [ ] Legal (Terms, Privacy, retention)

---

*Sources: `services/api/prisma/schema.prisma`, `docs/api/routes.md`, `docs/architecture/HLD.md`, `docs/architecture/blueprint-status.md`, `docs/DECISIONS.md`, `docs/QUALITY.md`, and the local-stack QA of 10 Dec 2026. Earlier PRD drafts are in git history.*
