# Hatch — Stage 7: Jobs & ATS — Implementation Plan

> **Revised 2026-07-11** against the two product-spec drops: **`Implementation_stage_7_hatch.txt`** (design requirement v1.1 — its trailing **Jobs section spec** is the direct product source for the Jobs tab, preferences, job card/detail, job states and the edge-case matrix; its §17 Work-Section social layer — vouches, ranked work feed, creator analytics, intent tags — is a **separate future stage**, seams noted only) and **`hatch_work_compressed.pdf`** (Work-tab UI mockups — confirms **Jobs is its own bottom-nav tab**, separate from Work, and that all vouch/analytics surfaces live outside this stage). Spec-driven deltas absorbed in this revision: required preference trio + Jobs-tab empty-state gate, `work_modes` multi-select preference dimension, `co_founder` employment type, company-card display fields on the stub (logo/tagline/industry tags), hiring-contact recruiter card on job detail (reverses this plan's earlier privacy assumption), hide-job, applied-list tombstones for removed jobs, and pinned preference option lists.

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§14 Jobs, §15 Company — recruiter side for the seams only, §4.2 media, §4.3 notifications, §4.7 rate-limit/idempotency/reports, §16 API catalog, §17 event catalog), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 7 + its dependency note, §2.1.1 dispatcher, D2 "ATS correctness/fairness", D3 #5 responsiveness), the prior plans [implementation_plan_stage5.md](./implementation_plan_stage5.md), [implementation_plan_stage6.md](./implementation_plan_stage6.md), **and a product directive (2026-07-10)** adding the profile-résumé + LLM keyword-extraction pipeline (§0, WS8) — the one Stage-7 capability not in the original architecture docs.
>
> **Prerequisite:** Stages 0–6 are implemented and verified (372 unit + 81 integration tests green). Relevant as-built seams this stage consumes: `QUEUES.ATS = 'ats'` is **named since Stage 0 but never registered** — no `registerQueue`, no dispatcher injection, no worker (WS0/WS2 close this); `MediaKind.resume` + its `MEDIA_CAPS` entry (10 MB, PDF/DOC/DOCX) exist since Stage 1 — the résumé _upload_ pipeline needs zero media work; the storage lib presigns **uploads** only — WS8.1 adds the download-presign helper the parser handoff needs; `ReportEntityType.job` is pre-seeded in the enum; `EmploymentType` (full_time/part_time/contract/internship/freelance) already exists (used by `user_experiences`) and is reused for jobs; `src/modules/jobs/` and `src/modules/company/` exist and are empty (`.gitkeep`); there is **no `Company` model** anywhere in the schema — the only company artifact is the Stage-8 seam column `events.company_id` (no FK), which this stage does **not** touch; the ATS inputs all exist: `user_skills`, `role_profiles` (promoted queryable columns `industry`/`stage`/`experience_level`/`primary_skill` + `data.job_title`), `users.headline`, and published `portfolios`; the notification worker's single-recipient `payload.targetUserId` arm, hourly aggregation, per-category counters and WS badge are generic; `NotificationCategory` is **fixed at the README's four tabs** (activities/connections/events/mentions — there is no Jobs tab, see §0).
>
> **Goal of Stage 7:** the job-seeker side of the hiring loop — `jobs`/`job_applications` schema + the minimal `companies` stub (dev-plan dependency note), **preference-filtered job discovery** (role/location/salary/skills/**work-mode**/job-type + the `only_remote`/`only_responsive` strict toggles, behind the spec's **preferences-first empty-state gate**), hiring signals (Recruiter Active / Hiring Urgently / Screening Started), save/**hide**/apply with **duplicate-apply killed at the constraint + Idempotency-Key**, **a profile-level résumé that gates apply** ("please upload your resume") and is parsed into **10 matching keywords by a separate FastAPI + Groq sidecar service** (`resume-service/`, repo root, own `.env`, own container), keyword-aware job matching, recruiter notified on apply, saved/applied lists, job reporting, and the **ATS scoring worker** — deterministic `match_score` / `skill_match_score` / `portfolio_relevance_score` written to every application, ready for Stage 8's recruiter ranking.
>
> **Explicitly OUT of Stage 7 scope** (Stage 8 unless noted): the **entire recruiter surface** — company creation/profile/follow, `company_members` + contextual recruiter authorization, `POST /companies/:id/jobs`, applicant list/detail, the status pipeline (`application.status_changed`), interviews, share-job; the **full `companies` schema** (this stage ships the minimal stub; Stage 8 extends it via expand/contract); **job search indexing** (arch §17 routes `job.published` → search from the _Company_ module — the event is emitted here but routed `[]` until Stage 8 wires notifications/search/analytics to it); events `company_id` FK (Stage-8 seam stays as-is); OpenSearch (V2); Hatch-Pro gating (V2); LLM-generated _summaries_/cover-letter tooling and semantic/embedding search (keyword extraction only in V1 — the sidecar is the seam); the **Work Section social layer** (Vouch system, ranked work feed, creator analytics, "Missing Piece" intent tags — spec §17 + the PDF mockups; a separate stage — jobs only note the seams, e.g. ATS v2 weighting peer-vouched skills, Appendix C #17); **external apply URLs** (the spec's "external apply" edge — Appendix C #16).

---

## 0. Resolved decisions (Stage 7)

| Decision                                                                                                                        | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Rationale                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where the module lives**                                                                                                      | `src/modules/jobs/` (exists, empty). Services split by invariant domain: `jobs.service.ts` (module-owned writes: `createJob` + report), `preferences.service.ts` (get/put `job_preferences`), `resume.service.ts` (candidate résumé upsert/status — WS5.0), `applications.service.ts` (apply + applied list), `discovery.service.ts` (feed, detail, saved list, hiring signals).                                                                                                                                                                                                                                                                                                      | One owner for all `jobs*`/`job_preferences`/`candidate_resumes` tables (module-ownership rule). Mirrors the Stage-5/6 service split.                                                                                                                                                                                                                     |
| **Minimal `companies` stub**                                                                                                    | New `companies` table with `id · name · logo_media_id? · tagline? · industry_tags (jsonb string[]) · created_by · created_at · deleted_at` — the dev-plan note's "minimal companies row (id + name + ownership)" **plus the three display fields the spec's job card requires** (company logo, tagline, tags like AI/SaaS/Fintech). `jobs.company_id` gets a real FK to it. **No endpoints** — companies are created by seed/tests only in Stage 7. Stage 8 extends the table (expand/contract: add nullable columns, never rebuild) and takes over ownership with the full Company module.                                                                                           | Jobs belong to companies (arch §15: "Companies own their jobs"); a stub row satisfies the FK + "job from deleted company hidden" edge without pulling Stage 8 forward. The card fields are spec-mandated display data ("Job Card Includes: Company logo, Company name + tagline, Tags") — nullable, so still expand/contract-safe for Stage 8.           |
| **No public job-create endpoint**                                                                                               | `JobsService.createJob(input)` is exported through the **jobs barrel** for Stage 8's `POST /companies/:id/jobs` to call, and is used by seed + tests now. It owns _all_ job validation (salary `min>max` blocked, ≤20 skills, ≤5 locations, description ≤10 000) so the rules exist exactly once. Creating with `status='active'` sets `posted_at` and emits `job.published` (routed `[]` until Stage 8).                                                                                                                                                                                                                                                                             | Arch §16 lists job-create only under Company (`POST /companies/:id/jobs`); the dev plan still requires "salary min>max blocked at job-create" **in this stage** — putting the validated create in the barrel satisfies both without shipping a throwaway endpoint. Mirrors `ContentService.createEventCard` (barrel method ahead of its caller's stage). |
| **Preferences are onboarding-gated (spec)**                                                                                     | The Jobs tab shows an **empty state until preferences exist**. `PUT /jobs/preferences` enforces the spec's required trio: `role` non-empty, `workModes` ≥1 (On site/Hybrid/Remote multi-select), `jobTypes` ≥1 — else `422 preferences_incomplete`. `GET /jobs/preferences` and the feed envelope carry `preferencesSet: boolean` so the client routes Empty-state vs Discover. The feed endpoint itself still answers without a preferences row (recency feed) — the gate is client routing; the backend contract just surfaces the flag.                                                                                                                                            | Spec (Jobs Tab): "Default screen is Empty state if the user has not set preferences"; role "cannot be left empty"; work preference and job type each "at least one".                                                                                                                                                                                     |
| **Work-mode preference (multi-select) vs `only_remote`**                                                                        | New **applied** dimension `job_preferences.work_modes` (`WorkMode[]` jsonb) ⇒ `j.work_mode = ANY(pref.work_modes)`. The spec's separate "Remote culture" toggle stays `only_remote` (strict; v0 proxy = `work_mode='remote'` until company remote-culture data exists — Stage 8). Conflict rule: **strict toggles win** (spec: "Toggle filters conflict → prioritize strict filters").                                                                                                                                                                                                                                                                                                | The spec's empty-state work preference is a multi-select over On site/Hybrid/Remote; the toggle is a different thing ("companies that are mostly or fully remote"). The earlier draft conflated them into the toggle alone.                                                                                                                              |
| **`co_founder` employment type**                                                                                                | `EmploymentType` gains `co_founder` (additive `ALTER TYPE … ADD VALUE`; the enum is shared with `user_experiences` — existing rows unaffected). The spec's job-type list is Full-time, Contract, Internship, Freelancer, Co-Founder; our `part_time` value stays (experiences use it), the client picker simply shows the spec's five.                                                                                                                                                                                                                                                                                                                                                | Co-Founder appears in both the preference job types and the job-type field; without the enum value the spec's picker can't round-trip.                                                                                                                                                                                                                   |
| **Hiring contact card on detail (reverses earlier draft)**                                                                      | Job detail exposes `hiringContact: { userId, name, avatarUrl, headline } \| null` — the spec's recruiter card; Connect (+) and view-profile ride the **existing** connections/profile surfaces client-side (no jobs-module coupling). Missing or deleted contact ⇒ `null` ⇒ client hides the section (spec edge "Missing recruiter info → hide section"). Feed cards do **not** carry it.                                                                                                                                                                                                                                                                                             | Spec (Job Detail): "Hiring Contact — recruiter card. Actions: Connect (+)". The earlier "recruiter identity hidden from seekers" assumption contradicted the spec; discoverability is now product-visible (Appendix C #18).                                                                                                                              |
| **Hide job**                                                                                                                    | New `job_hides` table (`job_id, user_id` PK) + `POST /jobs/:id/hide` toggle (`{ hidden: boolean }` — the save-toggle precedent, race-safe). Hidden jobs vanish from the viewer's **feed and recommendations**; detail stays reachable by direct link; saved/applied lists unaffected. No domain event (private config, like preferences). _(Share Job, the third 3-dot item, is a client-side deep link — no backend surface.)_                                                                                                                                                                                                                                                       | Spec's 3-dot menu on card/detail: Share Job / Report Job / **Hide Job** — report existed in the plan, hide didn't.                                                                                                                                                                                                                                       |
| **Profile-level résumé, mandatory for apply** _(product directive — deviates from arch §14.3's "apply without résumé allowed")_ | One résumé per user in a new `candidate_resumes` table (`user_id` PK, `resume_media_id`, parse `status`, `keywords`). `PUT /jobs/resume` sets/replaces it (standard media check: owner + `kind='resume'` + `ready`). **Apply requires it**: no row ⇒ `422 resume_required` — the jobs surface carries `viewer.resumeUploaded` so the client renders "Please upload your resume". Apply **snapshots** the current `resume_media_id` into `job_applications.resume_media_id` (now **NOT NULL**) so replacing a résumé later never mutates past applications. The per-apply `resumeMediaId` request field and the "use profile" branch are **removed**.                                  | Product directive: the seeker maintains one pre-made résumé; applications always carry it. Snapshotting keeps a recruiter's view of an application immutable. The arch deviation is deliberate and flagged (Appendix C #4).                                                                                                                              |
| **Résumé parsing = separate FastAPI sidecar**                                                                                   | New top-level service **`resume-service/`** (repo root, beside `src/`): Python 3.12 + FastAPI + uvicorn, **its own `.env`** (`GROQ_API_KEY`, `SERVICE_TOKEN`, `GROQ_MODEL`, `PORT=8000`), own Dockerfile, own container in the compose stack. It is **stateless and DB-less**: one endpoint `POST /v1/resume/parse` that takes a presigned file URL, extracts text (pypdf / python-docx), calls Groq, and returns validated keywords. **Only the NestJS backend writes to Postgres** — the sidecar never touches the database or Redis.                                                                                                                                               | Product directive (two backends; Hatch's backend calls the FastAPI backend). Keeping the sidecar stateless preserves the module-ownership rule (one writer for `candidate_resumes`), makes the Python service trivially replaceable/scalable, and keeps all retry/idempotency logic in the existing BullMQ machinery.                                    |
| **LLM: Groq `llama-3.1-8b-instant`**                                                                                            | Groq chat-completions with `response_format={"type":"json_object"}`, `temperature=0`, model from env (`GROQ_MODEL=llama-3.1-8b-instant`). Output contract: **exactly 10 keywords** as `{"keywords": [...]}` — pydantic-validated, normalized (lowercase/trim/dedupe), one retry on malformed output, then accept 3–15 and truncate to 10 (below 3 ⇒ parse failure).                                                                                                                                                                                                                                                                                                                   | Product directive (cheap, fast model; the sample request + model id were specified). `temperature=0` + JSON mode maximizes output stability; the validation ladder means one flaky generation never fails the pipeline. Provider swap = one file in the sidecar (Appendix C #13).                                                                        |
| **Secrets & service auth**                                                                                                      | `GROQ_API_KEY` lives **only** in `resume-service/.env` (gitignored; `.env.example` ships the variable name with no value). ⚠ The key circulated during planning was exposed in plaintext — **rotate it in the Groq console before first deploy** and never commit any key. Backend-to-backend calls carry a shared `X-Service-Token` (random 32-byte hex, set in both `.env`s); the sidecar rejects requests without it and is never exposed publicly (compose-internal / private subnet in prod).                                                                                                                                                                                    | Keys in chat/repo history are burned keys. The Nest backend never sees the Groq key; the sidecar never sees Clerk/DB credentials — blast radius stays one service.                                                                                                                                                                                       |
| **Parse lifecycle & failure semantics**                                                                                         | `candidate_resumes.status: processing \| ready \| failed`. Upload ⇒ upsert row (`processing`, keywords cleared) + emit `resume.uploaded` → dispatcher → new `RESUME_PARSE` queue → `ResumeParseWorker` (Nest) presigns a **download** URL and POSTs it to the sidecar (30 s timeout). Success ⇒ store keywords, `status='ready'`, emit `resume.parsed`. BullMQ retries (3 attempts, exp backoff) absorb transient sidecar/Groq failures; terminal failure ⇒ `status='failed'` + `failure_reason` + `resume.parse_failed`. **A `failed`/`processing` parse never blocks apply** — the résumé file exists; keywords only enrich matching. Client polls `GET /jobs/resume`.              | Async-side-effects rule (§1 of the dev plan): the upload request returns immediately; the LLM call (slow, third-party, fallible) rides the queue with the platform's existing retry/idempotency machinery. Gating apply on _upload_ but not on _parse success_ keeps a Groq outage from freezing hiring.                                                 |
| **What the keywords do**                                                                                                        | Stored lowercased in `candidate_resumes.keywords` (jsonb `string[]`). They feed matching in three places: (1) the feed's **skills dimension** matches against `pref.skills ∪ resume keywords` (an auto-preference the seeker never has to type); (2) every job card carries `matchedKeywords: string[]` (the intersection with that job's required skills) so the client can render "matches your resume"; (3) the **recommendations rail is ranked by keyword-overlap count** (tiebreak `posted_at DESC`) instead of pure recency — "whatever keywords match most and are relevant" surfaces first, and the seeker applies from there. The ATS scorer also consumes them (next row). | Direct transcription of the product directive ("stored in the candidate database and then searched against; whatever keyword most match and relevant, we'll use that, and the user can apply there"), grafted onto the existing filter/recommendation shapes so nothing about pagination or DTOs is reinvented.                                          |
| **ATS scoring — pure lib + worker**                                                                                             | Pure deterministic scorer in `src/lib/ats/scoring.ts` (no I/O; fixture-testable). `AtsScoringWorker` (`src/workers/ats-scoring.worker.ts`, consumes `QUEUES.ATS`, extends `IdempotentEventHandler`) loads the inputs, calls the lib, and `UPDATE job_applications SET match_score, skill_match_score, portfolio_relevance_score`. **Seeker skill input = `user_skills ∪ resume keywords`** (both stored data). Deterministic + an idempotent UPDATE ⇒ redelivery-safe twice over.                                                                                                                                                                                                     | Dev-plan D2 "ATS correctness/fairness": deterministic given inputs, breakdown stored (the three columns **are** the breakdown Stage 8's recruiter sees). LLM nondeterminism doesn't leak in: keywords are extracted **once** at parse time and stored; scoring is a pure function of stored rows.                                                        |
| **Scoring formula v0 (weights flagged)**                                                                                        | `skill_match_score` = 100 × \|(applicant skills ∪ résumé keywords) ∩ job skills\| / \|job skills\| (case-insensitive, trimmed). `portfolio_relevance_score` = 100 × overlap of job tokens (skills + role-title words) with the applicant's **published** portfolio text (title + short_description + work_type + project category), capped 100; no portfolios ⇒ 0. Internal `role_fit` (not stored) = token overlap of `role_title` with the applicant's role-profile `job_title`/`primary_skill`/promoted columns + headline. `match_score` = round(0.5·skill + 0.3·role_fit + 0.2·portfolio), clamped 0–100. Weights live in one exported `ATS_WEIGHTS` constant.                   | Simple, explainable, deterministic — and every input already exists in the schema (keywords included, once WS8 lands). The dev plan flags "scoring weights for review"; one constant + stored breakdown makes the review and any re-weight trivial (Appendix C #1).                                                                                      |
| **Jobs require ≥1 skill**                                                                                                       | `createJob` validates `skills` 1–20 (arch caps at 20; the floor is ours).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | A job with zero required skills makes `skill_match_score` a division by zero and keyword matching meaningless. Flagged Appendix C #2.                                                                                                                                                                                                                    |
| **Feed = preference-_filtered_, recency-ordered**                                                                               | `GET /jobs` applies the viewer's stored `job_preferences` as **filters** (each provided dimension ANDed; each dimension internally lenient — see WS6.2), then orders `posted_at DESC, id DESC` with a keyset cursor. No computed-score ordering in V1 (the keyword-ranked surface is the recommendations rail, above).                                                                                                                                                                                                                                                                                                                                                                | The dev plan's own words are "preference-filtered feed"; feed-home set the precedent (recency keyset, learned ranking is the V2 seam). Score-ordered keyset pagination is unstable and buys nothing until ranking weights exist (D3 #4 analog — Appendix C).                                                                                             |
| **Preference dimensions applied vs stored-only**                                                                                | Applied in V1: `role`, `location`, `salary_min/max`, `skills` (∪ résumé keywords), `work_modes`, `job_types`, `only_remote`, `only_responsive`. **Stored but not yet applied:** `markets`, `company_size`, `investment_stage`, `experience` — jobs/companies carry no matching columns until Stage 8's full company schema (jobs have no experience field at all, arch §14.1). The stored-only trio now validates against the **spec's pinned option lists** (WS4.1) so the client picker can freeze — resolved from the old Appendix C #7.                                                                                                                                           | Honest contract beats a fake filter: filtering on data that doesn't exist would silently return everything or nothing. The columns land now so the client contract is stable; the WHERE arms light up in Stage 8 additively (Appendix C).                                                                                                                |
| **`only_responsive` / responsiveness v0**                                                                                       | `responsiveness_v0`: the job's hiring contact was active in the last 7 days (`users.last_active_at >= now() − 7d`). The real definition ("how fast hiring contacts act on applications") needs `application.status_changed` timestamps, which don't exist until Stage 8 — flagged as dev-plan **D3 #5**, implemented behind one SQL predicate so the swap is a one-liner.                                                                                                                                                                                                                                                                                                             | D3 #5 says the definition must be resolved "before the filter is trusted"; shipping a documented proxy keeps the toggle functional without blocking on product.                                                                                                                                                                                          |
| **Hiring signals**                                                                                                              | Computed at read in the detail/feed DTOs, never stored: `hiringUrgently` = `jobs.urgency='hiring_urgently'` (creator-set); `recruiterActive` = the responsiveness_v0 predicate; `screeningStarted` = `EXISTS (job_applications WHERE job_id=? AND status <> 'applied')` — structurally correct now, starts lighting up when Stage 8 ships status transitions.                                                                                                                                                                                                                                                                                                                         | Arch §14.2: "computed dynamically from job + recruiter activity". Deriving at read means no counter to reconcile and no staleness.                                                                                                                                                                                                                       |
| **Apply — duplicate kill**                                                                                                      | `UNIQUE (job_id, applicant_id)` at the constraint + the global Idempotency-Key interceptor. Semantics: a **retry** with the same Idempotency-Key replays the cached response (interceptor, free); a **genuine second apply** hits the unique constraint → `409 already_applied`. "Applied is informational, no re-apply" — there is no withdraw/unapply in V1.                                                                                                                                                                                                                                                                                                                        | Dev plan verbatim ("UNIQUE + Idempotency-Key kill duplicate applies"). 409-not-idempotent-200 because a second apply is a user error the client must surface, unlike a network retry.                                                                                                                                                                    |
| **Notification category**                                                                                                       | No new `NotificationCategory` — `application.submitted` buckets under **`activities`** (`mapCategory`: `application.*`/`job.*`/`resume.*` → `'activities'`), exactly like `community.*`. Recipient = `payload.targetUserId` = the job's `hiring_contact_id` (fallback: the company's `created_by`). Envelope `entity_type='job'`, `entity_id=jobId` so the hourly aggregation collapses "N people applied to your job".                                                                                                                                                                                                                                                               | The README's notification tabs are fixed (Activities/Connections/Events/Mentions — arch §4.3); inventing a Jobs tab is a product decision, not a backend one (Appendix C #5). Aggregating on the job mirrors `event.rsvp` aggregating on the event.                                                                                                      |
| **Activity log — deliberate deviation**                                                                                         | **No activity-log arms for `application.submitted`, `job.saved`, or `resume.*`.** The dev plan's stage-level events list names the activity log, but `activity_log` rows surface on the **public** `GET /profiles/:username/timeline-activities` — publishing "applied to a job at X" (or "updated their résumé") would leak exactly what arch §15.2's recruitment-data isolation exists to protect. Saves are private bookmarks (the `post.saved` precedent has no activity arm either).                                                                                                                                                                                             | Privacy rule beats the events-wired shorthand; recorded as a deviation, not an omission (Appendix C). If product wants an opt-in "open to work" signal later, it's additive.                                                                                                                                                                             |
| **Event routing**                                                                                                               | `application.submitted` → `[ATS, NOTIFICATIONS]`. `resume.uploaded` → `[RESUME_PARSE]`. `resume.parsed` / `resume.parse_failed` → `[]` (client polls status; optional "résumé ready" notification is Appendix C #12). `job.saved` → `[]` (private bookmark; jobs have no save counter — arch defines none). `job.published` → `[]` (Stage 8 adds notifications/search/company-analytics per arch §17's Company row). `job.reported` → `[]` (moderation reads the `reports` table — the `comment.reported`/`event.reported` precedent).                                                                                                                                                | Matches arch §17 Jobs row with the reasoning above; empty routes keep the types wired so Stage 8/9 only edit the registry.                                                                                                                                                                                                                               |
| **Search**                                                                                                                      | **None this stage.** The events are emitted (`job.published`) but the search-indexer arm + jobs search bucket land in Stage 8 with the Company module (arch §17 routes search consumption from Company's `job.published`). Seeker discovery in Stage 7 is the preference feed + keyword recommendations, not keyword _search_.                                                                                                                                                                                                                                                                                                                                                        | Keeps this stage's surface honest to the dev plan and avoids indexing jobs that have no public create path yet.                                                                                                                                                                                                                                          |
| **Report job**                                                                                                                  | `POST /jobs/:id/report {reason, detail?}` via `lib/reports.fileReport` (`entityType='job'`, `communityId=null` — jobs are never community-scoped) + emit `job.reported` → `[]`. Job reports await the global admin surface, same as standalone post/user reports today.                                                                                                                                                                                                                                                                                                                                                                                                               | The shared-reports pipeline is why `ReportEntityType.job` was pre-seeded.                                                                                                                                                                                                                                                                                |
| **Job lifecycle & visibility**                                                                                                  | `status: draft \| active \| closed` (arch §14.1). Seekers see **`active`** jobs from non-deleted companies only, in feed/saved/detail; a job that goes `closed` **stays readable in detail and in the viewer's saved/applied lists** (renders "Closed", apply blocked) — "apply-to-closed blocked" implies closed jobs remain reachable. `draft` is invisible to seekers (404). `deleted_at` (job) or company `deleted_at` ⇒ hidden everywhere (404) — **except the viewer's applied list, which keeps the row as a tombstone card** (`removed: true`, rendered from the soft-deleted row, client shows "Position closed") while the saved list drops it.                             | §14.5 edge cases: "apply-to-closed blocked", "job from deleted company hidden" — refined by the spec's edge matrix: "Saved job removed by company → Remove" vs "Applied job removed → Keep in history, Position closed".                                                                                                                                 |
| **Read-time display flags**                                                                                                     | Detail DTO carries `warnings: { recruiterInactive: bool (hiring contact `last_active_at` > 30d ago or never), expired: bool (posted_at > 90d ago) }` — derived at read, never stored, no sweeper.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | §14.5: "recruiter-inactive-30d warning", "expired job (>90d) warning". Same derive-at-read philosophy as event `effectiveStatus`.                                                                                                                                                                                                                        |
| **Salary model**                                                                                                                | `salary_min/max` nullable ints (both null = "not disclosed" — client renders the label), `salary_currency` (ISO-4217 string, default `INR`), `salary_period` enum `yearly \| monthly \| hourly`. CHECKs: non-negative, `min ≤ max` when both present — on **both** `jobs` and `job_preferences` (defense in depth under the Zod refines).                                                                                                                                                                                                                                                                                                                                             | §14.5: "salary min>max / negative blocked", "salary-not-disclosed display". Dev plan: blocked "at preference-save and job-create".                                                                                                                                                                                                                       |
| **Skill normalization**                                                                                                         | Skills **and résumé keywords** are stored lowercased + trimmed at every write (job create, preference save, keyword store; `user_skills` are matched case-insensitively rather than migrated). Matching is exact-string post-normalization — no fuzzy/synonym matching in V1.                                                                                                                                                                                                                                                                                                                                                                                                         | Deterministic scoring (D2) requires deterministic matching; trigram/synonym/embedding expansion is a scoring-v2 concern (Appendix C #1).                                                                                                                                                                                                                 |
| **No-match → recommendations**                                                                                                  | Page 1 + zero rows + ≥1 preference dimension applied ⇒ response carries `recommendations`: 10 `active` jobs ignoring the soft preference filters, **ranked by résumé-keyword overlap when keywords exist** (else most recent). Strict safety filters (active/not-deleted) always kept; `only_*` toggles ignored (they're preferences).                                                                                                                                                                                                                                                                                                                                                | §14.5 "no-match empty state" + the Stage-6 events precedent (same `{ items: [], recommendations }` shape) — now doing double duty as the "jobs matching your résumé" surface (§0 keywords row).                                                                                                                                                          |
| **Zod / client contract**                                                                                                       | New schemas only (`job.schema.ts`, `preference.schema.ts`, `application.schema.ts`, `resume.schema.ts`); nothing existing changes. `jsonb` preference arrays validated as `string[]` (≤20 skills, ≤10 markets, job_types ⊆ `EmploymentType`).                                                                                                                                                                                                                                                                                                                                                                                                                                         | One Zod schema per request/response, platform rule.                                                                                                                                                                                                                                                                                                      |

---

## 1. Where this plugs into the existing codebase

Stage 7 follows the established module conventions. It must **touch these existing files** (all confirmed present):

| Existing file                                             | Change required                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                    | New enums (`WorkMode`, `JobStatus`, `JobUrgency`, `SalaryPeriod`, `ApplicationStatus`, `ResumeParseStatus`); `EmploymentType` gains `co_founder`; new models `Company` (stub + card fields), `Job`, `JobSkillRequired`, `JobLocation`, `JobSave`, `JobHide`, `JobApplication`, `JobPreference`, `CandidateResume`; `User` back-relations (WS1). |
| `src/lib/domain/events/event-envelope.ts`                 | Add `application.submitted`, `job.published`, `job.saved`, `job.reported`, `resume.uploaded`, `resume.parsed`, `resume.parse_failed` + payload conventions (WS2.1).                                                                                                                                                                             |
| `src/lib/queue/queues.ts`                                 | Add `RESUME_PARSE: 'resume-parse'` (WS2.2).                                                                                                                                                                                                                                                                                                     |
| `src/workers/dispatcher.worker.ts`                        | Stage-7 routes; **inject the ATS + RESUME_PARSE queues + their `getQueue` cases** — the first stage to actually use `QUEUES.ATS` (WS2.2).                                                                                                                                                                                                       |
| `src/lib/queue/queue.module.ts`                           | `registerQueue` ATS + RESUME_PARSE; provide `AtsScoringWorker` + `ResumeParseWorker` (WS2.2, WS7, WS8.2).                                                                                                                                                                                                                                       |
| `src/workers/notification-fan-out.worker.ts`              | `application.submitted` in the single-recipient `targetUserId` switch; `displayTextFor` entry ("applied to your job"); `mapCategory`: `application.*`/`job.*`/`resume.*` → `'activities'` (WS2.3).                                                                                                                                              |
| `src/lib/storage/`                                        | Add the **download-presign** helper (`presignDownload(key, ttl)`) — uploads-only today; the parser handoff needs a short-lived GET URL (WS8.1).                                                                                                                                                                                                 |
| `src/lib/config/config.schema.ts` (+ root `.env.example`) | Add `RESUME_SERVICE_URL` + `RESUME_SERVICE_TOKEN` (Zod-validated; WS8.5).                                                                                                                                                                                                                                                                       |
| `infra/docker/docker-compose.yml`                         | Add the `resume-service` container (WS8.5).                                                                                                                                                                                                                                                                                                     |
| `.github/workflows/pr.yml`                                | Build the `resume-service` image + run its pytest suite (WS8.5).                                                                                                                                                                                                                                                                                |
| `src/modules/profile/activity-log.worker.ts`              | **No change** — deliberate (§0 privacy deviation). Listed so it isn't "fixed" by reflex.                                                                                                                                                                                                                                                        |
| `src/app.module.ts`                                       | Import `JobsModule`.                                                                                                                                                                                                                                                                                                                            |
| `prisma/seed.ts`                                          | Demo company + jobs + applicants + parsed candidate résumés — the §C4 seed bullet for "exercising the hiring loop" (WS9.1).                                                                                                                                                                                                                     |
| `test/factories/prisma-mock.factory.ts`                   | Add `company`, `job`, `jobSkillRequired`, `jobLocation`, `jobSave`, `jobHide`, `jobApplication`, `jobPreference`, `candidateResume` model mocks.                                                                                                                                                                                                |
| `test/integration/migration.test.ts`                      | Assert Stage-7 tables/CHECKs/unique/indexes + re-assert the Stage-3 FTS guard.                                                                                                                                                                                                                                                                  |
| `package.json`                                            | **No new Node dependencies** (scoring is arithmetic; the sidecar call uses Node 22's global `fetch`). Python deps live in `resume-service/requirements.txt`.                                                                                                                                                                                    |

**Confirmed already in place (no work needed, listed to prevent re-building):** `QUEUES.ATS` name constant; `MediaKind.resume` + `MEDIA_CAPS.resume` (10 MB, PDF/DOC/DOCX — arch §14.3's résumé cap enforced by `POST /media/presign`/`complete` since Stage 1); `ReportEntityType.job` + `lib/reports` helper; `EmploymentType` enum; `IdempotentEventHandler` base; `withTransaction`/raw-query helpers + UUIDv7 `generateId`; the Idempotency-Key + rate-limit interceptors and `@RateLimit()` decorator; notification single-recipient arm, hourly aggregation, per-category unread counters + WS badge, offline push enqueue; keyset-cursor conventions (feed precedent); global auth/onboarding guards and the Zod/OpenAPI pipeline; ATS **inputs**: `user_skills`, `role_profiles` promoted columns + `data`, `users.headline`, published `portfolios`/`projects`.

> **Boundary rules (ESLint-enforced where applicable):**
>
> - `JobsModule` owns `companies` (stub, temporarily), `jobs`, `job_skills_required`, `job_locations`, `job_saves`, `job_hides`, `job_applications`, `job_preferences`, `candidate_resumes`. No other module touches these tables in Stage 7. Stage 8's Company module will import the **jobs barrel** (`createJob`, applicant reads) — the barrel surface is designed for that now.
> - `AtsScoringWorker` and `ResumeParseWorker` live in `src/workers/` and read/write their tables directly via Prisma — the documented worker read-model exception (identical to the fan-out worker querying `event_attendees` and the search indexer reading `posts`).
> - `JobsModule` imports **no other domain module** — media validation goes through the same media-check helper pattern the events module used; reports through `lib/reports`. (Profile data is only read by the _worker_, never by the module's request path.)
> - `src/lib/ats/` is a pure-function library (no Nest providers, no I/O) — importable by the worker and specs only.
> - **`resume-service/` is stateless and DB-less** (§0): no Postgres, no Redis, no Prisma — it receives a presigned URL and returns keywords. All persistence, retries, and idempotency stay in the Nest/BullMQ layer. It trusts only requests bearing `X-Service-Token`.

---

## 2. Workstream dependency graph

```
WS0: Pre-flight (ATS-queue audit, module-stub check, factory prep)
        │
        ▼
WS1: Schema & migrations ──► WS2: Domain events, dispatcher, queue
                                   registration & notification arms
                                      │
                    ┌─────────────────┼──────────────────────┐
                    ▼                 ▼                      ▼
        WS3: Company stub +      WS4: Preferences      (WS2 arms testable with
        jobs core (createJob      (get/put + salary     synthetic events
        barrel + validation)      validation)           immediately)
                    └────────────┬────┘
                                 ▼
                    WS5: Résumé profile, apply, saves,
                         lists & report (UNIQUE + idempotency
                         + resume_required gate)
                                 │
                    ┌────────────┴────────────┐
                    ▼                         ▼
        WS6: Discovery & filtering    WS8: Résumé parsing pipeline
             (preference feed,             (FastAPI sidecar + Groq +
             keyword matching,              ResumeParseWorker + docker)
             signals, detail,
             recommendations)
                    └────────────┬────────────┘
                                 ▼
                    WS7: ATS scoring worker (lib/ats +
                         QUEUES.ATS consumer + determinism)
                                 │
                                 ▼
                    WS9: Seed + tests + verification + exit gate
```

WS0→WS2 are sequential and block everything. WS3 and WS4 parallelize (different services, different invariants). WS5 needs WS3 (jobs exist to apply to) and defines the résumé-profile surface WS8 fills. WS6 needs WS4 (preferences drive the feed) and WS5 (viewer flags). **WS8 parallelizes with WS6** — the sidecar + worker only need WS5's `candidate_resumes` table and WS2's queue. WS7 needs WS2 (queue registered), WS5 (the producer), and WS8's stored keywords as an input (it degrades gracefully to `user_skills`-only when keywords are absent, so it can be built in parallel and tested both ways). WS9 last.

---

## WS0 — Pre-flight

No shipped-code bugs block this stage, but three audits come first, as their own commit:

### WS0.1 — ATS queue dormancy audit

`QUEUES.ATS` has existed since Stage 0 but is absent from `queue.module.ts`'s `registerQueue`, the dispatcher's constructor/`getQueue`, and every routing entry. Grep `src/` + `test/` for any reference beyond the constant itself and confirm nothing assumes the queue exists (a route to an unregistered queue would log `Queue not found for consumer` and drop the fan-out). WS2 registers it; this audit pins that no test relied on the dormant state.

### WS0.2 — Note-only checks (no code)

- `src/modules/jobs/` and `src/modules/company/` are empty (`.gitkeep`) — WS3 populates **jobs only**; the company directory stays empty until Stage 8 (the stub `companies` table is owned by the jobs module for now, §0).
- **Migration lesson (Stages 4, 5 & 6 — three times now):** when the WS1 migration is generated, diff-check it for auto-generated `DROP`s of raw-SQL objects (`search_documents.tsv`, its GIN index, `post_tags_tag_trgm_idx`). Author via `prisma migrate diff` + hand-review; `migration.test.ts` guards this — keep it green.
- The envelope's `event.*` naming (Stage 6) vs this stage's `job.*`/`application.*`/`resume.*`: no prefix collision with `mapCategory`'s existing `startsWith('event')` rule — but **add the `application.`/`job.`/`resume.` check _above_ the generic prefix rules** in `mapCategory` and verify with a unit case (WS2.3).
- **Secrets hygiene:** confirm `resume-service/.env` is covered by `.gitignore` before the service directory is created; the Groq key exchanged during planning is treated as compromised and **must be rotated** before use (§0).

### WS0.3 — Factory prep

Add the nine Stage-7 model mocks to `test/factories/prisma-mock.factory.ts` so WS3+ specs don't each hand-roll them.

**Done when:** the audit results are recorded in the WS2 commit message and the factory extension is committed.

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

**Depends on:** WS0.

### WS1.1 — Enums

```prisma
enum WorkMode {
  remote
  hybrid
  onsite

  @@map("work_mode")
}

enum JobStatus {
  draft
  active
  closed

  @@map("job_status")
}

enum JobUrgency {
  none
  hiring_urgently

  @@map("job_urgency")
}

enum SalaryPeriod {
  yearly
  monthly
  hourly

  @@map("salary_period")
}

// Stage 7 seeds `applied` only; transitions (under_review…rejected) are the
// Stage-8 recruiter pipeline. The enum ships complete so Stage 8 is additive.
enum ApplicationStatus {
  applied
  under_review
  shortlisted
  interview
  offered
  rejected

  @@map("application_status")
}

enum ResumeParseStatus {
  processing
  ready
  failed

  @@map("resume_parse_status")
}
```

`EmploymentType` is reused for `jobs.employment_type` **and gains a new value** (spec's Co-Founder job type):

```prisma
enum EmploymentType {
  // …existing values (full_time, part_time, contract, internship, freelance)…
  co_founder // Stage 7 (Jobs spec) — additive; user_experiences rows unaffected
}
```

(Migration note: `ALTER TYPE "employment_type" ADD VALUE 'co_founder'` — additive and safe on PG 16; the new value isn't referenced elsewhere in the same migration, so the same-transaction usage restriction doesn't bite.)

### WS1.2 — Models

```prisma
// ---- Stage 7: minimal company stub (dev-plan dependency note). Stage 8
// extends this table (expand/contract) and takes ownership with the full module.
model Company {
  id           String    @id @db.Uuid
  name         String    @db.VarChar(100)
  logoMediaId  String?   @map("logo_media_id") @db.Uuid // job-card logo (spec); nullable — Stage 8 owns real upload flow
  tagline      String?   @db.VarChar(160)               // job-card "name + tagline" line (spec)
  industryTags Json      @default("[]") @map("industry_tags") @db.JsonB // string[] chips ("AI","SaaS","Fintech") — display-only in V1
  createdBy    String    @map("created_by") @db.Uuid
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz()
  deletedAt    DateTime? @map("deleted_at") @db.Timestamptz()

  creator User  @relation("CompanyCreator", fields: [createdBy], references: [id])
  jobs    Job[]

  @@map("companies")
}

model Job {
  id              String         @id @db.Uuid
  companyId       String         @map("company_id") @db.Uuid
  roleTitle       String         @map("role_title") @db.VarChar(120)
  employmentType  EmploymentType @map("employment_type")
  workMode        WorkMode       @map("work_mode")
  salaryMin       Int?           @map("salary_min") // both null = "not disclosed"
  salaryMax       Int?           @map("salary_max")
  salaryCurrency  String         @default("INR") @map("salary_currency") @db.VarChar(3)
  salaryPeriod    SalaryPeriod   @default(yearly) @map("salary_period")
  visaSponsorship Boolean        @default(false) @map("visa_sponsorship")
  description     String?        @db.VarChar(10000)
  urgency         JobUrgency     @default(none)
  hiringContactId String         @map("hiring_contact_id") @db.Uuid
  status          JobStatus      @default(draft)
  postedAt        DateTime?      @map("posted_at") @db.Timestamptz() // set on activation
  createdAt       DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt       DateTime       @updatedAt @map("updated_at") @db.Timestamptz()
  deletedAt       DateTime?      @map("deleted_at") @db.Timestamptz()

  company       Company            @relation(fields: [companyId], references: [id])
  hiringContact User               @relation("JobHiringContact", fields: [hiringContactId], references: [id])
  skills        JobSkillRequired[]
  locations     JobLocation[]
  saves         JobSave[]
  hides         JobHide[]
  applications  JobApplication[]

  @@index([status, postedAt(sort: Desc)]) // arch §14.1's named index — the feed scan
  @@index([companyId])                    // Stage-8 company Jobs tab seam
  @@map("jobs")
}

model JobSkillRequired {
  jobId String @map("job_id") @db.Uuid
  skill String @db.VarChar(60) // stored lowercased (§0); ≤20 app-enforced

  job Job @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@id([jobId, skill])
  @@index([skill]) // preference-skills + résumé-keyword feed filter
  @@map("job_skills_required")
}

model JobLocation {
  jobId    String @map("job_id") @db.Uuid
  location String @db.VarChar(120) // ≤5 app-enforced

  job Job @relation(fields: [jobId], references: [id], onDelete: Cascade)

  @@id([jobId, location])
  @@map("job_locations")
}

model JobSave {
  jobId     String   @map("job_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  job  Job  @relation(fields: [jobId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([jobId, userId])
  @@index([userId]) // saved list
  @@map("job_saves")
}

// Spec's 3-dot "Hide Job" — private per-viewer exclusion from feed/recommendations (§0)
model JobHide {
  jobId     String   @map("job_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  job  Job  @relation(fields: [jobId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([jobId, userId])
  @@index([userId]) // feed-exclusion lookup
  @@map("job_hides")
}

model JobApplication {
  id                      String            @id @db.Uuid
  jobId                   String            @map("job_id") @db.Uuid
  applicantId             String            @map("applicant_id") @db.Uuid
  resumeMediaId           String            @map("resume_media_id") @db.Uuid // snapshot of the profile résumé at apply time (§0 — NOT NULL, arch deviation)
  coverLetter             String?           @map("cover_letter") @db.VarChar(2000)
  status                  ApplicationStatus @default(applied)
  matchScore              Int?              @map("match_score") // ATS worker writes; null until scored
  skillMatchScore         Int?              @map("skill_match_score")
  portfolioRelevanceScore Int?              @map("portfolio_relevance_score")
  appliedAt               DateTime          @default(now()) @map("applied_at") @db.Timestamptz()
  updatedAt               DateTime          @updatedAt @map("updated_at") @db.Timestamptz()

  job       Job  @relation(fields: [jobId], references: [id], onDelete: Cascade)
  applicant User @relation("JobApplicant", fields: [applicantId], references: [id], onDelete: Cascade)

  @@unique([jobId, applicantId])              // duplicate apply killed at the constraint
  @@index([applicantId, appliedAt(sort: Desc)]) // applied list
  @@index([jobId, matchScore(sort: Desc)])      // Stage-8 recruiter ranking seam
  @@map("job_applications")
}

model JobPreference {
  userId          String   @id @map("user_id") @db.Uuid
  role            String?  @db.VarChar(120)
  location        String?  @db.VarChar(120)
  salaryMin       Int?     @map("salary_min")
  salaryMax       Int?     @map("salary_max")
  skills          Json     @default("[]") @db.JsonB // string[], lowercased, ≤20
  workModes       Json     @default("[]") @map("work_modes") @db.JsonB // WorkMode[], applied; ≥1 enforced at save (§0 spec trio)
  markets         Json     @default("[]") @db.JsonB // stored-only in V1 (§0)
  jobTypes        Json     @default("[]") @map("job_types") @db.JsonB // EmploymentType[], applied; ≥1 enforced at save
  experience      String?  @db.VarChar(40)          // stored-only in V1 (§0)
  companySize     String?  @map("company_size") @db.VarChar(40)       // stored-only
  investmentStage String?  @map("investment_stage") @db.VarChar(40)   // stored-only
  onlyRemote      Boolean  @default(false) @map("only_remote")
  onlyResponsive  Boolean  @default(false) @map("only_responsive")
  updatedAt       DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("job_preferences")
}

// ---- Stage 7: profile résumé + LLM-extracted keywords (§0, WS5.0, WS8) ----
model CandidateResume {
  userId        String            @id @map("user_id") @db.Uuid
  resumeMediaId String            @map("resume_media_id") @db.Uuid
  status        ResumeParseStatus @default(processing)
  keywords      Json              @default("[]") @db.JsonB // string[≤10], lowercased; written by ResumeParseWorker only
  failureReason String?           @map("failure_reason") @db.VarChar(200)
  parsedAt      DateTime?         @map("parsed_at") @db.Timestamptz()
  createdAt     DateTime          @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt     DateTime          @updatedAt @map("updated_at") @db.Timestamptz()

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("candidate_resumes")
}
```

(`User` gains back-relations: `createdCompanies`, `hiringContactJobs`, `jobSaves`, `jobHides`, `jobApplications`, `jobPreference`, `candidateResume`.)

### WS1.3 — Migration + appended raw SQL

1. Author via `prisma migrate diff` → `prisma/migrations/…_stage7_jobs/` — then **hand-review** per WS0.2 (no FTS/trgm drops).
2. Append raw SQL:

```sql
-- Validation invariants the schema language can't express (arch §14.5)
ALTER TABLE "jobs" ADD CONSTRAINT chk_job_salary_nonneg
  CHECK (("salary_min" IS NULL OR "salary_min" >= 0) AND ("salary_max" IS NULL OR "salary_max" >= 0));
ALTER TABLE "jobs" ADD CONSTRAINT chk_job_salary_order
  CHECK ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max");
ALTER TABLE "job_preferences" ADD CONSTRAINT chk_jobpref_salary_nonneg
  CHECK (("salary_min" IS NULL OR "salary_min" >= 0) AND ("salary_max" IS NULL OR "salary_max" >= 0));
ALTER TABLE "job_preferences" ADD CONSTRAINT chk_jobpref_salary_order
  CHECK ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max");
ALTER TABLE "job_applications" ADD CONSTRAINT chk_application_scores
  CHECK (("match_score" IS NULL OR "match_score" BETWEEN 0 AND 100)
     AND ("skill_match_score" IS NULL OR "skill_match_score" BETWEEN 0 AND 100)
     AND ("portfolio_relevance_score" IS NULL OR "portfolio_relevance_score" BETWEEN 0 AND 100));
```

**Done when:** `npx prisma migrate deploy` applies on fresh testcontainers Postgres **and** the local dev DB; `migration.test.ts` extended to assert the five CHECKs, the `(job_id, applicant_id)` unique, the NOT NULL on `job_applications.resume_media_id`, the `(status, posted_at)` index, the `job_hides` PK, and the `co_founder` value in `employment_type` — and re-assert the Stage-3 FTS guard.

---

## WS2 — Domain events, dispatcher, queues & worker arms

**Depends on:** WS1.

### WS2.1 — Extend `DomainEventType` (`src/lib/domain/events/event-envelope.ts`)

```ts
  // Stage 7: Jobs & ATS
  // application.submitted payload: { applicationId, jobId (== entity_id),
  //   roleTitle, companyId, companyName, applicantId,
  //   targetUserId (hiring contact — single-recipient notification arm) }.
  //   entity_type='job' so hourly aggregation collapses "N people applied".
  // job.published payload: { jobId, companyId, roleTitle } — routed [] until
  //   Stage 8 wires notifications/search/company-analytics to it.
  | 'application.submitted'
  | 'job.published'
  | 'job.saved'    // routed [] — private bookmark (no counter, no notify)
  | 'job.reported' // routed [] — moderation reads the reports table
  // Stage 7: résumé pipeline (WS8). resume.uploaded payload: { userId (== entity_id),
  //   resumeMediaId } — the RESUME_PARSE worker presigns + calls the sidecar.
  // resume.parsed payload: { userId, keywordCount }; resume.parse_failed
  //   payload: { userId, reason }. Both routed [] (client polls GET /jobs/resume).
  | 'resume.uploaded'
  | 'resume.parsed'
  | 'resume.parse_failed'
```

### WS2.2 — Dispatcher & queue registration

- `queues.ts`: add `RESUME_PARSE: 'resume-parse'`.
- `queue.module.ts`: add `{ name: QUEUES.ATS }` + `{ name: QUEUES.RESUME_PARSE }` to `registerQueue`; provide `AtsScoringWorker` (WS7) + `ResumeParseWorker` (WS8.2).
- `dispatcher.worker.ts`: inject `@InjectQueue(QUEUES.ATS)` + `@InjectQueue(QUEUES.RESUME_PARSE)` + their `getQueue` cases (the first stage to light up the reserved ATS queue), then routes:

```ts
// Stage 7: Jobs & ATS
['application.submitted', [QUEUES.ATS, QUEUES.NOTIFICATIONS]],
['job.published',         []], // Stage 8: notifications + search + company analytics
['job.saved',             []], // private bookmark (§0)
['job.reported',          []], // moderation reads the reports table (MVP)
['resume.uploaded',       [QUEUES.RESUME_PARSE]],
['resume.parsed',         []], // client polls; optional notification is Appendix C #12
['resume.parse_failed',   []],
```

(No activity-log routes — the §0 privacy deviation.)

### WS2.3 — Notification arm (`notification-fan-out.worker.ts`)

- Add `application.submitted` to the single-recipient `payload.targetUserId` switch (the self-apply guard is generic — an applicant who is their own hiring contact isn't notified).
- `displayTextFor`: `application.submitted` → `'applied to your job'` (aggregation appends "and N others" client-side).
- `mapCategory`: explicit `application.`/`job.`/`resume.` prefix check → `'activities'`, placed **above** the generic prefix rules (WS0.2 note).

**Done when:** `event-bus.test.ts` extended — a synthetic `application.submitted` lands on **both** the ATS and NOTIFICATIONS queues (proving registration + routing); a synthetic `resume.uploaded` lands on RESUME_PARSE; the hiring contact receives an `activities`-category notification and the unread counter bumps; redelivery of the same `event_id` is idempotent; two applicants on one job aggregate into one row (`entity_id` = job); `job.saved` dispatches to nothing without warning logs.

---

## WS3 — Company stub & jobs core (`jobs.service.ts`)

**Depends on:** WS1, WS2. Parallel with WS4.

### WS3.1 — Module skeleton

```
src/modules/jobs/
  jobs.module.ts
  jobs.controller.ts          // full seeker REST surface
  jobs.service.ts             // createJob (barrel), report
  preferences.service.ts      // get/put preferences (WS4)
  resume.service.ts           // candidate résumé upsert + status (WS5.0)
  applications.service.ts     // apply + applied list (WS5)
  discovery.service.ts        // feed, detail, save/hide toggles, saved list, signals (WS5.2/5.4, WS6)
  schemas/job.schema.ts       // Zod: list-query/detail/apply/preferences/resume/report DTOs
  index.ts                    // barrel: JobsModule + JobsService (Stage-8 edge)
```

All routes behind the global guards (auth + onboarding). Imports: `lib/reports`, the media-validation helper, `EventDispatcher`. **No domain-module imports** (§1 boundary rules).

### WS3.2 — `createJob(input)` — barrel-only, no controller route

Validation (Zod schema shared with the future Stage-8 endpoint): `companyId` (exists + not deleted), `roleTitle` 1–120 trimmed, `employmentType`, `workMode`, salary block (non-negative; `min ≤ max` when both present — 422 `salary_range_invalid`; both-null allowed = not disclosed), `salaryCurrency` 3-char uppercase, `salaryPeriod`, `visaSponsorship`, `description?` ≤10 000, `urgency`, `hiringContactId` (existing, non-deleted user), `skills` **1–20** lowercased deduped (§0), `locations?` ≤5 deduped, `status: 'draft' | 'active'`.

Flow: one `withTransaction` — job row (UUIDv7) + skills + locations; `status='active'` ⇒ `postedAt = now()`. Post-commit (active only): emit `job.published` (routed `[]`, Stage-8 seam). Consumers today: `prisma/seed.ts` and integration tests; Stage 8's `POST /companies/:id/jobs` calls this method through the barrel.

_(No edit/close/delete surface in Stage 7 — those are recruiter operations, Stage 8. Tests needing a closed job write `status='closed'` directly via Prisma.)_

### WS3.3 — Report (`POST /api/v1/jobs/:id/report`)

Visible-job-gated (active or closed, not draft/deleted, company live); `lib/reports.fileReport` (`entityType='job'`, `communityId=null`); duplicate ⇒ success + `warning` (the established idempotent-report contract); emits `job.reported`. Standard rate limit via `@RateLimit()` (same values as post/event report).

**Done when:** `createJob` round-trips every field; salary matrix (negative / min>max / both-null) behaves at Zod **and** the DB CHECK rejects a raw bypass; 0 skills and 21 skills both 422; draft job has `postedAt=null`; active create emits exactly one `job.published`; report is idempotent per reporter and lands `communityId=null`.

---

## WS4 — Preferences (`preferences.service.ts`)

**Depends on:** WS1. Parallel with WS3.

### WS4.1 — `PUT /api/v1/jobs/preferences` + `GET /api/v1/jobs/preferences`

- PUT upserts the viewer's single `job_preferences` row (userId PK). Zod — **the spec's required trio first** (§0 empty-state gate): `role` **required** non-empty ≤120 ("cannot be left empty"), `workModes` **required** `WorkMode[]` ≥1 deduped, `jobTypes` **required** ⊆ `EmploymentType` values ≥1 (spec picker shows Full-time/Contract/Internship/Freelancer/Co-Founder) — any of the three missing/empty ⇒ `422 preferences_incomplete`. Optional dimensions: `location?` ≤120, salary block (same refine as jobs — 422 `salary_range_invalid` on `min>max`, dev-plan requirement "blocked at preference-save"), `skills?` `string[]` ≤20 (lowercased + deduped at write), `markets?` ≤10, `onlyRemote?`, `onlyResponsive?` booleans, and the stored-only trio now pinned to the **spec's option lists**: `experience?` ∈ `fresher | 1-2 | 3-5 | 6-10 | 15+`, `companySize?` ∈ `1-10 | 11-50 | 51-200 | 201-500 | 501-1000 | 1001-5000 | 5000+`, `investmentStage?` ∈ `seed | series_a | series_b | growth | ipo | acquired`.
- PUT is a full-replace of provided fields (PATCH-like merge invites ghost filters); response = the stored row. GET returns it plus `preferencesSet: boolean` (row exists) — `false`/no row is the client's Empty-state ("what kind of jobs do you want to see") routing signal; the all-defaults shape is the first-run state.
- No domain event (preferences are private config; nothing consumes them asynchronously).

**Done when:** upsert round-trips; missing `role`, empty `workModes`, or empty `jobTypes` each 422 `preferences_incomplete`; `min>max` 422 at Zod and CHECK-rejected on raw bypass; skills come back lowercased/deduped; `jobTypes: ['ceo']` 422; `jobTypes: ['co_founder']` accepted; `experience: 'senior'` (off-list) 422; a second PUT replaces rather than merges; GET flips `preferencesSet` after first save.

---

## WS5 — Résumé profile, apply, saves & lists

**Depends on:** WS3 (jobs exist). The invariant-heavy heart of the stage.

### WS5.0 — Candidate résumé endpoints (`resume.service.ts`)

- **`PUT /api/v1/jobs/resume`** `{ resumeMediaId }` — standard media check (owner = viewer, `kind='resume'`, `status='ready'`; 422 otherwise). Upserts `candidate_resumes`: sets the media id, `status='processing'`, **clears `keywords`/`failureReason`/`parsedAt`** (a replaced résumé's old keywords must never linger). Post-commit: emit `resume.uploaded` → the WS8 pipeline. Replacing the résumé re-runs the whole parse. `@RateLimit()` (an LLM call rides every upload — keep the limit tight, e.g. the report-endpoint tier).
- **`GET /api/v1/jobs/resume`** — the viewer's résumé profile: `{ uploaded: boolean, resumeMediaId?, fileUrl? (short-lived download presign — résumés are private, never a public CDN URL), status?, keywords?, failureReason?, parsedAt? }`. `uploaded: false` is the client's "Please upload your resume" state; `status='failed'` is its "we couldn't read this — try a different PDF" state.
- No DELETE in V1 — replacing is the only mutation (an account-deletion purge already rides the Stage-2 machinery; Appendix C #11 covers explicit removal).

### WS5.1 — Apply (`POST /api/v1/jobs/:id/apply`)

Zod: `coverLetter?` ≤2000 trimmed. _(No `resumeMediaId` — §0: the profile résumé is snapshotted, not chosen per-apply.)_

Flow:

1. Load job (+ company): missing/deleted/draft ⇒ 404; company deleted ⇒ 404; `status='closed'` ⇒ 409 `job_closed`.
2. Load the viewer's `candidate_resumes` row: **missing ⇒ `422 resume_required`** (the "please upload your resume" gate — §0). `processing`/`failed` parse status does **not** block (the file exists; keywords only enrich matching).
3. Insert `job_applications` row (UUIDv7, `status='applied'`, `resumeMediaId` = the profile résumé's media id — the immutable snapshot, scores null). Unique-violation (P2002) ⇒ **409 `already_applied`** (§0 — a retry with the same Idempotency-Key never reaches here; the interceptor replays the cached 201).
4. Post-commit: emit `application.submitted` (payload per WS2.1; `targetUserId` = job.hiringContactId ?? company.createdBy).
5. Response: the application summary (id, status, appliedAt, resumeMediaId).

`@RateLimit()` on apply (dev-plan §C5: rate limits on mutation-heavy endpoints; also absorbs §14.5's "debounced apply").

### WS5.2 — Save toggle (`POST /api/v1/jobs/:id/save`)

Toggle on `job_saves` (create/delete; response `{ saved: boolean }`) — the events-save/post-save precedent, absorbing §14.5's "debounced save". Allowed for any seeker-visible job (active **or closed** — a closed saved job stays in the list rendering "Closed", §0). No résumé required to _save_. Emits `job.saved` on save-on only (routed `[]`).

### WS5.3 — Lists

- `GET /api/v1/jobs/saved?cursor=` — viewer's saves, keyset on `(job_saves.created_at, job_id) DESC`, hydrated as job cards (WS6.4 DTO); deleted-job/company rows filtered out; closed jobs kept with `status:'closed'`.
- `GET /api/v1/jobs/applied?cursor=` — viewer's applications, keyset on `(applied_at, id) DESC`, job card + `application: { id, status, appliedAt }`. **Informational only**: no withdraw, no re-apply (the unique constraint is the enforcement). **Application history is never dropped**: a soft-deleted job (or deleted company) stays in the list as a tombstone card (`removed: true`, hydrated from the soft-deleted row; client renders "Position closed" — spec: "Applied job removed → Keep in history"), unlike the saved list which drops it. The seeker's own ATS scores are **not** exposed (recruiter-facing data, Stage 8 — Appendix C #6).

### WS5.4 — Hide toggle (`POST /api/v1/jobs/:id/hide`)

Toggle on `job_hides` (create/delete; response `{ hidden: boolean }`) — same shape and race-safety as the save toggle (WS5.2). The spec's 3-dot "Hide Job". Hidden jobs are excluded from the viewer's feed **and** recommendations (WS6.2) but stay reachable in detail by direct link, and saved/applied lists are unaffected (hiding is a discovery mute, not an unsave). No résumé requirement, no domain event (§0). _(Share Job is a client-side deep link — no backend surface.)_

**Done when:** apply without an uploaded résumé 422 `resume_required`, and succeeds immediately after `PUT /jobs/resume` even while `status='processing'`; the application row snapshots the media id and a subsequent résumé replacement doesn't alter it; duplicate apply 409 while an Idempotency-Key retry replays 201; apply-to-closed 409, to-draft 404, to-deleted-company 404; wrong-kind média (e.g. `avatar`) or unowned media 422 at `PUT /jobs/resume`; save toggles on/off idempotently under double-tap (`Promise.all` race → one row); hide toggles the same way and hiding never touches saves/applications; saved/applied lists paginate stably and keep closed jobs — saved drops soft-deleted jobs while applied keeps them as `removed: true` tombstones.

---

## WS6 — Discovery & filtering (`discovery.service.ts`)

**Depends on:** WS4 (preferences), WS5 (viewer flags + résumé state). Parallel with WS8.

### WS6.1 — Base visibility (every seeker read)

Raw-SQL predicate (composable, the `postVisibilityPredicate` pattern): `j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'` — detail relaxes to `status IN ('active','closed')` (§0 closed-job readability); saved/applied lists relax the same way.

### WS6.2 — `GET /api/v1/jobs?cursor=&limit=` — the preference-filtered feed

The viewer's stored preferences **and résumé keywords** are loaded per call and compiled into the WHERE (no query params in V1 — preferences _are_ the filter config, per arch §14.1; the PDF mockups confirm Jobs is its own bottom-nav tab, separate from Work). Every feed/recommendation query also excludes the viewer's hidden jobs (`NOT EXISTS job_hides` — WS5.4):

- **Strict toggles:** `only_remote` ⇒ `j.work_mode='remote'`; `only_responsive` ⇒ the responsiveness_v0 predicate (`EXISTS hiring contact with last_active_at >= now()−7d` — §0, D3 #5).
- **Soft dimensions — ANDed across provided dimensions, lenient within each:**
  - `role` ⇒ `j.role_title ILIKE '%'||pref.role||'%'`
  - `location` ⇒ `EXISTS (job_locations WHERE location ILIKE '%'||pref.location||'%')` **OR** `j.work_mode='remote'` (a remote job matches any location preference)
  - salary ⇒ ranges overlap, treating job both-null (not disclosed) as a match (never hide undisclosed-salary jobs)
  - `skills` ⇒ `EXISTS (job_skills_required WHERE skill = ANY(pref.skills ∪ resume_keywords))` (≥1 overlap; all sides lowercased — the résumé acts as an auto-filled skills preference, §0)
  - `workModes` ⇒ `j.work_mode = ANY(pref.work_modes)` (the spec's On site/Hybrid/Remote multi-select; when `only_remote` is also on, the strict toggle wins — spec's "toggle filters conflict → prioritize strict filters")
  - `jobTypes` ⇒ `j.employment_type = ANY(pref.job_types)` (incl. `co_founder`)
  - `markets`/`experience`/`companySize`/`investmentStage` ⇒ **not applied** in V1 (§0; no job/company-side data until Stage 8)
- No preferences row / all dimensions empty **and no résumé keywords** ⇒ unfiltered recency feed.
- Order: `posted_at DESC, id DESC`, keyset cursor (the feed-home encoding).
- **Response envelope** carries `viewer.resumeUploaded` + `viewer.resumeStatus` + `viewer.preferencesSet` so the Jobs tab can route Empty-state vs Discover and render the "Please upload your resume" banner without a second call.
- **No-match → recommendations:** page 1, zero rows, ≥1 dimension applied ⇒ `{ items: [], recommendations }` — 10 active jobs ignoring all preference dimensions and toggles, **ranked by résumé-keyword overlap count (`COUNT(matching skills) DESC, posted_at DESC`) when keywords exist**, else most recent (§0).

### WS6.3 — Detail (`GET /api/v1/jobs/:id`)

Full assembly for active **or closed** (draft/deleted/deleted-company ⇒ 404): all job fields, `skills[]`, `locations[]`, `company: { id, name, logoUrl, tagline, industryTags }` (the stub's card fields; Stage 8 enriches further), salary block (client renders "Not disclosed" when both null), `signals: { recruiterActive, hiringUrgently, screeningStarted }` (§0 derivations), `warnings: { recruiterInactive, expired }` (§0 read-time flags), `viewer: { isSaved, isHidden, hasApplied, applicationStatus?, resumeUploaded, matchedKeywords: string[] }` (the intersection of this job's skills with the viewer's résumé keywords — the "matches your resume" chips), `status`, and **`hiringContact: { userId, name, avatarUrl, headline } | null`** — the spec's recruiter card (§0; Connect (+) and view-profile ride the existing connections/profile surfaces client-side; `null` when the contact is missing or deleted, and the client hides the section).

### WS6.4 — The job-card DTO

One shape shared by feed, recommendations, saved, applied: `{ jobId, roleTitle, company: {id, name, logoUrl, tagline, industryTags}, workMode, employmentType, locations, salary summary, urgency, postedAt (client renders "1 day ago" etc.), status, removed (applied-list tombstone flag, §0), signals, viewer: {isSaved, hasApplied, matchedKeywords} }` — the spec's "grouped by company" Discover presentation is a client-side concern (recency keyset already clusters a company's simultaneous posts; no backend grouping) — defined once in the module (no cross-module consumer in Stage 7; if Stage 8's company Jobs tab wants it, it lifts to `src/lib/jobs/` then).

**Done when:** each preference dimension provably filters over a seeded matrix (incl. remote-matches-any-location, undisclosed-salary passes salary filters, lowercase skill matching, résumé keywords matching with **no** explicit skills preference set, work-mode multi-select incl. the strict-toggle-wins conflict case); dimensions AND together; both toggles enforce strictly; no-preferences-no-keywords returns everything by recency; a hidden job is absent from feed **and** recommendations but still readable in detail (`viewer.isHidden=true`) and present in saved/applied; cursor stable under concurrent job inserts; recommendations trigger on filtered-empty page 1 only and rank by keyword overlap for a seeded keyword-holder; `matchedKeywords` correct per job; closed job readable in detail with `viewer.hasApplied` correct but absent from the feed; the detail's `hiringContact` card populates and turns `null` for a deleted contact; envelope `viewer.preferencesSet` flips with the preferences row; signals and warnings flip on seeded boundary fixtures (7d/30d/90d).

---

## WS7 — ATS scoring worker (`src/lib/ats/` + `src/workers/ats-scoring.worker.ts`)

**Depends on:** WS2 (queue registered), WS5 (producer). Keywords (WS8) are an input but the scorer degrades gracefully without them.

### WS7.1 — Pure scorer (`src/lib/ats/scoring.ts`)

```ts
export const ATS_WEIGHTS = { skill: 0.5, roleFit: 0.3, portfolio: 0.2 } as const; // product review pending (Appendix C #1)

export interface AtsJobInput {
  requiredSkills: string[];
  roleTitle: string;
}
export interface AtsSeekerInput {
  skills: string[]; // user_skills
  resumeKeywords: string[]; // candidate_resumes.keywords ([] when absent/failed)
  headline: string | null;
  roleProfiles: {
    jobTitle?: string;
    primarySkill?: string;
    industry?: string;
    experienceLevel?: string;
  }[]; // promoted columns + data.job_title
  portfolios: {
    title: string;
    shortDescription: string | null;
    workType: string;
    projectCategory: string | null;
  }[]; // published only
}
export interface AtsScores {
  matchScore: number;
  skillMatchScore: number;
  portfolioRelevanceScore: number;
}

export function scoreApplication(job: AtsJobInput, seeker: AtsSeekerInput): AtsScores;
```

Implementation per §0's formula v0: normalize (lowercase, trim, tokenize on non-alphanumerics, drop tokens < 3 chars); `skillMatchScore` = set-overlap ratio of `(skills ∪ resumeKeywords)` against required skills × 100; `portfolioRelevanceScore` = job-token coverage by portfolio text × 100 (no portfolios ⇒ 0); internal `roleFit` = job role-title token coverage by role-profile/headline tokens × 100; `matchScore` = weighted blend, `Math.round`, clamp 0–100. **No I/O, no Date, no randomness** — same inputs, same integers, forever (the D2 determinism requirement, unit-proven with golden fixtures). LLM nondeterminism can't leak in: `resumeKeywords` is stored data captured once at parse time (§0).

### WS7.2 — Worker shell

`AtsScoringWorker` — `@Processor(QUEUES.ATS)`, extends `IdempotentEventHandler` (consumer name `ats-scoring`), handles `application.submitted`:

1. Load the application (by `payload.applicationId`); gone (P2025/null) ⇒ log + return (application deleted between emit and consume — nothing to score).
2. Load inputs: job + `job_skills_required`; applicant's `user_skills`, `candidate_resumes.keywords`, `headline`, `role_profiles`, published portfolios (+ project category) — direct Prisma reads per the §1 worker exception.
3. `scoreApplication(...)` → single `UPDATE job_applications SET match_score, skill_match_score, portfolio_relevance_score`.

Idempotent twice over: the base dedupes on `event_id`; the UPDATE is deterministic so even a forced re-run writes identical values. Registered as a provider in `queue.module.ts` (WS2.2).

**Done when:** golden-fixture spec pins exact scores (incl. edges: zero skill overlap ⇒ 0; keywords-only seeker (no `user_skills`) scores identically to the same set as `user_skills`; full overlap + full role fit + no portfolio ⇒ the blend's exact value; empty seeker profile ⇒ all-0/low floor); the worker spec covers missing-application no-op and the UPDATE shape; an integration apply through the **real bus** ends with non-null scores on the row; redelivery of the same event changes nothing; two applicants with identical profiles get identical scores (determinism at the system level).

---

## WS8 — Résumé parsing pipeline (`resume-service/` + `ResumeParseWorker`)

**Depends on:** WS1 (`candidate_resumes`), WS2 (RESUME_PARSE queue), WS5.0 (the producer). Parallel with WS6/WS7.

The end-to-end flow this workstream builds:

```
PUT /jobs/resume (Nest)                         resume-service (FastAPI :8000)
  ├─ media check → upsert candidate_resumes       │
  │   (status=processing, keywords=[])            │
  └─ emit resume.uploaded ──► dispatcher ──►      │
       RESUME_PARSE queue ──► ResumeParseWorker   │
             ├─ presignDownload(media key, 5 min) │
             ├─ POST /v1/resume/parse ───────────►│  X-Service-Token check
             │   { file_url, content_type }       ├─ download (≤10 MB re-check)
             │                                    ├─ pypdf / python-docx → text
             │                                    ├─ truncate → Groq (json mode, temp 0)
             │                                    ├─ pydantic-validate {keywords}
             │◄── { keywords: [10 strings] } ─────┘
             ├─ normalize (lowercase/trim/dedupe)
             ├─ UPDATE candidate_resumes: keywords, status=ready, parsed_at
             └─ emit resume.parsed
        (any terminal failure ⇒ status=failed + failure_reason + resume.parse_failed)
```

### WS8.1 — Storage: download presign (`src/lib/storage/`)

Add `presignDownload(key: string, ttlSeconds = 300)` beside the existing upload presign (same S3 client, `GetObjectCommand`). Used by the worker (handing the file to the sidecar without proxying bytes through Nest — the "bytes never transit the API server" rule extended to service-to-service) and by `GET /jobs/resume`'s `fileUrl`. Résumés are **never** served from the public CDN path.

### WS8.2 — `ResumeParseWorker` (`src/workers/resume-parse.worker.ts`)

`@Processor(QUEUES.RESUME_PARSE)`, extends `IdempotentEventHandler` (consumer `resume-parse`), handles `resume.uploaded`:

1. Load `candidate_resumes` for `payload.userId`; row gone or `resume_media_id ≠ payload.resumeMediaId` ⇒ log + return (a newer upload superseded this event — **last-write-wins guard**, no stale keywords).
2. Load the media asset → `presignDownload(storageKey, 300)`.
3. `fetch(RESUME_SERVICE_URL + '/v1/resume/parse', { method: 'POST', headers: { 'X-Service-Token': RESUME_SERVICE_TOKEN }, body: { file_url, content_type }, signal: AbortSignal.timeout(30_000) })` — Node 22 global fetch, no new dependency.
4. `200` ⇒ re-validate + normalize keywords Nest-side (lowercase/trim/dedupe/≤10 — never trust another service's output blindly), then `UPDATE candidate_resumes SET keywords, status='ready', parsed_at=now() WHERE user_id=? AND resume_media_id=?` (the WHERE repeats the supersession guard) + emit `resume.parsed`.
5. `422` from the sidecar (unreadable/unsupported/too-little-text) ⇒ **terminal**: `status='failed'`, `failure_reason` from the response, emit `resume.parse_failed` — no retry (the file won't get more readable).
6. Network error / timeout / `5xx` / Groq-side failure ⇒ **throw** → BullMQ retry (queue default: 3 attempts, exponential backoff); attempts exhausted ⇒ the failed-job handler writes `status='failed'`, `failure_reason='service_unavailable'`.

### WS8.3 — The FastAPI service (`resume-service/`)

```
resume-service/
  app/
    main.py          # FastAPI app: POST /v1/resume/parse, GET /health, token middleware
    config.py        # pydantic-settings: GROQ_API_KEY, SERVICE_TOKEN, GROQ_MODEL, MAX_FILE_MB, PORT
    extractor.py     # bytes → text: pypdf (PDF), python-docx (DOCX); .doc → unsupported
    keywords.py      # Groq call + prompt + JSON validation ladder
    schemas.py       # pydantic request/response models
  tests/
    test_extractor.py  test_keywords.py   # pytest; Groq mocked, fixture PDFs
  requirements.txt   # fastapi, uvicorn[standard], groq, pypdf, python-docx, httpx, pydantic-settings
  .env               # gitignored — GROQ_API_KEY (⚠ rotate the planning-chat key), SERVICE_TOKEN, GROQ_MODEL=llama-3.1-8b-instant
  .env.example       # same keys, no values
  Dockerfile         # python:3.12-slim, non-root, uvicorn app.main:app --port 8000
  README.md          # run: uvicorn app.main:app --reload --env-file .env
```

**`POST /v1/resume/parse`** — request `{ file_url: HttpUrl, content_type: str }`, header `X-Service-Token` (constant-time compare; 401 otherwise):

1. Download via httpx (30 s timeout, streamed, hard-stop at `MAX_FILE_MB=10` — re-checking the media cap, never trusting the caller).
2. Extract text: `application/pdf` → pypdf page-by-page; DOCX → python-docx paragraphs; legacy `.doc` or anything else → `422 {reason: 'unsupported_format'}` (Appendix C #10). Empty/near-empty text (< 200 chars — scanned-image PDFs) → `422 {reason: 'no_extractable_text'}`.
3. Truncate text to the first ~8 000 characters (an 8B model doesn't need page 6 of references; keeps cost + latency flat).
4. Call Groq (WS8.4). Return `200 { keywords: [...], model: str }`.

**`GET /health`** — liveness for compose/ECS (no token; returns config sanity, never secrets).

The service is **stateless** (§1 boundary rules): no DB, no Redis, no disk writes beyond temp memory. Horizontal scaling and provider swaps are free.

### WS8.4 — The Groq call (`keywords.py`)

```python
completion = client.chat.completions.create(
    model=settings.groq_model,           # llama-3.1-8b-instant
    temperature=0,
    response_format={"type": "json_object"},
    messages=[
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"RESUME TEXT:\n---\n{text}\n---"},
    ],
)
```

`SYSTEM_PROMPT` (checked in, versioned — treat prompt edits like code):

> You are a resume keyword extraction engine for a job-matching platform. From the resume text you are given, extract **exactly 10 keywords** that best represent the candidate for matching against job requirements. Prioritize, in order: (1) concrete technical skills, tools and technologies; (2) the candidate's role/title domain; (3) certifications; (4) industry domains. Rules: each keyword is 1–3 words; lowercase; no duplicates or near-duplicates; no soft skills ("team player"), no company names, no personal data (names, emails, phone numbers, addresses), no full sentences. Respond with **only** a JSON object in exactly this shape, with no other text: `{"keywords": ["...", "...", "...", "...", "...", "...", "...", "...", "...", "..."]}`

**Validation ladder** (the "json check"): parse the response as JSON → pydantic model (`keywords: list[str]`) → normalize (lowercase, trim, drop empties/>60 chars, dedupe). If parsing fails **or** fewer than 3 keywords survive → retry the Groq call **once** with an appended corrective user message ("Your previous response was invalid. Respond with only the JSON object."). Still invalid → `502 {reason: 'llm_invalid_output'}` (the worker's retry/backoff takes it from there). More than 10 survive → truncate to the first 10; 3–9 → accept as-is (a thin résumé genuinely has fewer; the "exactly 10" prompt maximizes yield, the acceptance band keeps the pipeline robust).

### WS8.5 — Wiring: env, compose, CI

- **Nest config** (`config.schema.ts` + root `.env.example`): `RESUME_SERVICE_URL` (local default `http://localhost:8000`), `RESUME_SERVICE_TOKEN` (same value as the sidecar's `SERVICE_TOKEN` — generate per environment, e.g. `openssl rand -hex 32`). Zod-required so a misconfigured deploy fails at boot, not at first parse.
- **Compose** (`infra/docker/docker-compose.yml`): add

```yaml
resume-service:
  build: ../../resume-service
  ports:
    - '8000:8000'
  env_file: ../../resume-service/.env
  healthcheck:
    test: ['CMD', 'curl', '-f', 'http://localhost:8000/health']
```

(The API runs via `npm run dev` on the host in local dev, so the port mapping keeps `localhost:8000` working; when the API itself is containerized — CI/prod — it addresses `http://resume-service:8000` on the compose/ECS network and the port mapping can drop.)

- **CI** (`pr.yml`): new job — set up Python 3.12, `pip install -r resume-service/requirements.txt`, `pytest resume-service/tests` (Groq mocked — CI never calls the real API), `docker build resume-service/`. Node-side integration tests do **not** require the Python service (next section).
- **Prod (Terraform, hardening-stage concern — Stage 10 after the 2026-07-11 renumbering — noted now):** the sidecar deploys as a second ECS service, private subnet, no public LB — only the API's security group may reach :8000.

**Done when:** `docker compose up` brings up the sidecar healthy; a real PDF through `PUT /jobs/resume` on a dev machine (real Groq key) lands 10 keywords in `candidate_resumes` within seconds; a scanned-image PDF ends `status='failed'` / `no_extractable_text`; killing the sidecar mid-parse leaves the row `processing`, BullMQ retries, and it completes when the sidecar returns (or fails terminally after 3 attempts); re-uploading mid-parse never lets the older parse overwrite the newer row (supersession guard proven); pytest green with Groq mocked; no secret appears in any committed file.

---

## WS9 — Seed, tests, verification & exit gate

**Depends on:** all prior.

### WS9.1 — Seed additions (`prisma/seed.ts`) — the §C4 "demo company + jobs + applicants" bullet

Idempotent upserts on the existing user graph: **companies** — "Hatch Demo Labs" (live, with tagline + `industry_tags: ["AI","SaaS"]` + a seeded logo media row — the spec's job-card chrome) + "Sunset Ventures" (soft-deleted — the hidden-jobs demo); **jobs** under Demo Labs spanning the filter matrix — an `active` remote full-time "Backend Engineer" (`hiring_urgently`, salary 20–30 LPA, skills matching seeded users), an `active` hybrid internship (salary undisclosed), an `active` onsite contract role (hiring contact with stale `last_active_at` — the recruiter-inactive + non-responsive demo), an `active` `co_founder` role (the new employment type end-to-end), an expired-warning job (`posted_at` = now − 100d), a `closed` job, a `draft` job, plus one `active` job under the deleted company (must never surface); a **job hide** by the primary demo user on one active job (the feed-exclusion demo); **candidate résumés** — `candidate_resumes` rows for the demo seekers with `status='ready'` and hand-authored keyword sets that overlap the seeded jobs (seed **never calls Groq** — keywords are fixture data; one row seeded `status='failed'` for the retry-UX demo); **applications** from seeded users (scored via `scoreApplication` at seed time so the demo data matches worker output — every one snapshotting its seeder's résumé media); **saves** spread across users; a `job_preferences` row for the primary demo user that matches the Backend Engineer job (complete with the required trio — role, `work_modes`, `job_types`); one pending job report.

### WS9.2 — Unit tests (`*.spec.ts` colocated; `pytest` in the sidecar)

- `jobs.service.spec.ts` — createJob validation matrix (salary variants, 0/21 skills, 6 locations, bad company, draft-vs-active `postedAt` + `job.published` emission), report idempotency.
- `preferences.service.spec.ts` — upsert/replace semantics, the required-trio gate (`preferences_incomplete` matrix), salary refine, normalization, jobTypes enum guard (incl. `co_founder` accepted), pinned option-list guards (experience/companySize/investmentStage), `preferencesSet` derivation.
- `resume.service.spec.ts` — media-check matrix (kind/owner/status), upsert clears keywords + resets status, `resume.uploaded` emission, GET shapes for absent/processing/ready/failed.
- `applications.service.spec.ts` — apply guard matrix (no-résumé 422, closed/draft/deleted/deleted-company), snapshot semantics (replacement doesn't mutate), duplicate → 409, payload shape of the emitted event, applied-list tombstone hydration (`removed: true` for a soft-deleted job), hide-toggle semantics (create/delete, no effect on saves/applications).
- `discovery.service.spec.ts` — per-dimension SQL matrix (incl. remote-matches-location, undisclosed-salary pass, keywords-∪-skills matching, keywords-only matching, work-mode multi-select + strict-toggle-wins conflict), hidden-job exclusion from feed/recommendations, toggles, keyword-ranked recommendations, `matchedKeywords` derivation, hiring-contact card shape (populated/`null`), signals + warnings boundary derivations (6d59m vs 7d, 89d vs 91d).
- `lib/ats/scoring.spec.ts` — golden fixtures (§WS7 list incl. the keywords-equivalence case) + normalization edge cases + weight-sum sanity.
- Worker specs (extend/new): fan-out `application.submitted` arm + `mapCategory` precedence + aggregation-on-job; `ats-scoring.worker.spec.ts` per WS7; `resume-parse.worker.spec.ts` — mocked `fetch`: success path writes keywords + emits `resume.parsed`, 422 ⇒ terminal failed (no retry), 5xx ⇒ throws (retry), supersession guard (row's media id changed ⇒ no-op), Nest-side re-normalization of sloppy sidecar output.
- **`resume-service/tests/`** (pytest, Groq client mocked) — `test_extractor.py`: fixture PDF → text, fixture DOCX → text, `.doc` → unsupported, image-only PDF → no_extractable_text, 11 MB stream → rejected; `test_keywords.py`: valid JSON path, malformed-then-valid retry path, twice-malformed → llm_invalid_output, >10 truncation, <3 rejection, normalization (case/dupes/PII-looking tokens length-capped), token middleware 401.

### WS9.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- `jobs.test.ts` (new) — the seeker loop end-to-end: seed company/jobs → incomplete preferences PUT ⇒ 422 `preferences_incomplete` → apply **without** a résumé ⇒ 422 `resume_required` → `PUT /jobs/resume` → apply succeeds → set preferences (full trio) → `GET /jobs` returns the matching job only (`viewer.preferencesSet=true`) → save (toggle + list) → hide a job → it vanishes from feed/recommendations but stays in detail/saved → `409` on second apply / replay on same Idempotency-Key → **scores appear on the application via the real bus, and a redelivered event leaves them unchanged** → hiring contact's notification row exists in `activities` → detail carries the hiring-contact card → apply-to-closed 409 → deleted-company job absent everywhere **except the applied-list tombstone** (soft-delete an applied-to job, assert `removed: true`) → keyword-ranked recommendations on nonsense preferences → **double-tap save race** (`Promise.all`) leaves one row.
- **Sidecar boundary:** integration tests run **without Python** — the suite boots a ~20-line in-process Node HTTP stub on an ephemeral port implementing `/v1/resume/parse` (fixed keyword fixtures + a failure mode), and points `RESUME_SERVICE_URL` at it. This pins the full Nest-side contract (worker → HTTP → row update → `resume.parsed`) hermetically; the _real_ cross-language pairing is proven by the compose smoke in WS8.5's done-when + the manual plan below. (Same philosophy as the `log` push driver standing in for FCM in Stage 4.)
- `event-bus.test.ts` (extend) — WS2 routing incl. the ATS + RESUME_PARSE queues receiving their first real events.
- `migration.test.ts` (extend) — WS1 CHECKs/unique/NOT-NULL/indexes + FTS regression guard.

### WS9.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
pip install -r resume-service/requirements.txt && pytest resume-service/tests
npx prisma migrate deploy          # against testcontainers + local dev DB
docker build -f infra/docker/Dockerfile.api .
docker build resume-service/
docker compose -f infra/docker/docker-compose.yml up -d   # incl. resume-service healthy
```

Manual (via `npm run dev` + the compose stack incl. `resume-service` with a **rotated** real Groq key, two authed sessions — A = seeker, B = hiring contact):

1. A opens the Jobs tab fresh → `GET /jobs` carries `viewer.preferencesSet=false` (the spec's Empty-state); a preferences PUT missing any of role/work-modes/job-types returns 422 `preferences_incomplete`; with no résumé the envelope also carries `viewer.resumeUploaded=false` (the "Please upload your resume" banner) and an apply attempt returns 422 `resume_required`.
2. A uploads a real PDF résumé (presign→PUT→complete, kind `resume`; an 11 MB file is rejected at presign) → `PUT /jobs/resume` → `GET /jobs/resume` shows `processing` then `ready` with **10 sensible lowercase keywords** within a few seconds.
3. Upload a scanned-image PDF → status lands `failed / no_extractable_text`; the previous keywords are gone (cleared at upsert); re-upload the good PDF → `ready` again.
4. A sets Jobs-tab preferences (role "backend", work modes + job types per the required trio, salary range, no skills) → the feed still matches the Backend Engineer job **via résumé keywords alone**; job cards carry the company logo/tagline/industry-tag chips; job detail shows the `matchedKeywords` chips.
5. Work-mode multi-select filters (remote+hybrid hides the onsite role); toggle `only_remote` → onsite/hybrid jobs vanish even with hybrid selected (strict wins); `only_responsive` → the stale-recruiter job vanishes; nonsense preferences → empty items + a recommendations rail **ordered by keyword overlap**.
6. Job detail shows signals (Hiring Urgently badge), "not disclosed" salary on the internship, the expired/recruiter-inactive warnings on their fixtures, and the **hiring-contact recruiter card** (Connect (+) fires the existing connection-request flow; the card section is absent on the missing-contact fixture).
7. A saves then unsaves then saves the job → `GET /jobs/saved` tracks; the closed seeded job renders "Closed" in the saved list. A hides a job from the 3-dot menu → it disappears from Discover/recommendations but stays in saved; hide again un-hides.
8. A applies (cover letter only — no résumé picker) → `GET /jobs/applied` shows it; second apply → `409 already_applied`; A replaces their résumé afterwards → the application's snapshot is unchanged (DB check).
9. B receives "applied to your job" in the **Activities** tab; the badge bumps over WS; a second seeded applicant aggregates ("and 1 other"). The application row (DB) carries all three scores; redelivery changes nothing.
10. `docker compose stop resume-service` → upload a résumé → row sits `processing` with BullMQ retrying → `start` the service → parse completes. A reports a job (duplicate → success + warning); `GET /api/docs` lists every new endpoint.

### WS9.5 — Exit gate checklist (dev-plan Stage 7 gate + stage-specific)

- [ ] Migration applies clean; salary/score CHECKs, `(job_id, applicant_id)` unique, résumé-snapshot NOT NULL, and `(status, posted_at)` index asserted; FTS guard still green.
- [ ] **Duplicate apply blocked** — at the constraint (409) and replay-safe under Idempotency-Key; applied list is informational (no re-apply path exists).
- [ ] **Résumé gate** — apply without an uploaded résumé is 422 with the `resume_required` contract; the Jobs-tab surface carries the banner state; applications immutably snapshot the résumé media id.
- [ ] **Preference trio gate (spec)** — preference save enforces role + ≥1 work mode + ≥1 job type (`preferences_incomplete`); `GET /jobs/preferences` and the feed envelope carry `preferencesSet` for Empty-state routing; `co_founder` round-trips as a job type.
- [ ] **Spec surfaces** — job cards carry company logo/tagline/industry tags; detail carries the hiring-contact card (hidden when contact missing); hide-job excludes from feed/recommendations without touching saves/applications; applied history keeps removed jobs as "Position closed" tombstones while saved drops them.
- [ ] **Résumé parse pipeline** — upload → sidecar → Groq → 10 validated lowercase keywords stored; failure states (`unsupported_format`, `no_extractable_text`, service down) land `failed` with a reason and never wedge the row; supersession guard prevents stale-keyword writes; the sidecar holds no state and no Hatch credentials, and `GROQ_API_KEY` exists only in its gitignored `.env` (planning-chat key rotated).
- [ ] **Salary validation** at preference-save and job-create (Zod + DB CHECK defense in depth).
- [ ] **Preference filtering** provably correct per dimension and in composition (incl. the work-mode multi-select and strict-toggle-wins conflict rule); hidden jobs excluded from feed/recommendations; résumé keywords act as an auto skills-preference; `only_remote`/`only_responsive` strict; no-preferences-no-keywords = recency feed; no-match returns keyword-ranked recommendations.
- [ ] **ATS scores written and deterministic** for fixed inputs (golden fixtures + real-bus integration + redelivery no-op); keywords feed the skill component; weights isolated in `ATS_WEIGHTS` pending product review.
- [ ] **Résumé caps** enforced via the Stage-1 media pipeline (≤10 MB, PDF/DOC/DOCX, kind/owner/ready re-checked at `PUT /jobs/resume`) and re-checked by the sidecar at download.
- [ ] **Responsiveness filter behavior** implemented as documented v0 (D3 #5 flagged, single-predicate swap).
- [ ] Hiring signals + read-time warnings derived correctly on boundary fixtures.
- [ ] Recruiter notified on apply (`activities` category, aggregated per job); no activity-log rows for applications/saves/résumés (privacy deviation holds).
- [ ] `QUEUES.ATS` + `QUEUES.RESUME_PARSE` registered and consuming; `job.published`/`job.saved`/`job.reported`/`resume.parsed`/`resume.parse_failed` typed and routed (empty routes documented as seams).
- [ ] Seed exercises the hiring loop (demo company with card chrome, jobs across every state incl. `co_founder`, a hidden job, keyword-bearing candidate résumés, scored applicants) — ready for Stage 8's recruiter panel.
- [ ] Full CI green: lint (0 errors) → typecheck → unit → integration → **pytest** → migrate deploy → docker build (**both images**). All Stage 0–6 suites stay green.

**Dev-plan exit gate:** _a seeker discovers (preference-filtered), saves, and applies once; every application is scored and stored ready for recruiter ranking_ — extended by the product directive: _the seeker's profile résumé gates apply, and its extracted keywords drive what they discover._

---

## Appendix A — New/changed files at a glance

**New module** — `src/modules/jobs/` (controller; services: jobs/preferences/resume/applications/discovery; schemas; barrel).

**New service** — `resume-service/` at repo root: FastAPI app (`main/config/extractor/keywords/schemas`), pytest suite, `requirements.txt`, own `.env`(+`.env.example`, gitignored key), Dockerfile, README.

**New libs/workers** — `src/lib/ats/scoring.ts` (+ spec); `src/workers/ats-scoring.worker.ts` (+ spec); `src/workers/resume-parse.worker.ts` (+ spec); `presignDownload` in `src/lib/storage/`.

**Changed** — `prisma/schema.prisma` (+ migration w/ raw-SQL CHECKs; incl. `job_hides`, company card fields, `work_modes` preference column, `co_founder` enum value); `src/lib/domain/events/event-envelope.ts`; `src/lib/queue/queues.ts` (+`RESUME_PARSE`); `src/workers/dispatcher.worker.ts` (routes + ATS/RESUME_PARSE queue injection); `src/lib/queue/queue.module.ts`; `src/workers/notification-fan-out.worker.ts`; `src/lib/config/config.schema.ts` + root `.env.example` (`RESUME_SERVICE_URL`/`_TOKEN`); `infra/docker/docker-compose.yml` (sidecar container); `.github/workflows/pr.yml` (pytest + second image); `src/app.module.ts`; `prisma/seed.ts`; `test/factories/prisma-mock.factory.ts`; `test/integration/{migration,event-bus}.test.ts`.

**Deliberately untouched** — `src/modules/company/` (empty until Stage 8); `src/modules/profile/activity-log.worker.ts` (§0 privacy deviation); `events.company_id` seam; search indexer/service (Stage 8).

**Dependencies** — none added to `package.json` (sidecar HTTP via Node 22 global `fetch`); Python deps confined to `resume-service/requirements.txt`.

## Appendix B — Edge-case coverage map (arch §14.5 + résumé pipeline → where handled)

| Edge case                                                                  | Handled in                                                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| No-match empty state                                                       | WS6.2 recommendations rail (`{ items: [], recommendations }`, keyword-ranked)                                                      |
| Apply to closed blocked                                                    | WS5.1 (409 `job_closed`); closed stays readable (§0)                                                                               |
| Duplicate apply prevented                                                  | WS1.2 `UNIQUE (job_id, applicant_id)` + WS5.1 409 + Idempotency-Key replay                                                         |
| Salary min>max / negative blocked                                          | WS3.2 + WS4.1 Zod refines + WS1.3 CHECKs (both tables, defense in depth)                                                           |
| Job from deleted company hidden                                            | WS6.1 base predicate (`c.deleted_at IS NULL`) on every read path                                                                   |
| Recruiter-inactive-30d warning                                             | WS6.3 `warnings.recruiterInactive` (read-derived)                                                                                  |
| ~~Apply without résumé allowed~~ **Apply now requires the profile résumé** | **Deliberate arch-§14.3 deviation (product directive)** — WS5.1 gate (`422 resume_required`), WS5.0 upload surface (Appendix C #4) |
| No résumé uploaded → jobs page prompt                                      | WS6.2 `viewer.resumeUploaded=false` envelope flag + WS5.0 GET contract                                                             |
| Unreadable résumé (scanned/empty PDF)                                      | WS8.3 `no_extractable_text` → terminal `failed` + client retry UX                                                                  |
| Legacy `.doc` résumé                                                       | WS8.3 `unsupported_format` → terminal `failed` (Appendix C #10)                                                                    |
| LLM returns malformed/junk JSON                                            | WS8.4 validation ladder (retry once → 502 → worker backoff) + Nest-side re-normalization (WS8.2)                                   |
| Sidecar/Groq down                                                          | WS8.2 BullMQ retries → terminal `failed / service_unavailable`; apply never blocked by parse state (§0)                            |
| Re-upload races the in-flight parse                                        | WS8.2 supersession guard (media-id match on read **and** in the UPDATE's WHERE)                                                    |
| Résumé replaced after applying                                             | WS5.1 snapshot — past applications keep their media id (manual check 8)                                                            |
| Offline → save-and-retry                                                   | Client concern; Idempotency-Key makes the retry safe server-side                                                                   |
| Status-update push                                                         | Stage 8 (`application.status_changed`); enum ships complete now (WS1.1)                                                            |
| Salary-not-disclosed display                                               | Both-null salary + WS6.3/6.4 DTO contract; never filtered out (WS6.2)                                                              |
| Debounced save/apply                                                       | Idempotent save toggle (WS5.2 race-tested) + apply rate limit (WS5.1)                                                              |
| Expired job (>90d) warning                                                 | WS6.3 `warnings.expired` (read-derived from `posted_at`)                                                                           |
| Skill/location caps (≤20 / ≤5)                                             | WS3.2 Zod; skills floor of 1 added for scoring integrity (§0)                                                                      |
| No role selected → prompt user                                             | WS4.1 required trio (`preferences_incomplete`)                                                                                     |
| No preferences yet → Jobs-tab empty state                                  | WS4.1/WS6.2 `preferencesSet` flag (client routes Empty-state vs Discover)                                                          |
| Hide Job (3-dot menu)                                                      | WS5.4 toggle + WS6.2 feed/recommendations exclusion                                                                                |
| Missing recruiter info → hide section                                      | WS6.3 `hiringContact: null` contract                                                                                               |
| Saved job removed by company → remove                                      | WS5.3 saved list drops soft-deleted jobs                                                                                           |
| Applied job removed → keep in history ("Position closed")                  | WS5.3 applied-list tombstone (`removed: true`)                                                                                     |
| Invalid location filter → ignore                                           | WS6.2 lenient soft dimensions (no match ⇒ dimension simply filters nothing out when empty/invalid)                                 |
| Toggle filters conflict → prioritize strict                                | WS6.2 strict-toggle-wins rule (§0)                                                                                                 |
| Share Job                                                                  | Client-side deep link — no backend surface (§0)                                                                                    |
| Résumé ≤10 MB / PDF-DOC-DOCX                                               | Enforced at presign since Stage 1 (`MEDIA_CAPS.resume`); WS5.0 re-checks kind/owner/ready; WS8.3 re-checks size at download        |

## Appendix C — Open items flagged for product (do not block build)

1. **ATS scoring weights & formula v0** — `ATS_WEIGHTS = {skill: .5, roleFit: .3, portfolio: .2}` and exact-string skill matching ship as the deterministic v0 (dev-plan D2 requires the review before recruiter trust; the stored per-application breakdown is the audit surface). Synonym/fuzzy/embedding skill matching is a scoring-v2 item.
2. **Jobs require ≥1 skill** — our floor (arch only caps at 20), needed so `skill_match_score` and keyword matching are well-defined. Confirm recruiters must always tag skills.
3. **Responsiveness definition (dev-plan D3 #5)** — v0 = hiring contact active within 7 days. The intended metric (speed of acting on applications) becomes computable when Stage 8 ships `application.status_changed`; swap is one SQL predicate.
4. **Mandatory résumé (arch deviation)** — product directive overrides arch §14.3's "apply can use the profile (no résumé)". Confirm this is final; restoring optionality later = dropping the WS5.1 gate + making the snapshot column nullable (contract change for Stage 8's applicant detail).
5. **No Jobs notification tab** — README fixes four categories, so "applied to your job" lands under Activities. If product adds a Jobs tab, it's an enum value + `mapCategory` line (additive).
6. **Seekers can't see their own ATS scores** — treated as recruiter-facing (Stage 8). The `matchedKeywords` chips (WS6.3) are the seeker-visible matching surface for now; a full "match %" badge is buildable from the same lib if wanted.
7. **Preference option lists** — _resolved by the Jobs spec (2026-07-11 revision):_ `experience` ∈ Fresher/1-2/3-5/6-10/15+, `company_size` ∈ 1-10/11-50/51-200/201-500/501-1000/1001-5000/5000+, `investment_stage` ∈ Seed/Series A/Series B/Growth/IPO/Acquired — now Zod-pinned (WS4.1), still stored-only until Stage 8 company data exists (§0). `markets` remains free industry tags ≤10.
8. **Feed ranking** — V1 is preference-_filtered_ + recency, with keyword-ranked _recommendations_ as the relevance surface. If product wants match-scored ordering of the main feed, that's the D3 #4 ranking-weights conversation; the event stream + `lib/ats` scorer + stored keywords are the seams.
9. **Résumé privacy & third-party processing** — résumé text (PII-bearing) is sent to Groq for keyword extraction. Needs a privacy/ToS review (user consent line at upload, Groq data-retention posture) before public launch; the prompt already forbids echoing personal data into keywords, and résumé files are never publicly served (WS8.1). **Also: rotate the Groq key that circulated during planning.**
10. **Legacy `.doc` support** — parse fails terminally with `unsupported_format` (pypdf/python-docx cover PDF/DOCX). Options if needed: accept and skip parsing, add LibreOffice conversion (heavy), or drop `.doc` from `MEDIA_CAPS.resume`. Recommend dropping `.doc` at presign in a follow-up.
11. **Résumé deletion** — V1 has replace-only (no `DELETE /jobs/resume`); account deletion purges via the Stage-2 pipeline. Confirm whether explicit removal (which would re-gate apply) is wanted.
12. **"Résumé ready" notification** — parse completion is poll-only (`GET /jobs/resume`). An in-app notification on `resume.parsed` is one fan-out arm if product wants it.
13. **Keyword count & model** — "exactly 10" keywords via `llama-3.1-8b-instant` at temperature 0 is the directive; the acceptance band (3–15 → 10) is ours. Both the count and the model are env/prompt-level knobs; revisit once real résumés flow. (A "gemini" provider was mentioned once in the directive — the concrete spec was Groq; swapping providers = `keywords.py` only.)
14. **Salary currency** — defaulted `INR`, free ISO-4217 field otherwise. Confirm the launch currency list (display formatting is client-side).
15. **Hiring-signal thresholds** — Recruiter Active = 7d, inactive warning = 30d, expired warning = 90d (the last two are README numbers; the 7d is ours). Confirm the 7-day window.
16. **External apply URLs** — the spec's edge matrix mentions "Apply link broken" / "External apply failure" and "apply action tracked (even if external)", implying some jobs may carry an external application link. No recruiter surface can create such a job in Stage 7, so nothing ships; if confirmed, it's one nullable `jobs.apply_url` column + card/detail passthrough in Stage 8 (additive), with a decision on whether external applies still require the résumé snapshot.
17. **Work-Section seams (Vinden §17 / the PDF mockups)** — the Vouch system, ranked work feed, creator analytics, and "Missing Piece" intent tags are a separate stage (**Stage 9** in the dev plan since the 2026-07-11 renumbering; hardening → 10, V2 → 11), but they intersect jobs later: ATS scoring v2 can weight peer-vouched skill confidence; works tagged "Open to opportunities" are a recruiter-side sourcing signal; "Looking to hire" intent tags could seed job posts. The deterministic `lib/ats` scorer + stored keyword/skill inputs are the seams — nothing here blocks or is blocked by that stage.
18. **Hiring-contact discoverability** — the spec's recruiter card (WS6.3) makes the hiring contact's identity seeker-visible (this plan previously assumed it was private). Confirm recruiters accept being connectable/viewable from job detail; reverting is one DTO field removal.

---

_End of Stage 7 implementation plan._
