# Blueprint status

Where each part of the Vinden architecture blueprint ("Architecture Blueprint + Complete User Flow") stands in this repository. Updated 9 Dec 2026. The stack is still the local-first NestJS + Postgres + Redis + MinIO + FastAPI sidecar; the blueprint's Cloudflare target is not adopted (see the D1 note at the end).

Legend: **done** = built and checked on the local stack · **prototype** = built behind a flag, not production-ready · **deferred** = not built, by decision · **open** = needs an owner or legal decision.

## Candidate flow (blueprint 12)

| Step | Status | Where |
|---|---|---|
| Account, login | done (existing) | `services/api/src/modules/identity` |
| Connect GitHub, authorize repositories | done | GitHub App user tokens, PKCE, AES-256-GCM storage: `services/api/src/domain/github`, web `features/profile/GithubSettingsScreen.jsx`, mobile `features/settings/GithubSettingsScreen.tsx` (connect itself on web only) |
| Pick a project, one-time submission | done | `work_submissions`, `services/api/src/modules/content/portfolio.service.ts` |
| Free allowance, payment after it | done / deferred | `FREE_PROJECT_LIMIT` (default 3, deleted works count); payment deferred by the blueprint |
| Commit SHA locked | done | resolved server-side from the default branch head at publish |
| One-time verification at the SHA | done (static) | sidecar reads that commit with the author's token; re-verify refused once a result exists: `services/api/src/workers/verification.worker.ts`, `services/ai/app/verification/github_adapter.py` |
| Sandbox (dynamic) verification | prototype, off | `services/sandbox-runner/`, `services/api/src/workers/sandbox.worker.ts`; see [sandbox threat model](../security/sandbox-threat-model.md) |
| AI voice interview, Rs 12 cap, resume | done (text mode, fake speech providers) | `services/api/src/modules/assessment/interview.service.ts`, `services/ai/app/interview/`; real STT/TTS providers and prices open |
| Role-specific assessment report | done | `services/api/src/domain/assessment/assessment-report.ts` |
| Portfolio, apply, complete package to company | done | immutable `application_evidence` snapshot at apply (deleted only by the account purge), append-only access log: `services/api/src/domain/evidence` |

## Decisions by section

| Section | Item | Status |
|---|---|---|
| 2 | Candidate owns the portfolio; company cannot edit evidence | done (snapshot is immutable by a DB trigger) |
| 2.1 | Delivery model | done: snapshot copy at apply (owner decision, 8 Dec 2026) |
| 3 | Execution-first, container per job, pinned images, limits | prototype; open: gVisor/microVM, egress allowlist, platform and AI-generated tests |
| 4 | STT/LLM/TTS with fallback | done for the structure; only fake speech providers exist |
| 4.1 | Budget tracking per call, estimated vs actual, adaptive depth, no double billing on resume | done (`ai_provider_calls` ledger, reserve-before-call); prices are placeholders to validate |
| 5 | Five dimensions, no opaque score, layered report, disagreement shown | done |
| 5.1 | Role-specific weights | done (`ROLE_WEIGHTS`, role-fit over assessed dimensions only) |
| 5.2 | Candidate vs company access | done (candidate endpoint returns the development view; company view only inside the evidence package) |
| 6 | Cloudflare-first stack | deferred (local-first); D1 analysis below |
| 7 | Logical domains | identity, project & verification, AI interview, assessment, portfolio & hiring exist as modules |
| 8 | Token encrypted, least privilege, revoke behaviour, webhooks never re-run verification | done; webhooks deferred (need a public URL) |
| 9 | Reliability (RPO/RTO, restore drills) | open |
| 10 | Consent records, retention, export, deletion | done for interview and assessment data; retention defaults (180 / 730 days) open for legal review |
| 11 | Scale and budget | open (no load test yet) |
| 17 | Every report traceable to commit, verification run, interview | done (`assessment_reports.commit_sha`, `trace`) |

## Open owner decisions

1. Real STT, TTS and LLM providers for the interview, and their prices (placeholders in `services/api/src/domain/assessment/interview-budget.ts`).
2. Retention windows (`INTERVIEW_TRANSCRIPT_RETENTION_DAYS`, `ASSESSMENT_REPORT_RETENTION_DAYS`) and whether the company's evidence copy survives the candidate's account deletion (today: deleted).
3. Sandbox production isolation (gVisor/microVM, an isolated execution service, egress allowlist).
4. Native mobile GitHub OAuth (a `hatch://` callback and a second redirect URI).
5. Payments for submissions beyond the free allowance.

## Database target (blueprint 6.1)

The blueprint chose Cloudflare D1 but requires proving it first. A read-only compatibility review is kept with the local reports (`.local/reports/D1-COMPATIBILITY.md`): the schema relies on Postgres features D1 (SQLite) does not have (pgvector, citext, pg_trgm, enums, arrays, advisory locks, row locks, interactive transactions, timestamptz), so a move would be a re-platforming, not a migration. Recommendation there: keep Postgres unless a cost or latency case requires otherwise.
