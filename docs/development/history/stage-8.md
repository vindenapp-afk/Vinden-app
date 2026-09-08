# Hatch — Stage 8: Company & Recruiter Panel — Implementation Plan

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§15 Company — the module this stage builds, §14 Jobs — the seeker view it operates on, §4.1 contextual roles, §4.2 media, §4.3 notifications, §4.5 search, §4.7 rate-limit/idempotency/reports, §16 API catalog, §17 event catalog), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 8 + D2 "recruitment-data isolation", D3 #1 verification-badge criteria, D3 #5 responsiveness), the product **`Readme.md` Company chapter** (Company tab → Create Company → Listing → Profile tabs → Follow → Admin Panel → Job Panel → Create Job → Applicants → Applicant Detail → Interviews → Share Job → edge tables — the direct product source for every recruiter surface), and the prior plans [implementation_plan_stage5.md](./implementation_plan_stage5.md), [implementation_plan_stage6.md](./implementation_plan_stage6.md), [implementation_plan_stage7.md](./implementation_plan_stage7.md).
>
> **Prerequisite:** Stages 0–7 implemented and verified (424 unit tests / 34 suites, 10/10 jobs integration tests, lint + typecheck clean, both docker images build). Relevant as-built seams this stage consumes: the **minimal `companies` stub** (id/name/logo_media_id/tagline/industry_tags/created_by/deleted_at — owned by the jobs module "temporarily", per the Stage-7 plan this stage extends it expand/contract and **takes ownership**); `JobsService.createJob` is **barrel-only** with all job validation, waiting for `POST /companies/:id/jobs`; `job_applications` carries the `(job_id, match_score DESC)` index ("Stage-8 recruiter ranking seam") and the **complete** `ApplicationStatus` enum (`applied…rejected` — Stage 7 seeds `applied` only); `job.published` is typed + emitted but routed `[]` ("Stage 8: notifications + search + company analytics"); `events.company_id` exists as a **no-FK, no-create-path seam column**; `Event.postId` is the card-link precedent (`ContentService.createEventCard` is the barrel-method-ahead-of-its-caller precedent this stage copies for job cards); `MediaKind.company_logo` + `MediaKind.company_banner` + their `MEDIA_CAPS` entries exist since Stage 1; the notification fan-out worker has both the single-recipient `payload.targetUserId` arm and the **batched multi-recipient arm resolved at consume time** (event attendees — the shape follower/applicant fan-out copies); the search indexer + `search_documents` FTS projection handle `post|blog|portfolio|user|event` (companies/jobs are new buckets); `presignDownload` exists in `src/lib/storage/` (résumé handoff — recruiters reuse it for applicant résumé viewing); the scheduler worker's nightly `counter.reconcile` is where `follower_count` joins the reconcile list; `ReportEntityType` has **no `company` value yet**; `mapCategory` already routes `application.*`/`job.*`/`resume.*` → `activities`.
>
> **Goal of Stage 8:** the recruiter side of the hiring loop, completing architecture **Phase 3** — the full **company** entity (create/edit, logo/banner, size/type/investment-stage/website/socials/benefits/culture media/locations, follower counter), the **company profile** (Overview / People / Jobs / About tabs, follow toggle, employee + mutual-connection surfaces), **contextual recruiter authorization** (`company_members` Admin/Moderator gate on every job-write and applicant-view, arch §15.2), the **job panel** (create/edit/pause/close/delete jobs through the Stage-7 barrel, tabs + time filters), **applicants ranked by ATS `match_score`** with the spec's four-bar score breakdown (skill / portfolio / **experience level / profile completeness** — the two new scorer components), the **status pipeline** (Applied → Under Review → Shortlisted → Interview → Offered → Rejected, each transition notifying the applicant via `application.status_changed`), **interviews** (schedule/track, conflict-blocked), **share job** (as feed post / to communities — `post_type='job'` card projections), **company events** (light up the Stage-6 `events.company_id` seam with an FK + create path), **company + job search** (new FTS buckets — the indexing Stage 7 deferred here), follower notifications on new jobs, and the seed/demo data for the full hiring loop.
>
> **Explicitly OUT of Stage 8 scope:** **Hatch-Pro gating** of the People tab (V1 shows full lists — dev plan verbatim; V2); the **verified-badge flow** (moderator verification of website URL — V2; `is_verified` ships `false`, D3 #1 criteria pending); **company claim** ("Company already claimed" — V2 concept, no claim flow exists); **posting as a company** (Overview Posts/Blogs rails are backed by `posts.company_id`, which V1 populates only via share-job cards — company-authored posts are a V2 content feature); the **associated-communities rail** (no company↔community association exists in any spec flow — deferred, Appendix C #6); **job screening questions / application answers** (the old README apply flow mentions "additional questions (if set by recruiter)" but the Create-Job form has no field to define them — deferred additively, Appendix C #14); **company analytics rollups/dashboards** (admin metrics are read-time COUNTs; no README surface consumes daily stats — deviation from the arch §17 shorthand, Appendix C #13); **feed injection** of company updates / job recommendations for followers (feed-ranking seam, V2 — followers get notifications in V1); **external apply URLs** (Stage-7 Appendix C #16 stands); **OpenSearch** (V2); billing; the Work-Section social layer (Stage 9).

---

## 0. Resolved decisions (Stage 8)

| Decision                                                 | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where the module lives**                               | `src/modules/company/` (exists, empty since Stage 0). Services split by invariant domain: `company.service.ts` (create/get/patch/soft-delete, mine-list, follow toggle + counter, report), `members.service.ts` (member add/update/remove — the §15.2 authz data), `people.service.ts` (People tab, mutual-connections previews), `overview.service.ts` (Overview/About/Jobs-tab assembly via barrels), `recruiting.service.ts` (job panel orchestration: authz → jobs-barrel calls; applicant list/detail assembly; share-job), `interviews.service.ts` (schedule/track/conflicts).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | One owner for all `companies`/`company_*`/`interviews` writes. Mirrors the Stage-5/6/7 service split; recruiting kept separate from the public profile surface because their authz models differ (§15.2 vs public-read).                                                                                                                                                                                                                                                                   |
| **`companies` ownership transfers**                      | The `Company` model moves from jobs-module ownership to the Company module (the Stage-7 plan's explicit hand-off). Stage 8 **extends the table expand/contract** — every new column nullable or defaulted, no rebuild: `banner_media_id`, `description` (≤100 bio), `size` (enum), `company_type` (enum), `website_url`, `investment_stage` (enum), `follower_count` (denorm, default 0), `is_verified` (default false, V2 seam), `updated_at`. The jobs module **keeps its read-only SQL joins** on `companies` (discovery card hydration) — documented exception; all _writes_ are company-module-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Arch §15.1 fields land on the stub exactly as the Stage-7 plan promised. Read-joins stay because job cards are jobs-module DTOs and a barrel round-trip per feed row would be absurd; the ownership rule is about invariants (writes), which now live here.                                                                                                                                                                                                                                |
| **Contextual authz = `src/lib/company-access/`**         | A small shared helper `getCompanyRole(prisma, companyId, userId): 'admin'\|'moderator'\|'member'\|null` (+ `assertRecruiter` throwing 403) lives in `src/lib/company-access/` — **not** in the company module. CompanyModule uses it internally; **EventsModule uses it for company-event creation without importing CompanyModule** (which would cycle, since CompanyModule imports the events barrel for the Overview rail). Writes to `company_members` remain CompanyModule-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The §15.2 check is cross-cutting the way `lib/reports` is. The cycle it dissolves: Company → Events (overview rail) + Events → Company (create authz). Precedent: Stage 6 moved SchedulerWorker to break exactly this shape of cycle — this time we pre-empt it.                                                                                                                                                                                                                           |
| **Duplicate company name prevented**                     | `POST /companies` rejects a name that case-insensitively matches a **live** company → `409 company_name_taken`; enforced by a raw-SQL partial unique index `UNIQUE (lower(name)) WHERE deleted_at IS NULL` under the app check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | README Company edge table: "Duplicate company name → Prevent creation → Company already exists". **This contradicts arch §15.6 ("duplicate company name allowed")** — the product README wins, per the Stage-7 precedent of spec-over-arch; flagged Appendix C #3 in case legal entities genuinely share names.                                                                                                                                                                            |
| **Pinned option lists (README Create-Company form)**     | `CompanySize` enum: `only_me \| s1_5 \| s5_10 \| s10_20 \| s20_50 \| s50_plus`. `CompanyType`: `startup \| smb \| enterprise \| education \| non_profit`. `InvestmentStage`: `seed \| series_a \| series_b \| growth \| ipo \| acquired`. Social platforms: `linkedin \| x \| instagram \| github`. Industry tags stay free strings ≤10 (the job-card chips). Benefits free strings ≤15. Locations free strings ≤10. `website_url` ≤100, Zod `.url()` (README edge "Invalid website URL").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Direct transcription of the README form. `InvestmentStage` exactly matches the Stage-7 preference option list — that filter can light up losslessly (next row).                                                                                                                                                                                                                                                                                                                            |
| **Stage-7 stored-only preference dimensions light up**   | With real company columns, `GET /jobs` gains three WHERE arms (additive, inside the existing soft-dimension AND): `investment_stage` ⇒ `c.investment_stage = pref.investment_stage` (exact — lists match); `markets` ⇒ `c.industry_tags ?                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | pref.markets`(jsonb overlap, lowercased);`company_size`⇒ **bucket-overlap mapping** — the preference list (1-10/11-50/…/5000+) and the company list (Only me/1-5/…/50+) don't align, so a fixed mapping table in the jobs module translates each preference bucket to the set of company buckets whose ranges overlap (e.g. pref`1-10`→ {only_me, s1_5, s5_10}; pref`51-200`+ → {s50_plus}). **`experience` stays stored-only** — jobs still carry no experience requirement (arch §14.1). | Honors Stage 7 §0's "the WHERE arms light up in Stage 8 additively." The size-list mismatch is a spec inconsistency we bridge deterministically rather than filtering on nothing (flagged Appendix C #4); experience keeps the honest-contract rule — no fake filter. |
| **Membership is admin-managed, minimal**                 | Creator becomes `admin` at create (same transaction). Admins may `POST /companies/:id/members` `{userId, role, title?}`, `PATCH …/members/:userId` (role/title), `DELETE …/members/:userId`. Guards: can't remove/demote the **last admin**; target must be an existing non-deleted user; no self-service join/invite/accept flow in V1. `title` is free text ≤80 (the People-tab "Founders/Employees/Contributors" grouping is client-rendered from title; no enum).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The README has no member-join flow, but without member management the People tab is permanently empty and only the creator could ever recruit (§15.2 requires Admin/Moderator rows). Smallest surface that makes the spec's states ("Hiring Manager", team members) real. Unilateral add without consent is flagged Appendix C #7.                                                                                                                                                         |
| **Hiring contact must be a member**                      | `POST /companies/:id/jobs` and job edits validate `hiringContactId` is a `company_members` row of _that_ company (any role). Stage-7-created rows (seed/tests) are unaffected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The README picker selects the hiring contact from company people; a job's recruiter card pointing at a stranger breaks §15.2's model. Validation lives company-side (authz layer) — `JobsService.createJob` stays invariant-only.                                                                                                                                                                                                                                                          |
| **`JobStatus` gains `paused`**                           | Additive `ALTER TYPE … ADD VALUE 'paused'` (the README job panel's "Hiring Paused" state + "Pause Hiring" admin action). Seeker semantics = closed-like: **excluded** from feed/recommendations/search and the company's public Jobs tab; **readable** in detail (renders "Hiring paused"); apply ⇒ `409 job_paused`; saved list keeps the row (badge), applied list unaffected. Resume ⇒ back to `active` (same `posted_at` — pausing isn't reposting).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | README job states table lists Hiring Paused as a real state (Active/In Draft/Closed are statuses; Hiring Urgently/Recruiter Active/Screening Started are the Stage-7 derived signals, not statuses). Closed-like visibility keeps every Stage-7 predicate a one-value edit (`status = 'active'` stays the only _discoverable_ state).                                                                                                                                                      |
| **Job writes stay jobs-module-owned (barrel extension)** | The jobs barrel gains: `updateJob(jobId, patch)` (same validation as create; emits `job.updated` with `changedFields`), `setJobStatus(jobId, to)` (draft→active sets `posted_at` once + emits `job.published`; active↔paused, →closed emit `job.status_changed`), `deleteJob(jobId)` (soft; emits `job.deleted`), `updateApplicationStatus(applicationId, to, actorId)` (pipeline transitions; emits `application.status_changed`), `listApplicants(jobId, {status?, cursor})` (ranked `match_score DESC NULLS LAST, applied_at, id` keyset), `getApplicationForRecruiter(applicationId)` (scores + snapshot media id + cover letter + meta), `listJobsForPanel(companyId, {statusTab, window, cursor})`, `listActiveByCompany(viewerId, companyId, cursor)` (public Jobs tab — reuses the Stage-7 card hydration). All **authz-free**: the company module performs the §15.2 check first, then calls the barrel.                                                                                                                                                                                                                                                                                                                                                                                                                           | The Stage-7 boundary rule verbatim: "Stage 8's Company module will import the jobs barrel (createJob, applicant reads)". Invariants (transition legality, validation, events) live once, with the tables they protect; authorization lives with `company_members`, which the company module owns.                                                                                                                                                                                          |
| **Status pipeline rules**                                | Order: `applied < under_review < shortlisted < interview < offered`; `rejected` reachable from any non-terminal state. Legal transition = **forward move** (any number of steps) or → `rejected`. `rejected` and `offered` are terminal in V1 (no un-reject, no backward moves — Appendix C #10). Same-status ⇒ no-op 200 (idempotent retry). Every real transition emits `application.status_changed {applicationId, jobId, roleTitle, companyId, from, to, targetUserId: applicantId}` → applicant notified. Bonus: `screening_started` (Stage-7 derived signal) lights up for free on the first transition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Arch §15.4's pipeline with the smallest defensible rule set; forward-only keeps the applicant's notification history monotone. The enum shipped complete in Stage 7 — zero schema work.                                                                                                                                                                                                                                                                                                    |
| **Interview scheduling auto-advances**                   | `POST /applications/:id/interviews` requires the application to be non-terminal; if its status is below `interview` it is auto-advanced to `interview` (emitting `application.status_changed`) in the same transaction, then `interview.scheduled` is emitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | README: "Schedule Interview" is an applicant-card action available from any stage; an interview with status `applied` is a contradiction recruiters shouldn't have to resolve manually.                                                                                                                                                                                                                                                                                                    |
| **`interviews` table (company-module-owned)**            | `id · application_id (FK job_applications) · scheduled_at · duration_minutes (default 30, CHECK > 0) · mode (enum online\|in_person) · location_or_link? · assigned_to? (uuid — the README card's "person to which the interview has been assigned") · status (enum scheduled\|completed\|cancelled) · notes? (≤1000) · created_by · created_at · updated_at`. `PATCH /interviews/:id` updates status/schedule/assignment. **Conflict rule (README "Interview time conflict → block")**: a new/rescheduled interview whose `[scheduled_at, +duration)` overlaps another `scheduled` interview **for the same candidate or the same `assigned_to`, within the same company** ⇒ `409 interview_conflict`. Checked in a transaction (`SELECT … FOR UPDATE` on the sibling rows — the capacity-check precedent).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Arch §15.1 model + the two README additions (duration, assignee). Company-scoped conflict (not global) because a candidate's interviews at _other_ companies are recruitment-isolated data this company must never observe (§15.2 — a cross-company conflict check would be an information leak).                                                                                                                                                                                          |
| **Applicant list & detail**                              | `GET /companies/:id/jobs/:jobId/applicants?status=&cursor=` — ranked by `match_score DESC NULLS LAST` (null = not yet scored — worker lag), keyset tiebreak `(applied_at, id)`; `status` filter maps the README tags (All/New/Shortlisted/Interview/Rejected; "New" = `applied`). `GET /applications/:id` (recruiter view) assembles: profile info via the **profile barrel** snapshot (name, headline, location, connection count, about, skills, top-3 experiences + educations, social links, published portfolio cards), **résumé** = the immutable snapshot `resume_media_id` served as a short-lived `presignDownload` URL (never CDN), cover letter, the **five-part score breakdown** (next row), current status + interview list. Applicant account deleted ⇒ `profile: null` + the README "Profile unavailable" contract (application row + résumé snapshot still shown). Résumé media purged ⇒ `resumeUrl: null` ("Resume not uploaded" edge — disable preview).                                                                                                                                                                                                                                                                                                                                                                 | Arch §15.4 + README Applicant Detail verbatim. The seeker still never sees these scores (Stage-7 Appendix C #6 stands). Profile data is public-profile data — the barrel read adds no new exposure; the résumé is the one private artifact, and §15.2 is its gate.                                                                                                                                                                                                                         |
| **ATS breakdown extension (scorer v1)**                  | README Applicant Detail's four bars are Skill Match, Portfolio Relevance, **Experience Level, Profile Completeness** — the last two don't exist. `src/lib/ats/scoring.ts` gains two pure components: `profileCompletenessScore` = weighted checklist of stored profile data (headline, avatar, ≥1 experience, ≥1 education, ≥3 skills, résumé present, ≥1 published portfolio, ≥1 social link — each worth a fixed share of 100); `experienceLevelScore` **v0** = seniority-token match — extract a seniority band from `role_title` tokens (intern/junior/associate < mid < senior/lead/staff < principal/head/director) and compare to the applicant's `role_profiles.experience_level` band (exact 100 / adjacent 60 / distant 20); **no seniority token in the title ⇒ neutral 50** (jobs have no experience field — arch §14.1). `job_applications` gains nullable `experience_level_score` + `profile_completeness_score` (CHECK 0–100). `ATS_WEIGHTS` v1 = `{skill: .4, roleFit: .2, portfolio: .2, experience: .1, completeness: .1}` — `match_score` re-blended. **Existing applications are not rescored** (their v0 scores stand; new columns null ⇒ client hides those bars); seed applications are re-scored at seed time. Golden fixtures updated deliberately (the pinned values change — that's the point of pinning them). | The breakdown is spec'd ("Behind-the-Scenes: applicant scoring uses skills match, portfolio relevance, experience level, profile completeness") and this is the stage that renders it. Both new components are deterministic functions of stored rows — D2's determinism holds. The v0 experience heuristic and the re-weight are flagged for the D2 product review (Appendix C #1).                                                                                                       |
| **Share job = post projection (`post_type='job'`)**      | `PostType` gains `job` (additive). `posts` gains nullable `job_id` (FK) + `company_id` (FK) columns. `ContentService.createJobCard(tx, authorId, jobId, companyId, communityId?)` — barrel method mirroring `createEventCard`: no content text, `visibility='everyone'`, **no `post.published` emission** (the job is already indexed/announced via its own events; the card is a projection — the event-card precedent exactly). `POST /companies/:id/jobs/:jobId/share {audience: 'everyone'\|'connections', communityIds?: uuid[] ≤5}` (recruiter-gated, job must be `active`): creates one feed post (with the chosen visibility) and one post per community (posting-access of each community enforced via the existing community-posting check; failures reported per-community in the response, not atomic). Feed/community hydration joins `jobs`+`companies` through `posts.job_id` to render the card (deleted/closed job ⇒ card renders "no longer available" via the join's status field — README "Job deleted → remove references").                                                                                                                                                                                                                                                                                           | Arch §15.4 "Share Job — as post / to communities". The 1:many share (unlike 1:1 event cards) puts the link on the post side. `company_id` on posts doubles as the Overview-rails backing (next row). Multi-community share ≤5 mirrors nothing existing — capped defensively (Appendix C #12).                                                                                                                                                                                              |
| **Overview tab rails**                                   | `GET /companies/:id/overview` assembles server-side, limit 10 per rail: **Highlights** (latest posts+blogs where `posts.company_id = :id`), **Posts**, **Blogs** (same, split by type — via a content-barrel read `listCompanyRail(companyId, kind, limit)`), **Events** (upcoming, via the events barrel `listUpcomingByCompany`), **Communities** = `[]` (deferred — no association mechanism exists in any spec; Appendix C #6). "View all" endpoints: `GET /posts/company/:companyId?type=` (content module) and `GET /events?companyId=` (events module list filter). V1 reality: the posts rails contain share-job cards only, until posting-as-company ships (V2) — honest-empty beats fabricated content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Arch §15.3: rails "backed by the relevant module filtered to company_id". Import direction is clean: Company → {Content, Events, Jobs, Profile, Connections} barrels; nothing imports Company (events uses `lib/company-access`), so no cycles.                                                                                                                                                                                                                                            |
| **Company events (Stage-6 seam lights up)**              | `events.company_id` gets its FK (column is all-NULL, so the migration is safe) + an index. Event create/update Zod gains optional `companyId`; when present the creator must be admin/moderator (via `lib/company-access`) ⇒ else 403. Event list (`GET /events`) gains a `companyId` filter param. Company events fan out to **company followers** on `event.created` (new multi-recipient arm) — the README follow result "event notifications enabled". Company-deleted ⇒ its events keep working (company is display metadata on the event, not a visibility gate).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Dev plan Stage 8 depends on "Stage 6 (company events)"; the seam was cut for exactly this.                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Follow**                                               | `POST /companies/:id/follow` toggle (`{following: boolean}` — save-toggle precedent, race-safe on the `(company_id, user_id)` PK). Counter: `follower_count` incremented/decremented in the same transaction; **nightly reconcile arm** added to the scheduler worker's `counter.reconcile` (platform convention — every denorm counter). Followers are notified on `job.published` and company `event.created` (multi-recipient arms). **No notification to the company on a new follower** (noise; Appendix C #9), **no feed injection** (V2 ranking seam). `company.followed` → activity log ("started following <company>" — the `community.joined` precedent; public info).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Arch §15.3 verbatim ("followers receive new-job … updates via notifications"; new-_post_ updates deferred with posting-as-company, Appendix C #8).                                                                                                                                                                                                                                                                                                                                         |
| **Search: company + job buckets**                        | Search indexer arms: `company.created/updated` upsert `entity_type='company'` (title = name; body = description + industry tags + locations), `company.deleted` drops the doc; `job.published`/`job.updated` upsert `entity_type='job'` **only while `active`** (title = role title; body = skills + locations + company name + description excerpt), `job.status_changed` to paused/closed and `job.deleted` drop the doc. `GET /search?type=` gains `company` and `job` buckets (companies: all live; jobs: docs exist only for active jobs, so the visibility JOIN is trivial). This closes Stage 7's "job search indexing deferred to Stage 8".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Arch §17 routes search consumption from the Company module's events; README's non-admin entry point to companies **is** search. Index-only-active keeps the seeker guarantee (draft/paused/closed/deleted jobs are never discoverable) enforced in one place.                                                                                                                                                                                                                              |
| **Admin job-panel metrics = read-time COUNTs**           | Job summary (admin): Total / Shortlisted / In Review / Rejected = `COUNT(*) FILTER (WHERE status=…)` over `job_applications` at read. Panel tabs (All/Active/In Draft/Closed) + time window (7/30/90/all days on `created_at`) are WHERE arms on the panel list. **No `company_daily_stats` table, no ANALYTICS routing this stage** — deviation from the arch §17 shorthand ("company analytics" consumer), recorded Appendix C #13.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | No README surface consumes rollups (the job panel's "filters" are list filters, not charts). Deriving at read = no counter to reconcile; the analytics-rollup worker pattern is there the day product draws a dashboard.                                                                                                                                                                                                                                                                   |
| **Notification arms & categories**                       | `mapCategory`: add `company.` / `interview.` to the explicit prefix check → `'activities'` (README still has four tabs — Stage-7 Appendix C #5 stands). Single-recipient (`targetUserId`) arms: `application.status_changed` ("updated your application status"), `interview.scheduled` ("scheduled an interview with you"), `interview.cancelled` ("cancelled your interview"). Multi-recipient arms (batched, resolved at consume time — the event-attendees shape): `job.published` → company followers ("posted a new job", aggregate on `entity_id=companyId`); `job.updated` → the job's applicants **only when `changedFields` is non-empty** ("updated a job you applied to" — README "Edit job after applications → allow + notify"); `job.deleted` → applicants ("a job you applied to was closed" — README "Delete job with applications → notify"); company `event.created` → followers. `job.status_changed` to `closed` does **not** notify (README mandates notify on _delete_ only — Appendix C #11).                                                                                                                                                                                                                                                                                                                       | Every arm is an existing worker pattern; recipients are never carried in payloads (resolved at consume — the Stage-6 rule).                                                                                                                                                                                                                                                                                                                                                                |
| **Recruitment-data isolation (privacy)**                 | Continues Stage 7's deviation: **no activity-log arms** for `application.status_changed`, `interview.*`, or anything applicant-related — a public timeline saying "rejected an applicant" or "scheduled an interview" leaks both sides of §15.2's wall. `company.created` → activity log is fine (public fact); `company.followed` likewise. Applicant data (scores, résumés, answers) appears **only** behind `assertRecruiter` on the owning company.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Dev-plan D2 risk row + arch §15.2. Privacy rule beats the events-wired shorthand, same as Stage 7.                                                                                                                                                                                                                                                                                                                                                                                         |
| **Company lifecycle**                                    | `DELETE /companies/:id` (admin-only) soft-deletes. Effects are all pre-built: every Stage-7 seeker predicate already hides jobs of deleted companies; applied-list tombstones survive ("Position closed"); search docs dropped via `company.deleted` (+ its jobs' docs); profile 404s (README "Company removed → redirect"). Follows/members rows are kept (soft delete). No undelete in V1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The Stage-7 edge "job from deleted company hidden" was built waiting for this endpoint to exist.                                                                                                                                                                                                                                                                                                                                                                                           |
| **Report company**                                       | `ReportEntityType` gains `company` (additive). `POST /companies/:id/report {reason, detail?}` via `lib/reports.fileReport` (`communityId=null`), duplicate ⇒ success + warning; emits `company.reported` → `[]` (moderation reads the table — the standing MVP pattern).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | README edge "Report company"; the shared pipeline is why the enum is the only change.                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Company tab entry = `GET /companies/mine`**            | Returns companies where the viewer holds the `admin` role (README: "All the companies of which user is an admin are displayed"); empty ⇒ the client's "Create a Company" empty state. **No public browse-all directory** — non-admins reach companies via search (README Option 2) and job cards.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | README-honest: the "Company Listing" section is the admin's own list, not a directory. A directory is one endpoint away if product wants it (Appendix C #15).                                                                                                                                                                                                                                                                                                                              |
| **Zod / client contract**                                | New schemas only: `company.schema.ts`, `member.schema.ts`, `interview.schema.ts`, `applicant.schema.ts`, `share.schema.ts` (company module); `job.schema.ts` extended (update/status/application-status DTOs); event schema gains `companyId`; search schema gains the two bucket types. Existing Stage-7 response shapes are **extended, never changed** (job detail/cards gain `status: 'paused'` as a new enum member; applications gain the two nullable score fields).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | One Zod schema per request/response; additive evolution keeps the mobile client unbroken.                                                                                                                                                                                                                                                                                                                                                                                                  |

---

## 1. Where this plugs into the existing codebase

Stage 8 must **touch these existing files** (all confirmed present):

| Existing file                                                     | Change required                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                            | Extend `Company` (expand/contract — WS1.2); new enums (`CompanySize`, `CompanyType`, `InvestmentStage`, `SocialPlatform`, `CompanyMemberRole`, `InterviewMode`, `InterviewStatus`); `JobStatus` + `paused`; `PostType` + `job`; `ReportEntityType` + `company`; new models `CompanyLocation`, `CompanySocialLink`, `CompanyBenefit`, `CompanyCultureMedia`, `CompanyMember`, `CompanyFollow`, `Interview`; `Post` + `jobId`/`companyId`; `Event.companyId` gains FK + index; `JobApplication` + two score columns; `User` back-relations (WS1). |
| `src/lib/domain/events/event-envelope.ts`                         | Add `company.created/updated/deleted/followed/reported`, `job.updated`, `job.status_changed`, `job.deleted`, `application.status_changed`, `interview.scheduled/cancelled` + payload conventions (WS2.1).                                                                                                                                                                                                                                                                                                                                       |
| `src/workers/dispatcher.worker.ts`                                | Stage-8 routes; **flip `job.published` from `[]` to `[NOTIFICATIONS, SEARCH_INDEXER]`** (the Stage-7 seam comment says exactly this). No new queue injections — every consumer queue is already injected (WS2.2).                                                                                                                                                                                                                                                                                                                               |
| `src/workers/notification-fan-out.worker.ts`                      | New single-recipient arms (`application.status_changed`, `interview.*`); new multi-recipient arms (company followers for `job.published` + company `event.created`; job applicants for `job.updated`/`job.deleted`); `displayTextFor` entries; `mapCategory` + `company.`/`interview.` prefixes (WS2.3).                                                                                                                                                                                                                                        |
| `src/workers/search-indexer.worker.ts`                            | `company.*` + `job.*` arms; index-only-active rule for jobs (WS8.1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/modules/search/` (service + schema)                          | `company` + `job` buckets on `GET /search?type=` (WS8.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/workers/scheduler.worker.ts`                                 | `follower_count` joins the nightly `counter.reconcile` (WS3.4).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/modules/profile/activity-log.worker.ts`                      | Arms for `company.created` ("created a company") + `company.followed` ("started following"); **deliberately none** for `application.status_changed`/`interview.*` (§0 privacy) — listed so it isn't "fixed" by reflex.                                                                                                                                                                                                                                                                                                                          |
| `src/modules/jobs/` (all five services + `index.ts` + `schemas/`) | Barrel gains the §0 write/read methods; `paused` joins the visibility predicates (detail/saved relax to include it; feed/recommendations/search stay active-only); apply gains the `409 job_paused` guard; the three lit-up preference WHERE arms + size-bucket mapping (WS5, WS6).                                                                                                                                                                                                                                                             |
| `src/modules/content/` (service + barrel + controller)            | `createJobCard` (barrel, `createEventCard` twin); `listCompanyRail` barrel read; `GET /posts/company/:companyId`; card hydration join for `post_type='job'` (WS4.3, WS5.4).                                                                                                                                                                                                                                                                                                                                                                     |
| `src/modules/events/` (schema + service + controller)             | Optional `companyId` on create/update (403 via `lib/company-access`); `companyId` list filter; barrel gains `listUpcomingByCompany` (WS8.3).                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/modules/connections/` (service + barrel)                     | Barrel read helper `connectedIdsAmong(viewerId, userIds[])` (mutual-connections previews + People tab) — added if no existing method fits (WS4.1).                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/lib/ats/scoring.ts` (+ spec)                                 | Two new components + `ATS_WEIGHTS` v1 + extended input interface (WS6.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/workers/ats-scoring.worker.ts`                               | Loads the extra inputs (avatar/education/social-link presence), writes five score columns (WS6.3).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/app.module.ts`                                               | Import `CompanyModule`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `prisma/seed.ts`                                                  | Full company chrome, members, follows, pipeline states, interview, share cards, company event, re-scored applications, paused job (WS9.1).                                                                                                                                                                                                                                                                                                                                                                                                      |
| `test/factories/prisma-mock.factory.ts`                           | Add `companyLocation`, `companySocialLink`, `companyBenefit`, `companyCultureMedia`, `companyMember`, `companyFollow`, `interview` model mocks (company/job mocks exist since Stage 7).                                                                                                                                                                                                                                                                                                                                                         |
| `test/integration/{migration,event-bus}.test.ts`                  | Stage-8 constraints/indexes/enums + new routing assertions; re-assert the FTS guard.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `package.json` / docker / CI / `.env`                             | **No changes** — no new dependencies, queues, services, or env vars.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**Confirmed already in place (no work needed, listed to prevent re-building):** `MediaKind.company_logo`/`company_banner` + caps; `presignDownload`; `JobsService.createJob` full validation incl. salary/skills; the `(job_id, match_score DESC)` ranking index; complete `ApplicationStatus` enum; `job_applications` score CHECK pattern; the multi-recipient batched fan-out shape (event attendees); hourly notification aggregation + per-category counters + WS badge; `IdempotentEventHandler`; Idempotency-Key + rate-limit interceptors; keyset-cursor conventions; `lib/reports`; media-validation helper pattern; UUIDv7 + `withTransaction`; `events.company_id` column; `Event.postId` card-link precedent; Swagger/Zod pipeline.

> **Boundary rules (ESLint-enforced where applicable):**
>
> - `CompanyModule` owns **writes** to `companies`, `company_locations`, `company_social_links`, `company_benefits`, `company_culture_media`, `company_members`, `company_follows`, `interviews`. The jobs module keeps read-only SQL joins on `companies` (card hydration) — documented exception, no writes.
> - All `jobs*`/`job_*` writes stay in `JobsModule`, reached through its barrel. Barrel methods own invariants and are authz-free; **every** recruiter route in `CompanyModule` calls `assertRecruiter` first (§15.2 — the integration suite proves the 403 matrix).
> - `src/lib/company-access/` is the one shared reader of `company_members` (role lookups). It is a lib, not a module — no Nest providers beyond a plain injectable, no writes.
> - Import direction: `CompanyModule` → {jobs, content, events, profile, connections} barrels + libs. **Nothing imports `CompanyModule`** — `EventsModule` uses `lib/company-access`, keeping the graph acyclic.
> - Workers (notification fan-out, search indexer, scheduler reconcile) read `company_follows`/`company_members`/`companies` directly — the documented worker read-model exception.
> - Recruiter-only data (scores, résumé URLs, cover letters, answers, interviews) never crosses into any public DTO; the only seeker-visible artifacts remain the Stage-7 `matchedKeywords` chips and their own application status.

---

## 2. Workstream dependency graph

```
WS0: Pre-flight (ownership hand-off audit, enum-addition audit, factory prep)
        │
        ▼
WS1: Schema & migrations ──► WS2: Domain events, dispatcher routes
                                  & notification arms
                                     │
                        ┌────────────┴───────────┐
                        ▼                        ▼
            WS3: Company core           (WS2 arms testable with
            (lib/company-access,         synthetic events
             CRUD, members, follow,      immediately)
             counter+reconcile, report)
                        │
            ┌───────────┼─────────────────────────┐
            ▼           ▼                         ▼
   WS4: Public profile  WS5: Recruiter job     WS8: Search buckets &
        tabs (people,        panel (barrel          company events
        overview rails,      writes, panel,         (indexer arms, FTS
        jobs tab, about)     share-as-post,         buckets, events
                             paused semantics,      companyId + follower
                             pref arms lit)         event fan-out)
            └───────────┬────┘
                        ▼
            WS6: Applicants & pipeline
                 (ranked list, applicant detail,
                  status transitions, ATS scorer v1)
                        │
                        ▼
            WS7: Interviews (schedule/track,
                 conflict rule, auto-advance)
                        │
                        ▼
            WS9: Seed + tests + verification + exit gate
```

WS0→WS2 are sequential and block everything. WS3 is the trunk (every surface needs companies + membership + `lib/company-access`). WS4 and WS5 parallelize (public read surface vs recruiter write surface — different services, different invariants). WS8 parallelizes with both once WS2/WS3 exist (worker arms + events module changes touch neither WS4 nor WS5 files). WS6 needs WS5 (panel context + barrel reads) and contains the scorer extension; WS7 needs WS6 (interviews hang off applications + auto-advance uses the transition method). WS9 last.

---

## WS0 — Pre-flight

Three audits, as their own commit:

### WS0.1 — Companies-stub ownership audit

Grep `src/` for every reader/writer of `companies` outside the jobs module (expected: none — Stage 7 kept it module-private) and inventory the jobs module's own touches (createJob company check, discovery joins, seed). Record which of these become the documented read-only exception (§1) and confirm no _write_ to `companies` remains jobs-side after WS3. Update the schema comment on `Company` (ownership note) in WS1.

### WS0.2 — Note-only checks (no code)

- `src/modules/company/` is empty (`.gitkeep`) — WS3 populates it.
- **Enum-addition lesson:** three `ALTER TYPE … ADD VALUE` this stage (`JobStatus.paused`, `PostType.job`, `ReportEntityType.company`). Additive and safe on PG 16, but **a new enum value must not be referenced by other statements in the same transaction** — Prisma runs each migration in one transaction, so the migration must not INSERT/UPDATE rows using the new values (seed does that later). Verify the generated SQL.
- **Migration lesson (Stages 4–7, four times now):** hand-review the WS1 diff for auto-generated `DROP`s of raw-SQL objects (FTS `tsv`, GIN indexes, trigram indexes, the Stage-7 CHECKs). `migration.test.ts` guards; keep it green.
- The Stage-7 `job.published → []` route carries the comment "Stage 8: notifications + search + company analytics" — WS2 flips it to `[NOTIFICATIONS, SEARCH_INDEXER]` (analytics deliberately omitted, §0). Confirm no test pinned the empty route as final (the Stage-7 event-bus test asserted "dispatches to nothing **without warning logs**" — that assertion inverts this stage).
- `mapCategory` precedence: the new `company.`/`interview.` prefixes join the explicit check **above** the generic rules (the Stage-7 WS0.2 note, same trap).

### WS0.3 — Factory prep

Add the seven new model mocks (§1 table) to `test/factories/prisma-mock.factory.ts` so WS3+ specs don't hand-roll them.

**Done when:** audit results recorded in the WS2 commit message; factory extension committed.

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

**Depends on:** WS0.

### WS1.1 — Enums

```prisma
enum CompanySize {
  only_me
  s1_5     // "1-5"
  s5_10
  s10_20
  s20_50
  s50_plus

  @@map("company_size")
}

enum CompanyType {
  startup
  smb
  enterprise
  education
  non_profit

  @@map("company_type")
}

enum InvestmentStage {
  seed
  series_a
  series_b
  growth
  ipo
  acquired

  @@map("investment_stage")
}

enum SocialPlatform {
  linkedin
  x
  instagram
  github

  @@map("social_platform")
}

enum CompanyMemberRole {
  admin
  moderator
  member

  @@map("company_member_role")
}

enum InterviewMode {
  online
  in_person

  @@map("interview_mode")
}

enum InterviewStatus {
  scheduled
  completed
  cancelled

  @@map("interview_status")
}
```

Additive values on existing enums: `JobStatus` + `paused`; `PostType` + `job`; `ReportEntityType` + `company` (WS0.2 same-transaction caveat).

### WS1.2 — Models

`Company` extension (expand/contract — every column nullable/defaulted; ownership comment updated to CompanyModule):

```prisma
model Company {
  id              String           @id @db.Uuid
  name            String           @db.VarChar(100)
  logoMediaId     String?          @map("logo_media_id") @db.Uuid
  bannerMediaId   String?          @map("banner_media_id") @db.Uuid          // Stage 8
  tagline         String?          @db.VarChar(160)
  description     String?          @db.VarChar(100)                          // Stage 8 — README bio ≤100
  industryTags    Json             @default("[]") @map("industry_tags") @db.JsonB
  size            CompanySize?                                               // Stage 8
  companyType     CompanyType?     @map("company_type")                      // Stage 8
  websiteUrl      String?          @map("website_url") @db.VarChar(100)      // Stage 8
  investmentStage InvestmentStage? @map("investment_stage")                  // Stage 8
  followerCount   Int              @default(0) @map("follower_count")        // Stage 8 denorm (nightly reconcile)
  isVerified      Boolean          @default(false) @map("is_verified")       // Stage 8 — V2 badge seam (D3 #1)
  createdBy       String           @map("created_by") @db.Uuid
  createdAt       DateTime         @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt       DateTime         @default(now()) @updatedAt @map("updated_at") @db.Timestamptz() // Stage 8
  deletedAt       DateTime?        @map("deleted_at") @db.Timestamptz()

  creator      User                  @relation("CompanyCreator", fields: [createdBy], references: [id])
  jobs         Job[]
  locations    CompanyLocation[]
  socialLinks  CompanySocialLink[]
  benefits     CompanyBenefit[]
  cultureMedia CompanyCultureMedia[]
  members      CompanyMember[]
  follows      CompanyFollow[]

  @@map("companies")
}
```

New models:

```prisma
model CompanyLocation {
  companyId String @map("company_id") @db.Uuid
  location  String @db.VarChar(120) // ≤10 app-enforced

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@id([companyId, location])
  @@map("company_locations")
}

model CompanySocialLink {
  companyId String         @map("company_id") @db.Uuid
  platform  SocialPlatform
  url       String         @db.VarChar(300)

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@id([companyId, platform]) // one link per platform
  @@map("company_social_links")
}

model CompanyBenefit {
  companyId String @map("company_id") @db.Uuid
  benefit   String @db.VarChar(80) // ≤15 app-enforced

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@id([companyId, benefit])
  @@map("company_benefits")
}

model CompanyCultureMedia {
  companyId String   @map("company_id") @db.Uuid
  mediaId   String   @map("media_id") @db.Uuid
  ordinal   Int      // atomic clear + batch-insert-by-ordinal (portfolio-blocks pattern); ≤10 app-enforced
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@id([companyId, ordinal])
  @@unique([companyId, mediaId])
  @@map("company_culture_media")
}

// §15.2 — the contextual-authorization table. Writes CompanyModule-only;
// read via src/lib/company-access (shared with EventsModule).
model CompanyMember {
  companyId String            @map("company_id") @db.Uuid
  userId    String            @map("user_id") @db.Uuid
  role      CompanyMemberRole @default(member)
  title     String?           @db.VarChar(80) // "Founder", "Engineer" — People-tab display
  createdAt DateTime          @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime          @default(now()) @updatedAt @map("updated_at") @db.Timestamptz()

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([companyId, userId])
  @@index([userId]) // "mine" listing + people-you-may-know intersection
  @@map("company_members")
}

model CompanyFollow {
  companyId String   @map("company_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([companyId, userId])
  @@index([userId])
  @@map("company_follows")
}

model Interview {
  id              String          @id @db.Uuid
  applicationId   String          @map("application_id") @db.Uuid
  scheduledAt     DateTime        @map("scheduled_at") @db.Timestamptz()
  durationMinutes Int             @default(30) @map("duration_minutes")
  mode            InterviewMode   @default(online)
  locationOrLink  String?         @map("location_or_link") @db.VarChar(500)
  assignedTo      String?         @map("assigned_to") @db.Uuid // interviewer (member) — README card field
  status          InterviewStatus @default(scheduled)
  notes           String?         @db.VarChar(1000)
  createdBy       String          @map("created_by") @db.Uuid
  createdAt       DateTime        @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt       DateTime        @default(now()) @updatedAt @map("updated_at") @db.Timestamptz()

  application JobApplication @relation(fields: [applicationId], references: [id], onDelete: Cascade)

  @@index([applicationId])
  @@index([status, scheduledAt]) // Upcoming/Completed/Cancelled tabs
  @@map("interviews")
}
```

Extensions to existing models: `Post` + `jobId String? @map("job_id")` (FK → jobs) + `companyId String? @map("company_id")` (FK → companies) + `@@index([companyId, createdAt(sort: Desc)])`; `Event.companyId` gains the FK relation + `@@index([companyId, startAt])`; `JobApplication` + `experienceLevelScore Int?` + `profileCompletenessScore Int?` + `interviews Interview[]`; `User` back-relations (`companyMemberships`, `companyFollows`).

### WS1.3 — Migration + appended raw SQL

1. Author via `prisma migrate diff` → `prisma/migrations/…_stage8_company/`; hand-review per WS0.2 (no FTS/trgm/CHECK drops; enum values not referenced in-transaction).
2. Append raw SQL:

```sql
-- README: "Duplicate company name → prevent creation" (soft-deleted names are reusable)
CREATE UNIQUE INDEX companies_name_live_uniq
  ON "companies" (lower("name")) WHERE "deleted_at" IS NULL;

-- New ATS breakdown columns share the 0–100 contract (arch §14.3 pattern)
ALTER TABLE "job_applications" ADD CONSTRAINT chk_application_scores_v1
  CHECK (("experience_level_score" IS NULL OR "experience_level_score" BETWEEN 0 AND 100)
     AND ("profile_completeness_score" IS NULL OR "profile_completeness_score" BETWEEN 0 AND 100));

ALTER TABLE "interviews" ADD CONSTRAINT chk_interview_duration
  CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 480);

ALTER TABLE "companies" ADD CONSTRAINT chk_company_follower_count
  CHECK ("follower_count" >= 0);
```

**Done when:** `npx prisma migrate deploy` applies on fresh testcontainers Postgres **and** the local dev DB; `migration.test.ts` extended to assert: the partial unique index (insert two live same-name companies → violation; soft-delete one → second insert succeeds), the two new CHECKs, the `paused`/`job`/`company` enum values, `posts.job_id`/`posts.company_id` + the company-posts index, the `events.company_id` FK, the `interviews` PK/indexes, `company_members` PK — and re-assert the Stage-3 FTS guard + all Stage-7 constraints.

---

## WS2 — Domain events, dispatcher routes & notification arms

**Depends on:** WS1.

### WS2.1 — Extend `DomainEventType` (`src/lib/domain/events/event-envelope.ts`)

```ts
  // Stage 8: Company & Recruiter Panel
  // company.created payload: { companyId (== entity_id), name, createdBy }
  // company.updated payload: { companyId, changedFields: string[] }
  // company.deleted payload: { companyId }
  // company.followed payload: { companyId, followerId } — activity log only (no notify, §0)
  // company.reported payload: { companyId, reporterId } — routed [] (reports table)
  | 'company.created'
  | 'company.updated'
  | 'company.deleted'
  | 'company.followed'
  | 'company.reported'
  // job.updated payload: { jobId (== entity_id), companyId, roleTitle,
  //   changedFields: string[] } — applicants notified only when non-empty (event.updated rule)
  // job.status_changed payload: { jobId, companyId, roleTitle, from, to } —
  //   indexer keeps the FTS doc active-only; closed does NOT notify (§0)
  // job.deleted payload: { jobId, companyId, roleTitle } — applicants notified
  //   ("Job posting has been closed"); indexer drops the doc
  | 'job.updated'
  | 'job.status_changed'
  | 'job.deleted'
  // application.status_changed payload: { applicationId, jobId (== entity_id for
  //   aggregation), roleTitle, companyId, from, to, targetUserId: applicantId }
  | 'application.status_changed'
  // interview.scheduled / interview.cancelled payload: { interviewId,
  //   applicationId, jobId, roleTitle, companyId, scheduledAt,
  //   targetUserId: applicantId }
  | 'interview.scheduled'
  | 'interview.cancelled'
```

### WS2.2 — Dispatcher routes (`dispatcher.worker.ts` — no new queues, no new injections)

```ts
// Stage 8: Company & Recruiter Panel
['company.created',            [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
['company.updated',            [QUEUES.SEARCH_INDEXER]],
['company.deleted',            [QUEUES.SEARCH_INDEXER]], // drops the doc (+ its jobs' docs)
['company.followed',           [QUEUES.ACTIVITY_LOG]],   // no notify (§0); counter is in the request path
['company.reported',           []],                      // moderation reads the reports table (MVP)
['job.updated',                [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
['job.status_changed',         [QUEUES.SEARCH_INDEXER]], // active→index, paused/closed→drop; no notify (§0)
['job.deleted',                [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
['application.status_changed', [QUEUES.NOTIFICATIONS]],  // NO activity log — §15.2 privacy (§0)
['interview.scheduled',        [QUEUES.NOTIFICATIONS]],
['interview.cancelled',        [QUEUES.NOTIFICATIONS]],
```

And **edit the Stage-7 line**: `['job.published', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]]` (was `[]`; company-analytics consumer deliberately omitted — §0, Appendix C #13).

### WS2.3 — Notification arms (`notification-fan-out.worker.ts`)

- **Single-recipient (`payload.targetUserId`) switch** gains `application.status_changed`, `interview.scheduled`, `interview.cancelled` (self-notify guard is generic — a recruiter advancing their own test application isn't notified).
- **Multi-recipient fan-out** (the batched event-attendees shape, recipients resolved at consume time, never in payloads):
  - `job.published` → `company_follows` of `payload.companyId`, batched; skip the actor. Aggregation `entity_type='company', entity_id=companyId` ("<company> posted a new job — and N others" collapses per company).
  - `job.updated` → applicants of the job (`job_applications`, batched) **only when `payload.changedFields` is non-empty** — the `event.updated` rule verbatim.
  - `job.deleted` → applicants of the job.
  - `event.created` **with `payload.companyId`** → company followers (extends the existing `event.created` arm; community-event behavior unchanged).
- `displayTextFor`: `application.status_changed` → `'updated your application status'`; `interview.scheduled` → `'scheduled an interview with you'`; `interview.cancelled` → `'cancelled your interview'`; `job.published` → `'posted a new job'`; `job.updated` → `'updated a job you applied to'`; `job.deleted` → `'closed a job you applied to'`.
- `mapCategory`: `company.`/`interview.` join the explicit prefix check → `'activities'`, above the generic rules (WS0.2).

**Done when:** `event-bus.test.ts` extended — a synthetic `application.status_changed` lands one `activities` notification on the applicant and bumps the counter; a synthetic `job.published` with two seeded followers creates both rows and skips the actor; `job.updated` with `changedFields: []` notifies no one; redelivery is idempotent; `job.published` now dispatches to two queues (inverting the Stage-7 "routes to nothing" assertion); `company.followed` reaches the activity log only.

---

## WS3 — Company core (`company.service.ts`, `members.service.ts` + `lib/company-access`)

**Depends on:** WS1, WS2.

### WS3.1 — Module skeleton + shared authz lib

```
src/lib/company-access/
  company-access.ts   // getCompanyRole(prisma, companyId, userId); assertRecruiter (admin|moderator ⇒ pass, else 403 not_company_recruiter); assertAdmin
src/modules/company/
  company.module.ts
  company.controller.ts        // public surface + admin panel routes
  company.service.ts           // WS3.2–3.5
  members.service.ts           // WS3.3
  people.service.ts            // WS4.1
  overview.service.ts          // WS4.2–4.4
  recruiting.service.ts        // WS5–WS6 orchestration
  interviews.service.ts        // WS7
  schemas/company.schema.ts    // + member/applicant/interview/share schemas
  index.ts                     // barrel: CompanyModule (services stay internal — nothing imports them)
```

All routes behind the global guards (auth + onboarding). Imports: jobs/content/events/profile/connections barrels, `lib/reports`, `lib/company-access`, media-validation helper, `EventDispatcher`, storage lib.

### WS3.2 — Create / read / update / delete company

- **`POST /companies`** — Zod: `name` 1–100 trimmed (required — README "at least the startup name"); optional `logoMediaId`/`bannerMediaId` (media check: owner + `kind='company_logo'|'company_banner'` + `ready`), `tagline` ≤160, `description` ≤100, `industryTags` ≤10 lowercased deduped, `size`, `companyType`, `websiteUrl` `.url()` ≤100, `investmentStage`, `locations` ≤10 deduped, `socialLinks` (≤1 per platform, `.url()`), `benefits` ≤15 deduped, `cultureMediaIds` ≤10 (owner + image/video kinds + ready). One `withTransaction`: name-uniqueness check (`lower(name)`, live rows — the partial index backstops the race ⇒ P2002 → `409 company_name_taken`), company row (UUIDv7), child rows, **creator's `company_members` row (`role='admin'`, title `'Founder'` default)**. Post-commit: emit `company.created`. `@RateLimit()` tight (companies are rare objects); Idempotency-Key honored by the global interceptor.
- **`GET /companies/mine`** — companies where viewer has `role='admin'`, live, newest first (no pagination — bounded small). Card DTO: banner/logo URLs, name, tagline, description, industryTags, followerCount, memberCount.
- **`GET /companies/:id`** — live company or 404. Header DTO: banner/logo, name, tagline, description, industryTags, locations, `employeeCount` (live `COUNT(company_members)`), `followerCount`, `isVerified` (always false in V1 — client renders the unverified badge, README edge), `viewer: { isFollowing, role }`, `mutualConnections: { count, preview: [≤3 {userId, name, avatarUrl}] }` (WS4.1 helper).
- **`PATCH /companies/:id`** — admin-only (`assertAdmin`). Full-replace semantics per provided field group (locations/socials/benefits/culture replaced atomically by ordinal — the portfolio-blocks pattern). Name change re-runs the uniqueness check. Emits `company.updated {changedFields}`.
- **`DELETE /companies/:id`** — admin-only, soft (`deleted_at`). Emits `company.deleted`. Jobs/search/profile effects per §0 (all pre-built predicates).

### WS3.3 — Members (`members.service.ts`)

- `GET /companies/:id/members` — recruiter-gated (the admin-panel view; the public view is WS4.1's People tab): members + role + title, keyset on `(created_at, user_id)`.
- `POST /companies/:id/members` `{userId, role, title?}` — admin-only; target exists + not deleted; upsert-style conflict ⇒ `409 already_member`.
- `PATCH /companies/:id/members/:userId` `{role?, title?}` / `DELETE …` — admin-only; **last-admin guard**: demoting/removing the only admin ⇒ `422 last_admin`. Members removal doesn't touch jobs they were hiring contact for (the contact card degrades per Stage-7 `hiringContact: null` handling — but see WS5.2's edit-time re-validation).
- No domain events (membership is admin-panel config; People tab reads live rows). Notifying an added member is Appendix C #7.

### WS3.4 — Follow toggle + counter + reconcile

- `POST /companies/:id/follow` — toggle on `company_follows` (create/delete, `{following: boolean}`), live-company-gated; same transaction increments/decrements `follower_count` (guarded `GREATEST(0, …)` on decrement). Emits `company.followed` on follow-on only. Double-tap race-safe (PK + toggle semantics, the save-toggle precedent).
- **Scheduler reconcile:** `follower_count` joins the nightly `counter.reconcile` sweep (`UPDATE companies SET follower_count = (SELECT COUNT(*) …) WHERE follower_count <> …`) — the platform convention for every denorm counter.

### WS3.5 — Report company

`POST /companies/:id/report {reason, detail?}` — live-company-gated; `lib/reports.fileReport` (`entityType='company'`, `communityId=null`); duplicate ⇒ success + warning; emits `company.reported`. Standard report rate-limit tier.

**Done when:** create round-trips every field group and the creator holds the admin row; duplicate live name 409 while a soft-deleted name is reusable (raced inserts prove the index backstop); wrong-kind/unowned media 422; PATCH replaces child collections atomically and emits `changedFields`; last-admin guard 422; follow toggles race-safe with the counter tracking exactly, and a manually skewed counter is corrected by the reconcile arm; DELETE hides the company (404) and its jobs from every Stage-7 seeker surface while applied-list tombstones survive; report is idempotent per reporter.

---

## WS4 — Public profile tabs (`people.service.ts`, `overview.service.ts`)

**Depends on:** WS3. Parallel with WS5.

### WS4.1 — People tab + mutual connections

- Connections barrel gains `connectedIdsAmong(viewerId, candidateUserIds): Promise<Set<string>>` (accepted connections only) if no existing method fits — one indexed query, no N+1.
- `GET /companies/:id/people` — two sections from one member read: **teamMembers** = all `company_members` joined to live users (avatar, name, headline, location, connectionCount, title, `viewer.isConnected`, `viewer.hasPendingRequest`) — **V1 full list** (Hatch-Pro gating is V2, dev plan verbatim); **peopleYouMayKnow** = the subset that intersects the viewer's connections (the README's definition: "connections of the user who work in the company"). Keyset on `(created_at, user_id)`; deleted users filtered.
- Mutual-connections preview (company header + card DTOs) = `connectedIdsAmong(viewer, memberIds)` count + first 3 profiles — computed in WS3.2's header assembly via this service.
- Connect actions ride the existing connections surface client-side (no company-module coupling — the Stage-7 hiring-contact-card precedent).

### WS4.2 — Jobs tab (public)

`GET /companies/:id/jobs` — the company's **`active`** jobs as standard Stage-7 seeker cards (signals, `viewer.isSaved/hasApplied/matchedKeywords`), via the jobs barrel `listActiveByCompany(viewerId, companyId, cursor)` (keyset `posted_at DESC, id DESC` on the Stage-7 `(companyId)` index). Draft/paused/closed never appear (README "Company with no jobs → 'No open positions'" = empty items).

### WS4.3 — Overview tab

- Content barrel gains `listCompanyRail(companyId, kind: 'highlight'|'post'|'blog', limit)` — published, `visibility='everyone'`, `posts.company_id = :id`, newest first (highlight = post ∪ blog union). Content controller gains the view-all route `GET /posts/company/:companyId?type=` (public, keyset).
- Events barrel gains `listUpcomingByCompany(companyId, limit)` (published, `start_at >= now()`, the new `(companyId, startAt)` index). View-all = `GET /events?companyId=` (WS8.3).
- `GET /companies/:id/overview` assembles: `highlights[≤10]`, `posts[≤10]`, `blogs[≤10]`, `events[≤10]`, `communities: []` (deferred, §0 — the field ships so the client contract is stable; Appendix C #6).

### WS4.4 — About tab

`GET /companies/:id/about` — description, industryTags, locations, size, companyType, investmentStage, websiteUrl, socialLinks, benefits, cultureMedia (CDN URLs — culture media is public brand content, unlike résumés), followerCount, memberCount. Mission/Vision have no source field (README About lists them; the creation form doesn't) — omitted, Appendix C #5.

**Done when:** People sections compute correctly for a seeded graph (viewer connected to 2 of 5 members ⇒ preview count 2, PYMK = those 2, team = 5); a deleted member's user vanishes; the Jobs tab shows active only (paused/draft/closed seeded siblings absent); overview rails return share-card posts and the company event, empty rails as `[]` not errors; about round-trips every form field.

---

## WS5 — Recruiter job panel (`recruiting.service.ts` + jobs-barrel extensions)

**Depends on:** WS3. Parallel with WS4. Every route here: `assertRecruiter` first (admin **or** moderator, §15.2), then the barrel.

### WS5.1 — Jobs-barrel write extensions (`src/modules/jobs/jobs.service.ts`)

- `updateJob(jobId, patch)` — same Zod core as `createJob` (all fields optional; salary refine re-run against the merged row; skills/locations replaced atomically). Computes `changedFields` (material fields only: roleTitle, employmentType, workMode, salary block, locations, skills, description, visaSponsorship, urgency, hiringContactId). Emits `job.updated`. Editing never resets `posted_at`.
- `setJobStatus(jobId, to: 'active'|'paused'|'closed')` — legal moves: `draft→active` (publish: set `posted_at` once, emit `job.published`), `active→paused`, `paused→active` (resume — `posted_at` unchanged, §0), `active|paused→closed`; anything else `409 illegal_status_change`. Non-publish moves emit `job.status_changed {from, to}`. Closed is terminal (re-opening = new job; Appendix C #11).
- `deleteJob(jobId)` — soft delete; emits `job.deleted` (the applicant fan-out + doc drop). Idempotent (already-deleted ⇒ no-op).
- `createJob` gains nothing — but the **`paused` visibility sweep** lands here: detail/saved relax `status IN ('active','closed')` → `IN ('active','closed','paused')`; apply guard gains `paused ⇒ 409 job_paused`; feed/recommendations/company-jobs-tab/search predicates stay `= 'active'` (they already are — asserted, not edited).

### WS5.2 — Panel endpoints (company module)

- `POST /companies/:id/jobs` — the endpoint `createJob` has waited for since Stage 7: `assertRecruiter` → **hiring-contact membership check** (§0: `hiringContactId` must be a member of this company; also re-validated on edit when the field changes) → `JobsService.createJob({...dto, companyId: id})`. `status: 'draft'|'active'` per the README Post flow. Idempotency-Key + `@RateLimit()`.
- `PATCH /companies/:id/jobs/:jobId` — job must belong to `:id` (else 404 — never leak other companies' job existence); → `updateJob`.
- `POST /companies/:id/jobs/:jobId/status {to}` → `setJobStatus` (publish draft / pause / resume / close — the README admin actions).
- `DELETE /companies/:id/jobs/:jobId` → `deleteJob` (README "Delete job with applications → notify applicants" rides the WS2.3 arm).
- `GET /companies/:id/jobs/panel?tab=all|active|draft|closed|paused&window=7|30|90|all&cursor=` — barrel `listJobsForPanel`: the company's jobs (incl. soft-visible states), tab = status filter, window = `created_at >= now()-Nd`, keyset `(created_at, id) DESC`. Panel card: role title, status, urgency, applicant count, posted/created dates, hiring contact.
- `GET /companies/:id/jobs/:jobId/summary` — admin job detail header: the job + read-time counts (`total`, `underReview`, `shortlisted`, `interviewed`, `offered`, `rejected` — one `GROUP BY status`), and the first 3 applicants as preview cards (WS6.1 shape).

### WS5.3 — Preference arms light up (jobs module, `discovery.service.ts`)

The three Stage-7 stored-only dimensions join the feed's soft-dimension AND (§0): `investment_stage` (exact enum match), `markets` (jsonb `?|` overlap on lowercased `industry_tags`), `company_size` (the bucket-overlap mapping constant, exported for its unit spec). `experience` stays dormant (documented in the schema comment). No contract change — the columns have accepted these values since Stage 7.

### WS5.4 — Share job (`recruiting.service.ts` + content barrel)

`ContentService.createJobCard(tx, authorId, jobId, companyId, communityId?)` — the `createEventCard` twin (`post_type='job'`, no text, `visibility` per audience, no `post.published` emission, §0). `POST /companies/:id/jobs/:jobId/share {audience: 'everyone'|'connections', communityIds? ≤5}` — recruiter-gated, job `active`-gated (409 otherwise): one feed post with the audience visibility + one `visibility='everyone'` post per community **that passes the existing community posting-access check** (member + posting rights); per-community results in the response (`{communityId, ok, postId?|reason}`), non-atomic by design. Feed/community card hydration: posts with `job_id` join `jobs`+`companies` (read-only) to render the job card; a deleted/closed/paused underlying job renders the card in its "no longer available" state (status rides the join — README "Job deleted → remove references").

**Done when:** the 403 matrix holds on every panel route (non-member, plain `member` role, admin **of another company**); create-publish sets `posted_at` once and lands the job in a follower's notifications + the seeker feed; editing salary notifies the two seeded applicants while an empty-diff edit notifies no one; pause removes the job from feed/search/company tab but detail renders `paused` and apply returns `409 job_paused`; resume restores it with the original `posted_at`; delete tombstones the applied list, notifies applicants, and drops the FTS doc; the panel tabs/windows filter correctly; a non-member hiring contact is rejected at create and at edit; share creates the feed post + community posts with per-community failures reported; the shared card hydrates and degrades when the job is closed.

---

## WS6 — Applicants & pipeline (`recruiting.service.ts` + ATS v1)

**Depends on:** WS5.

### WS6.1 — Applicant list (ranked)

Jobs barrel `listApplicants(jobId, {status?, cursor, limit})` — `ORDER BY match_score DESC NULLS LAST, applied_at DESC, id DESC` (the Stage-7 `(job_id, match_score DESC)` index; keyset cursor encodes the triple; NULLS LAST because the worker may lag the apply by seconds). Status filter = the README tags (`all` default; `new`=`applied`). Company route: `GET /companies/:id/jobs/:jobId/applicants` — `assertRecruiter` + job-ownership check → barrel → card DTO: avatar, name, headline, current role (latest experience), `matchScore`, status, appliedAt. Deleted applicant account ⇒ card renders `profile: null` ("Profile unavailable").

### WS6.2 — Applicant detail + status transitions

- `GET /applications/:id` (recruiter view) — resolve application → job → company, `assertRecruiter` on **that** company. Assembly per §0: profile-barrel snapshot (`getApplicantSnapshot(userId)` added to the profile barrel if the existing read doesn't fit: name/headline/location/connectionCount/about/skills/top-3 experiences/top-3 educations/socialLinks/published-portfolio cards), résumé `presignDownload` URL (5-min TTL) from the **snapshot** media id, cover letter, five-part score breakdown, status, interviews. Degradations: deleted user ⇒ `profile: null`; purged média ⇒ `resumeUrl: null`.
- `PATCH /applications/:id/status {to}` — `assertRecruiter` → barrel `updateApplicationStatus`: transition legality per §0 (forward or →`rejected`; terminal states locked ⇒ `409 illegal_transition`; same-status no-op). Emits `application.status_changed` → applicant notified (WS2.3). First transition flips the Stage-7 `screeningStarted` signal for free.
- The applicant's own applied list (Stage 7) shows the updated status automatically (`application.status` was always in that DTO).

### WS6.3 — ATS scorer v1 (`src/lib/ats/scoring.ts` + worker)

Per §0: `AtsSeekerInput` gains `hasAvatar`, `educationCount`, `experienceCount`, `socialLinkCount` (completeness inputs; skills/portfolios/roleProfiles already there); new pure components `profileCompletenessScore` (fixed checklist weights summing to 100) and `experienceLevelScore` (seniority-band table: title-token band vs `role_profiles.experience_level` band → 100/60/20, no-signal ⇒ 50); `ATS_WEIGHTS` v1 `{skill: .4, roleFit: .2, portfolio: .2, experience: .1, completeness: .1}`; `AtsScores` gains the two fields. `AtsScoringWorker` loads the extra counts (same read batch) and the UPDATE writes five columns. Determinism unchanged (no I/O/Date/randomness). Golden fixtures re-pinned (§0 — the blend changed; the spec documents each expected integer's derivation). **No rescore of existing rows** — old applications keep v0 scores + null new columns (client hides those bars); seed re-scores its own fixtures (WS9.1).

**Done when:** ranked order proven on a seeded score spread incl. an unscored (NULL) application sorting last; status filters partition; the full transition matrix (legal forward moves, reject-from-anywhere, terminal locks, same-status no-op) is spec'd and each real transition lands exactly one applicant notification; applicant detail assembles every section and degrades (deleted user / purged media); the seeker's own surfaces still never contain scores; scoring v1 golden fixtures pin exact integers for: complete profile (completeness 100), empty profile floor, senior-title vs junior-applicant (20), title without seniority token (50), and the full blend; worker writes all five columns and redelivery is a no-op.

---

## WS7 — Interviews (`interviews.service.ts`)

**Depends on:** WS6 (auto-advance uses `updateApplicationStatus`).

- `POST /applications/:id/interviews {scheduledAt, durationMinutes?, mode, locationOrLink?, assignedTo?, notes?}` — `assertRecruiter` (via application → job → company); application non-terminal (`rejected`/`offered` ⇒ `409 application_terminal`); `scheduledAt` in the future; `assignedTo` (when present) must be a member of the company. One transaction: **conflict check** (§0 — overlapping `scheduled` interviews for the same candidate _or_ same assignee within this company, `SELECT … FOR UPDATE` on the candidates' sibling rows ⇒ `409 interview_conflict`), insert (UUIDv7), auto-advance the application to `interview` when below it (same tx, emits `application.status_changed`). Post-commit: `interview.scheduled` → candidate notified. Idempotency-Key + `@RateLimit()`.
- `PATCH /interviews/:id {status?, scheduledAt?, durationMinutes?, assignedTo?, notes?, locationOrLink?}` — recruiter-gated. Reschedule re-runs the conflict check; `status` moves `scheduled→completed|cancelled` only (409 otherwise); cancelling emits `interview.cancelled` → candidate notified. Completed/cancelled rows are frozen (no further PATCH except notes).
- `GET /companies/:id/interviews?tab=upcoming|completed|cancelled&cursor=` — recruiter-gated; `upcoming` = `scheduled` ordered `scheduled_at ASC`; the other tabs `DESC`. Card: candidate (name/headline/connectionCount — the README card), job role, scheduledAt + duration, assignee, status. Also `GET /applications/:id/interviews` (the applicant-detail section, same rows).
- The **seeker** sees their interviews only through notifications in V1 (no seeker interviews endpoint — the README candidate flow is "receives invitation"; a seeker-side list is Appendix C #16).

**Done when:** schedule → candidate notified + application auto-advanced (one status event, not two, when already `interview`); exact-overlap and partial-overlap both 409 for same-candidate and same-assignee while a back-to-back slot (end == start) passes; cross-company overlap does **not** conflict (§15.2 isolation — proven with two seeded companies interviewing the same candidate); reschedule re-checks; cancel notifies and freezes; tabs partition by status and order correctly; terminal application ⇒ 409.

---

## WS8 — Search buckets & company events

**Depends on:** WS2 (routes), WS3 (`lib/company-access`). Parallel with WS4–WS6.

### WS8.1 — Search indexer arms (`search-indexer.worker.ts`)

- `company.created`/`company.updated` → upsert `entity_type='company'`: title = name; body = tagline + description + industry tags + locations. `company.deleted` → delete the company doc **and** its jobs' docs (one `deleteMany` on the job ids — a deleted company's jobs are invisible everywhere, §0).
- `job.published` → upsert `entity_type='job'`: title = role title; body = skills + locations + company name + first ~500 chars of description; `author_id` = hiring contact (mirror convention). `job.updated` → re-upsert **only if still active** (re-read guards state drift). `job.status_changed` → `to='active'` (resume) re-indexes; `to∈{paused,closed}` deletes the doc. `job.deleted` → deletes.

### WS8.2 — Search buckets (`search.service.ts` + schema)

`GET /search?q=&type=` gains `company` and `job`: company hits (all live — docs are dropped on delete) return the company card summary (id, name, logo URL, tagline, followerCount); job hits (docs exist only while active — WS8.1 is the visibility filter) return the id + title + company name; the client fetches the full Stage-7 card/detail by id. Both join their base tables at query time to re-verify liveness (belt over the doc-drop suspenders — the events-bucket precedent).

### WS8.3 — Company events (events module)

- Event create/update Zod gains optional `companyId`; when present (create, or update changing it): company live + `getCompanyRole ∈ {admin, moderator}` ⇒ else 403 (`lib/company-access` — **no CompanyModule import**, §0).
- `GET /events` gains the `companyId` filter param (the new `(companyId, startAt)` index); the Overview rail's view-all target.
- `event.created` fan-out extension is WS2.3's; the events FTS doc body is unchanged (company name in event search is Appendix C #17).

**Done when:** publishing a job makes it findable via `type=job` and pausing/closing/deleting removes it; company search finds by name/tag/location and deletion removes company + job docs together; a company event requires recruiter role (403 matrix), lists under `?companyId=`, appears in the overview rail, and notifies a follower; community-event behavior is untouched (regression).

---

## WS9 — Seed, tests, verification & exit gate

**Depends on:** all prior.

### WS9.1 — Seed additions (`prisma/seed.ts`)

Idempotent upserts on the Stage-7 graph: **Hatch Demo Labs** upgraded to full chrome (banner + description + size `s10_20` + type `startup` + website + investment stage `series_a` + 2 locations + 3 social links + benefits + 2 culture media); **members** — primary demo user `admin/Founder`, the stale hiring contact `moderator/Recruiter`, two plain members with titles (People-tab fixture); a **second live company** ("Nimbus Analytics", different admin — the mine-list + cross-company-403 + cross-company-interview fixtures); **follows** — several seeded users follow Demo Labs (the `job.published` fan-out demo; counter matches); **pipeline states** — the seeded applications spread across `under_review`/`shortlisted`/`interview`/`rejected` (via the barrel method so events/notifications exist) and **re-scored with scorer v1** (five columns, matching worker output); one **interview** per tab (scheduled/completed/cancelled) with an assignee; a **paused** job (panel + seeker-semantics demo); a **share card** for the Backend Engineer job (feed post + one community post via `createJobCard`); a **company event** under Demo Labs (overview rail + follower notification fixture); one pending **company report**.

### WS9.2 — Unit tests (`*.spec.ts` colocated)

- `company.service.spec.ts` — create validation matrix (name required/duplicate/soft-deleted-name-reuse, URL refine, media kind/owner checks, tag caps), creator-admin row, PATCH replace semantics + `changedFields`, delete effects, follow toggle + counter arithmetic, report idempotency.
- `members.service.spec.ts` — add/patch/remove matrix, last-admin guard, 409 duplicate, title/role updates.
- `people.service.spec.ts` — team/PYMK partition, mutual-preview derivation, deleted-user filtering.
- `overview.service.spec.ts` — rail assembly (limits, empty rails, communities `[]` contract).
- `recruiting.service.spec.ts` — the 403 matrix (member role / non-member / other-company admin), hiring-contact membership rule (create + edit), panel tab/window WHERE arms, share flow (audience visibility, per-community results, inactive-job 409), applicant-list ranking + NULLS LAST, applicant-detail assembly + degradations, transition matrix.
- `interviews.service.spec.ts` — conflict matrix (same-candidate / same-assignee / back-to-back pass / cross-company pass), auto-advance semantics, status-move legality, terminal-application guard.
- Jobs module specs extended — `updateJob` validation + `changedFields`, `setJobStatus` legality matrix + `posted_at` invariants, `deleteJob` idempotency, paused visibility/apply guards, the three new preference arms + the size-bucket mapping table, `listApplicants` keyset.
- `lib/ats/scoring.spec.ts` — re-pinned golden fixtures + the new component edge cases (§WS6.3 list) + weights-sum sanity.
- `lib/company-access` spec — role lookup + 403 throw shape.
- Worker specs extended — fan-out: new single-recipient arms, follower fan-out (batching, actor skip), applicant fan-out (`changedFields` gate), `mapCategory` precedence; search indexer: company/job arms incl. active-only rule and the company-delete cascade; ATS worker: five-column UPDATE; scheduler: follower reconcile; activity worker: `company.created/followed` arms + **absence** of status-change/interview arms (privacy pin).
- Content/events specs extended — `createJobCard` shape (no event emission), `listCompanyRail`, job-card hydration degradation; event `companyId` authz + filter.

### WS9.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- **`company.test.ts` (new) — the recruiter loop end-to-end:** create company (dup-name 409 → unique name 201, creator is admin) → non-member hits panel ⇒ 403; added `member` role ⇒ still 403; `moderator` ⇒ 200 → create job draft → publish (posted_at set; seeded follower gets the `activities` notification; job findable via `type=job` search) → seeker (Stage-7 flow: preferences + résumé) applies → applicant appears ranked with five scores via the real bus → `investment_stage`/`markets`/`company_size` preference arms filter the seeker feed against the now-real company columns → recruiter advances applied→under_review→shortlisted (applicant notified each hop; illegal backward move 409) → schedule interview (auto-advance to `interview`; conflicting slot 409; cross-company same-candidate slot passes) → cancel ⇒ applicant notified → edit job salary ⇒ applicant notified; empty-diff edit ⇒ silence → pause ⇒ gone from feed/search/company tab, detail `paused`, apply 409, resume restores → share ⇒ feed post + community post exist, card hydrates → follow toggle + counter + reconcile correction → applicant detail carries résumé presign URL + breakdown; seeker's own applied list still shows no scores → delete job ⇒ applicants notified, tombstone in applied list, doc dropped → delete company ⇒ 404 everywhere, second company unaffected.
- `event-bus.test.ts` (extend) — WS2 routing incl. the flipped `job.published` route.
- `migration.test.ts` (extend) — WS1.3 assertions + FTS guard.
- `jobs.test.ts` (extend, small) — `paused` seeker semantics regression alongside the existing closed-job cases.

### WS9.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy          # testcontainers + local dev DB
docker build -f infra/docker/Dockerfile.api .
docker compose -f infra/docker/docker-compose.yml up -d
```

Manual (`npm run dev`, three authed sessions — A = company admin/recruiter, B = seeker with a parsed résumé, C = follower):

1. A: `GET /companies/mine` empty → create Demo-style company (logo/banner via presign, full form) → mine lists it; duplicate name 409. Company appears in search; profile header shows unverified badge, employee count, C's mutual-connections preview.
2. A adds a moderator + two members with titles → People tab groups; C (connected to one member) sees them under People-You-May-Know; last-admin demote blocked.
3. C follows (+ counter bumps; unfollow/refollow toggles). A creates a draft job (non-member hiring contact rejected; member accepted) → publishes → C's Activities tab: "posted a new job"; job in B's feed and `type=job` search.
4. B applies (Stage-7 flow). A opens the panel → tabs/time filters; job summary counts; applicants ranked with the four breakdown bars (+ overall); applicant detail shows profile, résumé (presigned view), cover letter; B's own applied list shows status but never scores.
5. A: Shortlist → B notified; illegal backward move 409; Schedule Interview → status auto-advances, B notified; overlapping second interview 409; same slot at the second company succeeds; cancel → B notified; Interviews tabs track.
6. A edits the salary → B notified ("updated a job you applied to"); pause → job vanishes from B's feed/search, detail renders paused, apply 409; resume restores with the original posted date.
7. A shares the job (everyone + one community) → the card renders in the home feed and the community; closing the job degrades the card.
8. A creates a company event → overview Events rail + C notified; `GET /events?companyId=` lists it. Overview Posts rail shows the share card.
9. A deletes the job → B's applied list shows "Position closed", B notified, search doc gone. A deletes the company → profile 404s, remaining jobs hidden, B's tombstone survives. `GET /api/docs` lists every new endpoint.

### WS9.5 — Exit gate checklist (dev-plan Stage 8 gate + stage-specific)

- [ ] Migration applies clean; partial unique name index, new CHECKs, enum additions, `posts.job_id/company_id`, `events.company_id` FK asserted; FTS guard + all Stage-7 constraints still green.
- [ ] **Contextual authorization (§15.2)** — every job-write and applicant-view 403s for non-recruiters, plain members, and other companies' admins (unit matrix + integration); seekers never reach applicant data; no recruitment data on any public surface (activity-log absence pinned).
- [ ] **Company CRUD + profile tabs** — full form round-trips; Overview/People/Jobs/About assemble per README (communities rail `[]` documented); duplicate live name blocked; unverified badge contract; mutual-connection previews correct.
- [ ] **Follow** — toggle + denorm counter + nightly reconcile; followers notified on `job.published` and company `event.created`; no feed injection (documented V2 seam).
- [ ] **Job panel** — create through the Stage-7 barrel endpoint-ified; edit/pause/resume/close/delete with correct events, `posted_at` invariants, and applicant notifications (edit-with-changes + delete notify; empty-diff and close stay silent); `paused` seeker semantics (hidden from discovery, readable detail, `409 job_paused`).
- [ ] **Applicants ranked by ATS** — `match_score DESC NULLS LAST` keyset on the Stage-7 index; status filters; applicant detail assembles profile/résumé(presigned)/cover/five-score breakdown and degrades (deleted user, purged media).
- [ ] **Status pipeline** — forward/reject-only transitions enforced; every transition emits `application.status_changed` and notifies the applicant; `screeningStarted` lights up; terminal states locked.
- [ ] **ATS v1** — experience-level + profile-completeness components deterministic with re-pinned golden fixtures; five columns written via the real bus; old applications untouched (null new columns); weights isolated in `ATS_WEIGHTS` pending product review.
- [ ] **Interviews** — schedule/track with the company-scoped conflict rule (cross-company isolation proven), auto-advance, cancel notifications, tab partitions.
- [ ] **Share job** — `post_type='job'` card projections (feed + communities, posting-access enforced, per-community results); hydration degrades with the job's state; **share-as-post creates a post** (dev-plan test verbatim).
- [ ] **Company events** — `events.company_id` FK + authz'd create path + list filter + follower notification; Stage-6 community events regression-clean.
- [ ] **Search** — company + job buckets live; jobs indexed only while active; company deletion cascades doc removal. (Closes Stage 7's deferred job indexing.)
- [ ] **Stage-7 preference arms lit** — `investment_stage`/`markets`/`company_size` filter against real company columns (bucket mapping unit-proven); `experience` documented dormant.
- [ ] Events typed + routed per WS2 (empty routes documented); no new queues; `mapCategory` precedence proven.
- [ ] Seed exercises the full hiring loop end-to-end for demo.
- [ ] Full CI green: lint → typecheck → unit → integration → pytest (sidecar untouched but re-run) → migrate deploy → docker build. All Stage 0–7 suites stay green.

**Dev-plan exit gate:** _end-to-end hiring loop — company created → job posted → seeker applies (Stage 7) → recruiter reviews/ranks/advances → applicant notified → interview scheduled._

---

## Appendix A — New/changed files at a glance

**New module** — `src/modules/company/` (controller; services: company/members/people/overview/recruiting/interviews; schemas; barrel).

**New lib** — `src/lib/company-access/` (shared §15.2 role check — used by CompanyModule + EventsModule).

**Changed** — `prisma/schema.prisma` (+ `…_stage8_company` migration w/ raw-SQL partial unique + CHECKs); `src/lib/domain/events/event-envelope.ts`; `src/workers/dispatcher.worker.ts` (routes only — no new queues); `src/workers/notification-fan-out.worker.ts` (single- + multi-recipient arms); `src/workers/search-indexer.worker.ts` (company/job arms); `src/workers/scheduler.worker.ts` (follower reconcile); `src/workers/ats-scoring.worker.ts` (five columns); `src/lib/ats/scoring.ts` (v1 components + weights); `src/modules/profile/` (activity arms + applicant-snapshot barrel read); `src/modules/jobs/` (barrel write/read extensions, paused semantics, preference arms, applicant reads); `src/modules/content/` (`createJobCard`, `listCompanyRail`, `GET /posts/company/:id`, job-card hydration); `src/modules/events/` (`companyId` authz/filter/barrel read); `src/modules/connections/` (`connectedIdsAmong` barrel read); `src/modules/search/` (two buckets); `src/app.module.ts`; `prisma/seed.ts`; `test/factories/prisma-mock.factory.ts`; `test/integration/{migration,event-bus,jobs}.test.ts` + new `company.test.ts`.

**Deliberately untouched** — `resume-service/`; queue registration (`queues.ts`/`queue.module.ts` — no new queues or workers); `.env`/compose/CI topology; the applicant-privacy activity-log stance.

**Dependencies** — none added.

## Appendix B — Edge-case coverage map (README Company + recruiter edges → where handled)

| Edge case                                                   | Handled in                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| No companies for user → "Create a Company" empty state      | WS3.2 `GET /companies/mine` `[]` contract                                            |
| Company creation fails → retry                              | Global Idempotency-Key interceptor (safe replay)                                     |
| Missing required fields → block                             | WS3.2 Zod (name required; the rest optional per form)                                |
| Duplicate company name → prevent                            | WS3.2 check + WS1.3 partial unique (race-proof); **arch §15.6 conflict flagged C#3** |
| Invalid website URL → validation                            | WS3.2 Zod `.url()` ≤100                                                              |
| Job published without recruiter → block                     | Stage-7 NOT NULL + WS5.2 membership check                                            |
| Unauthorized job edit / applicant view → 403                | `lib/company-access` + WS5/WS6 (§15.2 matrix)                                        |
| Applicant profile unavailable → hide profile                | WS6.1/6.2 `profile: null` degradation                                                |
| Resume missing → disable preview                            | WS6.2 `resumeUrl: null` (purged media)                                               |
| Interview time conflict → block                             | WS7 conflict rule (`409 interview_conflict`)                                         |
| Job deleted → remove references / notify applicants + close | WS5.1 `job.deleted` + WS2.3 applicant fan-out + Stage-7 tombstones + WS8.1 doc drop  |
| Edit job after applications → allow + notify                | WS5.1 `changedFields` + WS2.3 gate                                                   |
| Company removed → redirect user                             | WS3.2 soft delete → 404 + pre-built Stage-7 predicates + WS8.1 doc cascade           |
| Company not verified → unverified badge                     | `is_verified=false` V1 contract (D3 #1, C#2)                                         |
| Follow already-followed → toggle                            | WS3.4 toggle semantics                                                               |
| Follower count refresh                                      | WS3.4 denorm + nightly reconcile                                                     |
| Company with no jobs → "No open positions"                  | WS4.2 empty items                                                                    |
| Company with no employees → empty state                     | WS4.1 empty sections                                                                 |
| Hiring Paused                                               | WS5.1 status machine + seeker semantics (§0)                                         |
| Job panel tabs + 7/30/90/all filters                        | WS5.2 panel WHERE arms                                                               |
| Status pipeline + applicant notified                        | WS6.2 + WS2.3                                                                        |
| Interview assigned-to + duration on cards                   | WS1.2 columns + WS7 DTOs                                                             |
| Share job to everyone/connections/communities               | WS5.4 (posting-access enforced, per-community results)                               |
| Applicant "New" filter tag                                  | WS6.1 status mapping (`new`=`applied`)                                               |
| Match-score breakdown bars                                  | WS6.3 scorer v1 (experience + completeness added)                                    |
| Report company                                              | WS3.5 (`ReportEntityType.company`)                                                   |
| Duplicate company claim                                     | V2 (no claim flow) — C#3                                                             |
| Mission/Vision on About                                     | No source field — omitted, C#5                                                       |

## Appendix C — Open items flagged for product (do not block build)

1. **ATS weights v1 + experience-level heuristic** — `{skill .4, roleFit .2, portfolio .2, experience .1, completeness .1}` and the seniority-token band table are our v0 of the spec's four-bar breakdown; jobs still have no explicit experience-requirement field, so titles are the only signal (no token ⇒ neutral 50). The D2 fairness review now has five stored components as its audit surface. Old applications are not rescored — confirm that's acceptable for early recruiters, or a one-off backfill script re-runs the pure scorer.
2. **Verification badge (dev-plan D3 #1)** — `is_verified` ships false; the README's V2 flow (website URL + Hatch moderator approval) needs criteria + an admin surface.
3. **Duplicate company names** — README says prevent; arch §15.6 said allow. We prevent (case-insensitive, live rows). Real-world homonyms (two "Acme Labs") will collide — revisit with the V2 claim/verification flow.
4. **Company-size list mismatch** — the job-preference buckets (Stage 7 spec: 1-10/…/5000+) and the company form buckets (README: Only me/…/50+) disagree; the WS5.3 overlap mapping bridges them, but everything above pref "51-200" collapses onto `50+`. Aligning the two lists is a product call.
5. **Mission / Vision** — the About tab lists them; no creation-form field exists. Add columns + form fields, or drop from the tab.
6. **Associated-communities rail** — no spec flow associates a community with a company. Options: `communities.company_id` set at community create/edit by a company admin, or an admin-panel "link community" action. Deferred; overview ships `communities: []`.
7. **Member management consent & grouping** — V1 admins add members unilaterally (no invite/accept), and Founders/Employees/Contributors is free-text `title`. Decide on a consent flow (notification + accept) and whether the grouping becomes an enum.
8. **Posting as a company** — Overview Posts/Blogs rails are backed by `posts.company_id`, populated in V1 only by share-job cards. Company-authored posts (and the "new post → followers" notification arch mentions) are the V2 content feature this column seams.
9. **New-follower notification** — companies aren't notified when followed (noise at scale). One fan-out arm if wanted.
10. **Backward pipeline transitions** — forward/reject-only in V1; no un-reject/un-offer. Confirm recruiters don't need correction moves (an audit-logged override is the likely v2).
11. **`closed` semantics** — closing doesn't notify applicants (README mandates notify on _delete_ only) and is terminal (re-open = new posting). Confirm both.
12. **Share-job caps & note** — ≤5 communities per share, no free-text note on the card (README screen shows none). Multi-community _regular_ posting remains V2.
13. **Company analytics** — arch §17 names a company-analytics consumer; no README surface consumes rollups, so Stage 8 derives admin metrics at read and routes nothing to ANALYTICS. The rollup-worker pattern (Stage 5) is ready when a dashboard is designed.
14. **Screening questions / answers** — "answers" appear in arch §15.4 and the old apply flow ("additional questions if set by recruiter"), but the Create-Job form defines none. Additive later: `job_questions` + `application_answers` + apply-payload extension. Applicant detail ships without the section.
15. **No public company directory** — discovery is search + job cards + mine-list (README-faithful). A browse/directory endpoint is trivial if product wants one.
16. **Seeker-side interviews** — candidates learn of interviews via notifications only; no `GET /jobs/interviews` seeker list in V1. One endpoint if the client designs the surface.
17. **Company name in event search** — company events index like any event (title/description/venue/tags); the company name isn't in the FTS body. One indexer line if "search events by company" is wanted.
18. **Responsiveness v1 (dev-plan D3 #5)** — `application.status_changed` timestamps now exist, so the real metric ("how fast hiring contacts act") is computable. The Stage-7 v0 predicate (7-day activity) still drives `only_responsive`/`recruiterActive`; swapping is the documented one-liner once thresholds are chosen.
19. **"About The Job" length** — README caps the description at 100 chars; Stage 7 shipped ≤10,000 (arch §14.1). Kept at 10,000 (a 100-char job description is a tagline); confirm.
20. **Company events & follower noise** — every company event notifies all followers (no digest/cap). Fine at MVP scale; the hourly aggregation collapses per company, but a per-company mute is a plausible fast-follow.

---

_End of Stage 8 implementation plan._
