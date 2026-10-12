# Product and project

Reviewed against the repository on **12 October 2026**. Implementation means source exists and is connected; it does not imply every state passed end-to-end acceptance. Test and release status belong in [QUALITY](QUALITY.md).

## Vision and users

Hatch helps people demonstrate capabilities through actual work, rather than relying only on résumé claims. A project can carry portfolio evidence, peer vouches, and automated verification signals. Communities and events provide context for professional relationships; jobs and company recruiting connect those relationships to opportunities. Vinden is the analysis/verification subsystem within Hatch, not a standalone deployed service in this repository.

| User | Main use cases |
|---|---|
| Student / early-career professional | Build a profile, publish work, find peers, attend events, apply for jobs |
| Working professional / freelancer | Share projects, receive feedback/vouches, connect and discover opportunities |
| Founder / community organizer | Run a community or event and develop a professional network |
| Company recruiter / administrator | Manage a company, publish jobs, review applicants and schedule interviews |

There is no verified billing or payment journey in the reviewed application. Subscription, revenue, capacity and pricing claims in older plans are not current product commitments.

## Core journeys

1. **First visit:** enter email → signup → email OTP → establish a session → onboarding (name/profile, role, interests, communities) → home. The backend's `/auth/me` route decision determines whether onboarding or home is appropriate.
2. **Returning user:** login → session validation → feed; open profile, work, communities, events or jobs. Session failures distinguish unauthorized access from transient/offline recovery.
3. **Publish:** create supported post/blog/portfolio → server validation and persistence → feed/detail/profile refresh → reactions, comments, saves, reposts or vouches. Visibility and ownership rules must hold across every entry point.
4. **Work evidence:** create work with supported source → asynchronous verification → status/result display. External analysis may fail or need retry; scores are signals, not a guarantee of authorship or competence.
5. **Community/event:** discover → join/request membership → community feed/member/event views; discover an event → detail → RSVP/waitlist/calendar where supported. Administration is role-restricted.
6. **Job applicant:** preferences/discovery → job detail → save/apply with résumé → application status. Recruiter: company dashboard → job management → applicants/interviews.
7. **Conversation:** inbox → thread → send/read/history → reconnect and recover authoritative history. Notifications link users to relevant activity.
8. **Account maintenance:** edit profile, change privacy/notification preferences, inspect/revoke sessions, request export/deletion, sign out. Deletion has a grace period; retention and complete content cleanup still require acceptance.

## Features and boundaries

| Area | Implemented scope | Important limits |
|---|---|---|
| Authentication | Email/password registration, OTP/resend, reset, bootstrap-admin login, optional Google exchange; SQL sessions, 7-day sliding renewal, logout/revocation (live sockets are dropped too) | Google requires configuration and real-provider/native acceptance |
| Onboarding | Profile base, roles, interests, community selection and completion | Interruption and all device combinations still need acceptance |
| Profiles/connections | Profile sections, first/last-name editing, avatar/cover uploads, headline/about, skills, social links, experience/education controls, connection/block flows | Not every existing-record editor is implemented; client parity is incomplete |
| Feed/content/search | Supported composers, details, comments, reactions, save/repost, visibility, pagination and search | Browser post-edit, podcast/product and other unavailable routes remain explicit gaps |
| Communities | Discovery, membership, supported admin/moderation, feed and event/member links | Preview controls are not functioning product features |
| Events | Discover/My Events, section rails, details, hosting and RSVP/capacity flows | Calendar, permissions, timezone and physical-device acceptance remain open |
| Work/Vinden | Portfolio/work feeds, detail, vouches, comments, analytics, verification jobs and source adapters | Provider failures, scoring fairness and recovery require further validation |
| Jobs/company | Preferences, saved/applied jobs, résumé parsing, company/recruiter dashboard, applicants and interviews | Full employer/applicant integration and provider-backed résumé recovery remain open |
| Messaging/notifications | Direct/group conversation primitives, history, send/read/unread, Socket.IO and preference controls | Attachments and all reconnect/multi-device paths are not blanket accepted |
| Settings | Account, privacy/visibility (post and community audiences enforced on profile, timeline and search), notifications, data/legal requests and session controls | Approved legal content is absent on some routes; complete deletion/export recovery is not accepted; feeds follow each post's own visibility |

## Current state

Two clients exist and are developed equally. The browser now has a fluid desktop shell; Expo remains the native/mobile client, with a separate web preview. Both use shared API hooks, but separate screen implementations can diverge. Expo's root uses the light reference theme. The current web reference pass restored the logo and exported SVG paths and corrected selected authentication, home, work, event and settings layouts. It is **not** a complete screen-by-screen design sign-off.

Automated suites pass (backend unit and integration, AI, frontend, mobile typecheck); the full local stack passes its end-to-end smoke and fault drills (see [AUDIT-2026-10](audit/AUDIT-2026-10.md)). No environment is deployed: AWS infrastructure is written and validated but never applied ([AWS runbook](deployment/aws.md)). Physical Android testing, all-control acceptance, staging operations, production-size load and live provider journeys remain incomplete.

## Product choices and next direction

- Keep work evidence and professional networking together; retain Vinden as a subsystem.
- Use one shared backend and API layer while preserving platform-specific navigation/UI.
- Treat development previews and placeholders honestly; do not label them shipped features.
- Prioritize remaining recovery/security/legal gates and reference fidelity before broadening scope.
- Use physical Android Expo Go and browser testing; no emulator is required for the present acceptance plan.
- Define legal policy, deletion/journal retention, production ownership, RTO/RPO and measurable scale expectations before release.

The rationale and alternatives for significant choices are in [DECISIONS](DECISIONS.md). Earlier speculative platform, pricing and feature-expansion plans are in git history (`git show docs-archive-2026-10-12:docs/reference/HISTORY.md`); they are not promises of implemented behaviour.
