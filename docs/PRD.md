# Vinden — Product Requirements Document (reverse-engineered)

**Status:** Draft v1, 24 October 2026. **Owner:** Piyush Soni.

## 0. How to read this document

This PRD was written **after** the product was built. It was reconstructed from the repository (source, tests, Terraform), the existing docs (the old `PROJECT.md`, now replaced by this file and kept in git history, plus `DECISIONS.md`, `HLD.md`, `QUALITY.md`, `design/vinden-reference-ui.md`), the staging QA report of 18 October 2026, and live health checks on 24 October 2026.

- **It describes what the product does and what is still missing. It is not an approved business spec.** Where the repo contains no answer (pricing, growth targets, legal text), this document says *Not defined* instead of guessing.
- Each requirement has a status: **Built** (source exists and is connected), **Partial** (works with known gaps), **Deferred** (deliberately not built), **Unverified** (built but not accepted end-to-end).
- "Hatch" is the original codename. Code identifiers, AWS resources (`hatch-*`) and package names (`@hatch/ui`, `@hatch/api`) still use it. The product name users see is **Vinden**.

## 1. Product summary

**Vinden is a professional network where people prove what they can do through real work, not only through a résumé.** A member builds a profile, publishes work with portfolio evidence, collects peer vouches and automated verification signals, joins communities and events, and connects to jobs and recruiters.

Tagline in the app: *"a living professional network. Find your community, share your work, and grow together."*

Clients: a responsive **web app** (React 19) and an **Android/mobile app** (Expo / React Native, package `com.vindenapp.app`, new Play listing). Both use one NestJS API.

## 2. Problem and goals

**Problem (inferred from the product design).** Résumés and profiles are self-claimed. Employers cannot tell real ability from claims, and early-career people have no easy way to show evidence or find peers.

**Goals the product is built around**
1. Let members show capability with **evidence** (projects, vouches, verification scores).
2. Give that evidence a **social context** (connections, communities, events).
3. Connect it to **opportunities** (jobs, company recruiting with a lightweight applicant tracker).

**Success metrics:** *Not defined.* The repo contains no activation, retention, revenue or scale targets. Section 8 lists the engineering targets that do exist.

## 3. Users

| User | What they want |
|---|---|
| Student / early-career professional | Build a profile, publish work, find peers, attend events, apply for jobs |
| Working professional / freelancer | Share projects, get feedback and vouches, find opportunities |
| Founder / community organiser | Run a community or event and grow a network |
| Company recruiter / admin | Manage a company, publish jobs, review applicants, schedule interviews |

## 4. Functional requirements

### 4.1 Account and access
| ID | Requirement | Status |
|---|---|---|
| FR-1 | Sign up with email and password, verify by email code (OTP), resend code | Built (email flows not tested in QA) |
| FR-2 | Log in, reset password, 7-day sliding session, revoke a session, sign out | Built |
| FR-3 | Google sign-in via ID-token exchange | Partial: needs provider configuration |
| FR-4 | Onboarding: name and profile, role, interests, username, communities | Built |
| FR-5 | Sessions list shows which one is **this device** | Built (24 Oct). Device name and location are **not stored** |
| FR-6 | Change password from settings | Deferred |

### 4.2 Profile and connections
| ID | Requirement | Status |
|---|---|---|
| FR-7 | Profile with headline, pronouns, location, about, experience, education, skills, social links, avatar and cover | Built |
| FR-8 | Social links validated before saving | Built (24 Oct) |
| FR-9 | Settings > Profile name changes are saved to the server | Built (24 Oct, `development` only) |
| FR-10 | Connect, accept, decline, withdraw, remove, block. Accept/decline/withdraw/remove are atomic and request lists are paginated | Built; two-account behaviour **Unverified** |

### 4.3 Content and discovery
| ID | Requirement | Status |
|---|---|---|
| FR-11 | Create text, blog, podcast and product posts; feed and detail views; line breaks kept | Built |
| FR-12 | Reactions, comments and replies, save, repost, share | Built. Comment box was hidden on desktop (fixed 24 Oct). Save and Share lack visible feedback and a saved-posts list |
| FR-13 | Per-post visibility (everyone / connections) enforced on reads and engagement | Built |
| FR-14 | Search across posts, people, communities and events | Built |
| FR-15 | Edit a published post | Deferred (screen says "not available yet") |

### 4.4 Communities and events
| ID | Requirement | Status |
|---|---|---|
| FR-16 | Create (public or private), discover, join, request to join; admin and moderation roles; community feed, members, events | Built; join, leave and moderation **Unverified** |
| FR-17 | Host, discover and RSVP to events with capacity and waitlist; lifecycle (live, past) and reminders | Built; calendar and timezone **Unverified**. Online meeting link is not shown on the event page |
| FR-18 | Private-community preview hides description and is excluded from search for non-members | Open decision |

### 4.5 Work and verification (the "Vinden" core)
| ID | Requirement | Status |
|---|---|---|
| FR-19 | Create work with a supported source, publish, view in My Work, Saved, and analytics | Built |
| FR-20 | Asynchronous verification: classify, analyse, score skills, with failed/unverifiable states | Built; provider failure and scoring fairness **Unverified** |
| FR-21 | Peer vouches on work | Built |
| FR-22 | Work status is shown clearly (not both "Awaiting verification" and "Not verified") | Open (QA 18 Oct) |

### 4.6 Jobs and companies
| ID | Requirement | Status |
|---|---|---|
| FR-23 | Job preferences with salary-range validation and a visible error | Built (24 Oct) |
| FR-24 | Discover, save and apply to jobs with a résumé (parsed and ATS-scored in the background) | Built; apply flow **Unverified** (no jobs on staging) |
| FR-25 | Company creation, recruiter dashboard, job management, applicants, interviews | Built |

### 4.7 Messaging and notifications
| ID | Requirement | Status |
|---|---|---|
| FR-26 | Direct and group conversations with history, read/unread, realtime over WebSocket | Built; **Unverified** (no second account) |
| FR-27 | Notifications show **who acted**, open the target on click, filter by type, mark as read | Built (24 Oct). Accept button on connection notifications, Mute, Report and "turn off" menu items still do nothing |
| FR-28 | Push notifications to mobile | Built; not tested on a device |

### 4.8 Settings, privacy and data
| ID | Requirement | Status |
|---|---|---|
| FR-29 | Privacy audiences for profile, timeline and search; notification preferences | Built |
| FR-30 | Data export request and account deletion with a 30-day grace period, then purge | Built; end-to-end **Unverified** |
| FR-31 | Terms of Service and Privacy Policy published in app | **Blocked:** pages say the approved text "has not been published yet" |
| FR-32 | Billing and subscriptions; GitHub, Figma and LinkedIn integrations | Deferred (server adapters exist; launch is without billing) |
| FR-33 | Settings > Advanced; Your company page | Deferred (show "not available yet") |

## 5. Core user journeys
1. **First visit:** email, signup, OTP, session, onboarding, home.
2. **Returning user:** login, session check, feed; profile, work, communities, events, jobs.
3. **Publish:** compose, validate, save, feed and profile refresh, then reactions, comments, saves, vouches.
4. **Work evidence:** create work, background verification, status and score (a signal, not proof of authorship).
5. **Community and event:** discover, join or request, community feed; event, detail, RSVP.
6. **Job applicant:** preferences, discover, apply with résumé, status. **Recruiter:** company, jobs, applicants, interviews.
7. **Conversation:** inbox, thread, send, read, reconnect and recover history.
8. **Account care:** edit profile, privacy, sessions, export, deletion, sign out.

## 6. Out of scope for the first release
- Billing, subscriptions and pricing (older plans are history, not commitments).
- Apple sign-in and campus-representative services.
- Editing a published post, password change, Advanced settings.
- Attachments across every reconnect and multi-device path (not blanket accepted).
- Native iOS acceptance (WebSocket origin behaviour is verified on Android only).

## 7. Release status (24 Oct 2026)

| Item | State |
|---|---|
| Production (app.vindenapp.com) | Live on **v1.0.0** (`d0f9a1f2`). Still has the comment-box and job-preferences bugs |
| Staging (app-staging.vindenapp.com) | `9ee1a41`: QA fixes V-01 to V-11, connection fixes, Android package. **Retest pending** |
| `development` | `f0b5c58`: staging build plus the profile-save fix |
| QA verdict 18 Oct | **NOT READY** on the then-current build. Two high-severity bugs (comments, job preferences) and five medium were fixed afterwards, not yet re-verified |
| Automated tests | Frontend 166 pass, backend unit 1,222 pass, mobile typecheck pass, CI green on every merged PR |

**Launch blockers**
1. Approved **Terms of Service** and **Privacy Policy** text (needs a person to write or approve it).
2. Retest V-01, V-02, V-04 on staging.
3. Remaining QA that needs setup: a second account (connections, DMs, blocking), a mobile or resizable browser, an inbox for email flows, a disposable account for deletion, and a physical Android device.

## 8. Non-functional requirements

| Area | Target or design | Status |
|---|---|---|
| Availability | API 99.9% monthly | **Proposed**, not measured |
| Latency | Read p95 ≤ 300 ms, write p95 ≤ 500 ms | **Proposed**, not measured |
| Async freshness | Outbox to consumer p95 ≤ 5 s; alert when queue age > 60 s | **Proposed** |
| Recovery | RPO ≤ 5 min with point-in-time recovery; RTO ≤ 30 min single-AZ loss | **Unproven** |
| Security | JWT plus revocable server sessions, object-level authorisation, Zod validation on every input, CORS allowlist, WAF and secret origin header, SSRF guard, secrets only in Secrets Manager | Built |
| Privacy | Soft delete, 30-day grace, purge job, export job, audiences enforced on reads | Built; export/deletion recovery not accepted |
| Accessibility | WCAG 2.2 AA targeted; keyboard access added for custom controls | Partial (tree inspection only, no screen-reader test) |
| Scale | Stateless API (no sticky sessions), workers scale on queue backlog | Designed; production-size load test **not done** |
| Platforms | Web (desktop and phone width), Android | iOS unverified |

## 9. Open decisions and risks
- **Private-community preview:** hide description and exclude from search (recommended) or leave as is.
- **Privacy audience on feeds:** apply the profile audience to feed visibility, or keep per-post only.
- **Tap targets under 44 px:** add hit-area padding (recommended).
- **Caching of ranked feeds and verification:** defer until a load test shows pressure.
- **Risks:** verification scores can be wrong or unfair; third-party AI or email provider failures; media is not malware-scanned; deletion and legal retention rules undefined; production ownership and recovery drills not yet exercised.

## 10. Where each requirement comes from

| Topic | Source |
|---|---|
| Vision, users, journeys, feature limits | old `docs/PROJECT.md` (removed 24 Oct 2026, in git history) |
| Design choices and open decisions | `docs/DECISIONS.md` |
| Runtime design, SLOs, security | `docs/architecture/HLD.md`, `LLD.md` |
| UI scope and brand | `docs/design/vinden-reference-ui.md` |
| Test and release evidence | `docs/QUALITY.md`, `docs/audit/AUDIT-2026-10.md` |
| Bugs and gaps | Staging QA report, 18 Oct 2026 (V-01 to V-11, D-01 to D-03) |
| Deploy path | `docs/deployment/aws.md` |
| Live versions | Health endpoints checked 24 Oct 2026 |
