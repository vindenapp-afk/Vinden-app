# Code map: where is X?

One row per product feature: the screen, the API code, the shared rules, the background work, the AI sidecar route and the tables. Paths are from the repository root. For the folder layout of each service see its README ([api](../../services/api/README.md), [ai](../../services/ai/README.md), [web](../../apps/web/README.md), [mobile](../../apps/mobile/README.md), [api-client](../../packages/api-client/README.md), [sandbox-runner](../../services/sandbox-runner/README.md)).

## Services at a glance

| Service | Folder | Talks to |
|---|---|---|
| Web app | `apps/web/` | API over HTTP and Socket.IO, via `packages/api-client` |
| Mobile app | `apps/mobile/` | same as web |
| API and workers | `services/api/` | Postgres, Redis (cache + queue), MinIO/S3, AI sidecar, sandbox runner, GitHub |
| AI sidecar | `services/ai/` | LLM and speech providers, GitHub (read-only), document hosts |
| Sandbox runner (prototype, off) | `services/sandbox-runner/` | Docker daemon, GitHub tarballs |
| Shared client | `packages/api-client/` | used by both apps |

## Features

API paths below are under `services/api/src/`; web paths under `apps/web/src/`; sidecar paths under `services/ai/app/`.

| Feature | Web screen | API (HTTP) | Shared rules | Background | Sidecar | Tables |
|---|---|---|---|---|---|---|
| Sign up, login, sessions | `features/auth/` | `modules/identity/` | `infra/auth/` | - | - | `users`, `user_sessions`, `identities` |
| Onboarding | `features/onboarding/` | `modules/onboarding/` | - | - | - | `users`, `user_topics` |
| Profile, settings, privacy | `features/profile/` | `modules/profile/`, `modules/settings/` | `domain/privacy/` | `workers/export.worker.ts` (data export) | - | `users`, `user_privacy_settings`, ... |
| Connect GitHub | `features/profile/GithubSettingsScreen.jsx` | `modules/github/` (controller) | `domain/github/` (OAuth, tokens, repos) | - | - | `github_connections` |
| Add a work, one-time GitHub submission | `features/work/PortfolioComposerScreen.jsx` | `modules/content/portfolio.service.ts` | `domain/work/`, `domain/github/` | - | - | `posts`, `portfolios`, `work_submissions` |
| Verification | `features/work/WorkDetailScreen.jsx` | `modules/verification/` | `domain/verification/` (source, scoring, ownership) | `workers/verification.worker.ts` | `/v1/verify/*` in `verification/` | `work_verifications` |
| Sandbox run (prototype) | - | - | - | `workers/sandbox.worker.ts` → `services/sandbox-runner/` | - | `sandbox_runs` |
| AI interview | `features/work/InterviewScreen.jsx` | `modules/assessment/interview.*` | `domain/assessment/` (budget, evidence, consent) | - | `/v1/interview/*` in `interview/` | `ai_interview_sessions`, `ai_interview_turns`, `ai_provider_calls` |
| Assessment report | work page (`WorkDetailScreen.jsx`) | `modules/assessment/assessment.*` | `domain/assessment/assessment-report.ts` | notification on ready | - | `assessment_reports` |
| Works feed, vouches, analytics | `features/work/`, `features/home/` | `modules/works/` (`GET /works/feed`) | `domain/work-card/`, `domain/content/` | `workers/analytics-rollup.worker.ts`, `workers/post-counters.worker.ts` | - | `posts`, `work_vouches`, `work_views`, ... |
| Jobs, apply, evidence to the company | `features/jobs/` (incl. `SharedEvidenceScreen.jsx`) | `modules/jobs/` | `domain/evidence/` (snapshot at apply), `domain/ats/` | `workers/resume-parse.worker.ts`, `workers/ats-scoring.worker.ts` | `/v1/resume/parse`, `/v1/embed` | `jobs`, `job_applications`, `application_evidence`, `evidence_access_log` |
| Company and recruiting | `features/company/` (incl. `ApplicantDetailScreen.jsx`) | `modules/company/` | `domain/company-access/` | - | - | `companies`, `company_members`, `interviews` |
| Communities | `features/communities/` | `modules/communities/`, `modules/feed/` (community post feed) | `domain/community/` | - | - | `communities`, `community_members` |
| Notifications | header bell | `modules/notifications/` | `domain/notifications/` | `workers/notification-fan-out.worker.ts`, `workers/dispatcher.worker.ts` | - | `notifications` |
| Search | `features/home/SearchScreen.jsx` | `modules/search/` | - | `workers/search-indexer.worker.ts` | - | Postgres full-text and trigram indexes |
| Media upload | composer, profile | `modules/media/` | `infra/storage/` | `workers/media-postproc.worker.ts` | - | `media_assets` |
| Scheduled jobs (retention, purge, rollups) | - | `modules/scheduler/` | `domain/assessment/consent-retention.ts` | scheduler queue | - | - |

## How a request becomes background work

1. A controller in `modules/` validates input and writes rows in one transaction.
2. In that transaction it records a domain event (`infra/events`, `infra/queue/event-dispatcher.service.ts`).
3. The dispatcher worker routes the event to one or more queues (`workers/dispatcher.worker.ts`).
4. A worker in `workers/` does the slow part (verification, notifications, exports, sandbox) using rules from `domain/`.
