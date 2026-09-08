# Hatch — Stage 9: Work Section (Social & Engagement Layer) — Implementation Plan

> **Source documents:** `Implementation_stage_7_hatch.txt` **§17** (Work Section v1.1 — vouch system §17.1, recommendation-engine feed §17.2, creator analytics §17.3, "Missing Piece" intent tags §17.4, community sharing §17.5, API catalog §17.6, phases §17.8, open questions §17.10 — the direct product source), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 9 section — goal/workstreams/events/tests/exit gate, added 2026-07-11; **not** in `Hatch_Architecture.md`), the `hatch_work_compressed.pdf` mockups (work-card layout "Vouched by 8 · Viewed 234", per-skill micro-references — summarized in the dev plan; the "Verified · score 87" badge belongs to the separate AI verification initiative, not this stage), and the prior plans [implementation_plan_stage7.md](./implementation_plan_stage7.md) / [implementation_plan_stage8.md](./implementation_plan_stage8.md).
>
> **Prerequisite:** Stages 0–8 implemented and verified (441 unit tests / 36 suites, company + jobs + event-bus + migration integration suites green, lint + typecheck clean). As-built seams this stage consumes: a **work is a `posts` row with `post_type='work'`** + 1:1 `portfolios` detail row (PK `post_id`; title/short_description/work_type/cover/links) + ordered `portfolio_blocks` + `portfolio_contributors` — owned by the **content** module (`PortfolioService`, 4h `EDIT_WINDOW_MS`, `MAX_PORTFOLIOS_PER_USER=20`, emits `work.published`); posts carry the denorm counters (`like_count` etc.) maintained by `PostCountersWorker` (`QUEUES.POST_COUNTERS`) with the nightly `counter.reconcile` arm in `SchedulerWorker` (03:00); the shared visibility SQL `postVisibilityPredicate` in `src/lib/content/visibility.ts` (blocks, mutes, suspended authors, community scoping); `FeedService.home/communityFeed` keyset conventions (base64url `${createdAt}|${id}` cursor, `limit+1` fetch, `buildPage` hydration incl. a `portfolios` LEFT JOIN already); the shared community-membership lib `src/lib/community/membership.ts` (`isActiveCommunityMember`, `assertCanPostInCommunity`); `CommunityAnalyticsDaily` + `AnalyticsRollupWorker`'s race-safe `INSERT … ON CONFLICT DO UPDATE` upsert pattern; the notification fan-out worker's 1-hour aggregation on `(recipient, notifType, entityType, entityId)`; `IdempotentEventHandler`; the `@RateLimit(class)` interceptor + `SlidingWindowRateLimiter`; Stage 8's `company_members` (the recruiter-identification source); free-text skills everywhere (`user_skills` PK `(user_id, skill)`, `job_skills_required` lowercased ≤60).
>
> **Goal of Stage 9:** turn the existing portfolio/work surface into an engagement loop — **vouches** (a viewer validates a _specific skill_ a work demonstrates; replaces Like **on works only**), **per-skill micro-references** on profiles ("UI/UX — vouched by 12 peers"), an **engagement-ranked work feed** (Discover / Following / My-Communities scopes × Recommended / Newest / Most-Vouched sorts, diversification, cold-start fallback), **engagement-event capture** (views with dwell + recruiter segmentation, outbound link clicks), **creator analytics** (per-work + profile aggregates, nightly rollups, recruiter-view notification), **intent tags** ("What do you want next?" — rendered on every work card), and **community sharing** of works (share-rows, membership-gated, surfaced in community feeds).
>
> **Explicitly OUT of Stage 9 scope:** **weighted vouch reputation** (voucher seniority/verification weighting — V1 ships `weight = 1` for everyone with the column + `VOUCH_WEIGHTS` seam; Stage 11); **reciprocity/coordination detection + decay** (Stage 11; V1 anti-abuse = rate limit + unique constraint + no downvouches); **quiet vouches** (column ships, no API accepts it — user decision 2026-07-11); **premium analytics** (recruiter _identification_, percentile ranks, peer benchmarks, exportable reports — V2 billing seam; V1 ships free counts only); **trending-work notifications & percentile ranks** (needs benchmark data — Appendix C #6); **vector-similarity personalization / ML ranking / multi-armed bandit tuning** (V1 ranking is a deterministic blend with isolated weights — the spec's own Phase-1 scoping); **vouch-weighted ATS scoring v2** (Stage-7 Appendix C #17 seam — consumes this stage's data later); **intent-tag-driven job/collaborator matching** (Stage-8 sourcing signal + AI matching, later); the **verification/Work-Score engines** ("Verified · score 87" — separate AI initiative); community health insights, auto-suggested communities, certification badges (spec Phase 4).

---

## 0. Resolved decisions (Stage 9)

| Decision                                                | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Where the module lives**                              | New `src/modules/works/` — the social layer _around_ works. Services: `vouches.service.ts` (vouch/withdraw/list, micro-reference summaries), `work-social.service.ts` (skills + intents endpoints — thin authz wrappers calling the content barrel), `shares.service.ts` (community share/unshare), `engagement.service.ts` (view/link-click capture + dedupe), `work-analytics.service.ts` (creator dashboard reads + the nightly rollup routine), `work-feed.service.ts` (ranked feed). One controller `works.controller.ts` (all routes under `/works` + `/users/:id/vouches-received` + `/me/work-analytics`).                                                                                                                                                                                                                                                                                                                                                                                                                           | Works _themselves_ stay content-module-owned (create/edit/blocks — unchanged); Stage 9 is a bounded context of engagement data _about_ works. Mirrors the Stage-8 split (jobs owns jobs; company owns the surface around them).                                                                                                                                                                                                                                                                        |
| **Table ownership split**                               | **Content module** owns the work-_authoring_ metadata tables: `work_skills`, `work_intents` (written at create/update and via new barrel methods `setWorkSkills` / `setWorkIntents` / `setIntentStatus` — one writer for everything authored with the work). **Works module** owns the _social_ tables: `work_vouches`, `work_community_shares`, `work_views`, `work_link_clicks`, `work_daily_stats`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Skills/intents are part of the work's authored state (they ship in the create form); vouches/views/shares are other users' actions. One owner per table; the works-module endpoints for skills/intents do authz-then-barrel-call — the exact Stage-8 company→jobs pattern.                                                                                                                                                                                                                             |
| **Skills on works**                                     | New `work_skills (post_id, skill)` — free-text, lowercased, ≤60 chars, **≤10 per work** (app-enforced, the `post_tags` precedent). `createPortfolioSchema`/`updatePortfolioSchema` gain `skills: string[]`. Vouches validate `skill ∈ work_skills`. Platform-consistent: **no skill-ID table** (skills are strings in `user_skills` and `job_skills_required` too).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The spec's `skill_id UUID REFERENCES skills(id)` assumes a skills catalog Hatch deliberately doesn't have. Matching the string convention keeps skill-overlap joins with `user_skills` (feed personalization) and the future ATS-v2 join trivial.                                                                                                                                                                                                                                                      |
| **Skills/intents/shares are edit-window-EXEMPT**        | The 4h `EDIT_WINDOW_MS` continues to gate _content_ edits (title/blocks/links via `PATCH /portfolios/:id` — unchanged). The new metadata surfaces (`PUT /works/:id/skills`, `PUT /works/:id/intents`, `PATCH …/intents/:id`, share/unshare) are owner-gated but **not** window-gated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Existing works predate skills entirely — without an exemption no pre-Stage-9 work could ever be vouched. Intent status (`open→filled`) and community distribution are lifecycle actions, not content edits; blocking them after 4h contradicts their purpose.                                                                                                                                                                                                                                          |
| **Skill removal is vouch-protected**                    | `setWorkSkills` rejects removing a skill that has ≥1 vouch on that work → `409 skill_has_vouches` (response lists the blocked skills). Additions always allowed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | A voucher's signal must not be silently destroyed by the creator re-tagging. Within the first hours (few vouches) edits are effectively free; later the constraint protects the trust graph. Flagged Appendix C #12 (product may prefer orphan-and-hide).                                                                                                                                                                                                                                              |
| **Vouch model**                                         | `work_vouches`: `id · post_id (FK posts) · voucher_id (FK users) · skill varchar(60) · weight float DEFAULT 1 · note varchar(140)? · quiet boolean DEFAULT false · created_at`, **`UNIQUE (post_id, voucher_id, skill)`** — one vouch per (voucher, work, skill), multiple skills per voucher allowed (spec: "pick one or more skills"). `weight` is written as `1.0` for everyone; the blend constant `VOUCH_WEIGHTS` placeholder lives beside the feed weights for the Stage-11 reputation formula. `quiet` ships **without any API** (user decision: public-only V1). **No downvouches** (no negative path exists by construction).                                                                                                                                                                                                                                                                                                                                                                                                       | Direct transcription of spec §17.1's table onto Hatch conventions (posts not projects; skill strings not IDs). Cached-weight-at-write is the spec's own design — v2 re-weights without schema change.                                                                                                                                                                                                                                                                                                  |
| **Vouch validation & who may vouch**                    | Work must be `post_type='work'`, published, non-deleted, and **visible to the voucher** (`postVisibilityPredicate` — covers blocks/mutes/suspension/connections-visibility). The **author and all `portfolio_contributors` may not vouch** → `403 cannot_vouch_own_work`. Skill must be on the work → `422 skill_not_on_work`. Duplicate (same work+skill) → idempotent success `200 {vouched:true}` (note is NOT updated — Appendix C #9). Withdraw = `DELETE`, idempotent → `200 {removed:boolean}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | §17.10 #2 asks for co-contributor vouches "with a marker and reduced weight" — that's a weighting feature; with V1 weight=1 a marker does nothing, so V1 blocks contributors outright (the conservative reading; Appendix C #3). Idempotent duplicate = the reaction P2002-no-op precedent.                                                                                                                                                                                                            |
| **Vouch replaces Like — works only (user decision)**    | `EngagementService.react()` rejects `post_type='work'` → `422 use_vouch_for_works`. **`unreact` stays allowed** (users can clean up pre-existing likes). All other post types keep reactions **exactly as today** (regression-pinned). Existing reaction rows on works are kept; work cards stop surfacing `likeCount` and surface `vouchCount` instead. Comments/saves/reposts/shares on works: unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | User directive 2026-07-11: "voucher replaces like, but ONLY for the work section — other sections must function the same." Keeping old rows avoids a destructive migration; hiding them is a projection decision.                                                                                                                                                                                                                                                                                      |
| **Vouch counters & summaries**                          | Denorm **`portfolios.vouch_count`** (works-only concept ⇒ lives on `portfolios`, not `posts`), maintained by **`PostCountersWorker`** arms for `work.vouched`/`work.vouch_withdrawn` (atomic ±1, `GREATEST(0,…)` floor) + a nightly **reconcile arm**. Per-(work, skill) counts and per-user micro-references are **read-time aggregates** over `work_vouches` (indexed `(post_id, skill)`; user summary = `work_vouches ⋈ posts ON post_id WHERE posts.author_id=:u AND deleted_at IS NULL GROUP BY skill`) — no summary table in V1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The spec's materialized view is scale infrastructure V1 doesn't need: skills ≤10/work bounds the per-work aggregate, and the profile summary is one indexed GROUP BY. Every platform counter that _does_ get denormalized gets its reconcile arm (convention). Upgrade path (summary table fed by the same events) flagged Appendix C #13.                                                                                                                                                             |
| **Micro-references surface**                            | `GET /users/:id/vouches-received` → `[{skill, vouchCount, voucherCount}]` (viewer-blind public data — vouches are public). The **profile detail response embeds the top 5** as `vouchedSkills` via a works-barrel read `vouchSummaryForUser(userId, limit)` (ProfileModule → works barrel; acyclic — works imports only content + libs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Dev-plan workstream verbatim ("the recruiter-facing trust line"); recruiters reach it from the Stage-8 applicant detail, which already assembles the profile barrel.                                                                                                                                                                                                                                                                                                                                   |
| **Intent tags**                                         | `work_intents`: `id · post_id · intent_type` (enum `showcasing \| collaborators \| opportunities \| feedback \| beta_testers \| investors \| hiring`) `· detail varchar(120)? · status` (enum `open \| filled`, default `open`) `· created_at · updated_at`, `UNIQUE (post_id, intent_type)`. Multi-select (≤7, one per type). Set at create (`createPortfolioSchema.intents`) + managed post-window (`PUT /works/:id/intents` replace-set, `PATCH /works/:id/intents/:intentId {status}`). Rendered on **every work card** (feed + works feed hydration; `filled` renders struck/badged client-side — both statuses returned).                                                                                                                                                                                                                                                                                                                                                                                                              | Direct §17.4 transcription; `closed` collapsed into deleting the row via the replace-set PUT (spec's third status adds nothing a removal doesn't). The "Looking for: Backend Dev" free-text is `detail`. `target_skill_ids` dropped — no skill IDs exist and no V1 consumer (AI matching is out of scope).                                                                                                                                                                                             |
| **Community sharing = share rows (user decision)**      | `work_community_shares`: `post_id · community_id · shared_by · created_at`, **PK `(post_id, community_id)`**, index `(community_id, created_at DESC)`. `POST /works/:id/share {communityIds: uuid[] ≤5}` — **owner-only**, work must be published **and `visibility='everyone'`** (else `422 work_not_shareable` — a connections-only work leaking to non-connection community members would break the visibility model; Appendix C #10); per community: sharer must be an active member and pass `assertCanPostInCommunity` (posting-access gate); results reported **per-community, not atomic** (the Stage-8 share pattern). Duplicate share ⇒ per-community no-op success. `DELETE /works/:id/share/:communityId` — owner **or** community admin/moderator (mods curate their feed). ONE work post surfaced everywhere — no card-post projections.                                                                                                                                                                                       | User decision: share-rows over Stage-8-style card posts — engagement stays on the single post (counts never split), per-community stats key off the share row, and the spec's `UNIQUE(project_id, community_id)` maps 1:1.                                                                                                                                                                                                                                                                             |
| **Community-feed surfacing**                            | `FeedService.communityFeed` predicate widens from `p.community_id = :id` to `(p.community_id = :id OR wcs.post_id IS NOT NULL)` via `LEFT JOIN work_community_shares wcs ON wcs.post_id = p.id AND wcs.community_id = :id`, and the sort key becomes **`COALESCE(wcs.created_at, p.created_at)`** (aliased `sort_ts`; keyset predicate + cursor use `sort_ts`) — a shared work enters the community feed **at share time**, not buried at its publish date.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Surfacing at publish-time would make sharing week-old work pointless. `COALESCE` keeps one deterministic keyset (same `${ts}                                                                                                                                                                                                                                                                                                                                                                           | ${id}` cursor shape); the home feed is untouched (shares are community-scoped distribution). |
| **Engagement capture = direct inserts, NOT bus events** | `POST /works/:id/view {source: feed\|profile\|community\|search\|direct, dwellSeconds?, communityId?}` and `POST /works/:id/link-click {linkType: github\|figma\|youtube}` insert **directly** into `work_views` / `work_link_clicks` — no domain event per view (high write volume; the bus round-trip buys nothing when analytics is a nightly batch read). **Dedupe:** one counted view per `(viewer, work)` per **6h** via Redis `SET NX EX 21600` (`workview:{postId}:{viewerId}`); within-window repeats → `204`, not stored. Client fires the view **on leave** with dwell included (one call, no update path). **Self-views** (author/contributors) not counted. `is_recruiter` captured **at view time** = viewer holds `admin\|moderator` in any live company (`company_members ⋈ companies WHERE deleted_at IS NULL` EXISTS — user decision). `portfolios.view_count` denorm incremented **in the same insert transaction** (+ nightly reconcile = `COUNT(*)` of `work_views` rows). New rate-limit class `engagement` (240/min). | Deviation from the dev-plan shorthand "`work.viewed` (sampled/batched) event" — recorded Appendix C #7. Precedent: Stage 8 deviated from "company analytics" events with read-time counts, same justification (no consumer needs the event; the tables ARE the signal store, per spec §17.2's `feed_engagement_events` tech note). In-path counter increment (not worker) is the one exception to the counters-via-events rule, forced by the no-event decision — same tx + reconcile keeps it honest. |
| **Analytics = nightly rollup (one coherent design)**    | `work_daily_stats`: `post_id · stat_date · views · unique_views · recruiter_views · link_clicks · vouches_gained · comments_gained`, PK `(post_id, stat_date)`. A **new repeatable scheduler job `work-analytics.rollup` (03:30 daily)** computes **yesterday's** row per active work from the raw tables (`work_views` COUNT/COUNT DISTINCT viewer/COUNT FILTER is_recruiter, `work_link_clicks`, `work_vouches`, `comments` by `created_at` window) via idempotent `INSERT … ON CONFLICT (post_id, stat_date) DO UPDATE` — safely re-runnable. **No incremental ANALYTICS-queue arms for works** — unique/recruiter views can't be maintained incrementally without the raw table anyway, so _all six_ metrics come from one nightly pass (no split-brain). `SchedulerWorker` delegates to the works barrel (`WorkAnalyticsService.rollupDaily(date)`) — the Stage-6 delegation precedent (it already delegates to ContentService + EventsService; EventsModule gains the works-barrel import, acyclic).                                   | Spec §17.3 says "nightly job" verbatim. One source of truth, one schedule, idempotent re-runs; the existing `AnalyticsRollupWorker`/`community_analytics_daily` stays community-only (untouched).                                                                                                                                                                                                                                                                                                      |
| **Creator analytics endpoints**                         | `GET /works/:id/analytics` (**owner-only**, 403 otherwise): `{ totals: {views, vouchCount, vouchesBySkill[], commentCount, linkClicks, uniqueViews, recruiterViews}, daily: last 30 `work_daily_stats` rows }` — live denorms/read-time aggregates for totals (view_count, vouch_count, comment_count, vouches-by-skill, `work_link_clicks` COUNT), rollup rows for the series + unique/recruiter splits ("as of yesterday" — documented in the response). `GET /me/work-analytics`: profile aggregate — `{viewsThisWeek, viewsThisMonth, recruiterViewsThisWeek, trendingSkill}` (sums over the owner's works' stats rows; `trendingSkill` = skill with most `work_vouches` in the last 30 days).                                                                                                                                                                                                                                                                                                                                           | The free tier of §17.3 exactly (views/unique/recruiter-count/clicks/vouches/comments + profile aggregates + trending skill). Premium items (WHO viewed, percentiles, benchmarks) are the flagged V2 seam — the daily-stats rows are the substrate they'll read.                                                                                                                                                                                                                                        |
| **Recruiter-view notification**                         | The nightly rollup, after upserting a work's row, emits `work.recruiter_viewed {targetUserId: author, count, statDate}` (entity=post) **only when `recruiter_views > 0`** → NOTIFICATIONS ("Recruiters viewed your work" — aggregates on the post across days via the standard 1h/unread window). "5 new vouches this week" is already covered by `work.vouched` aggregation; **trending/percentile notifications deferred** (no benchmark data — Appendix C #6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Dev-plan workstream ("recruiter viewed (aggregated)") delivered on the rollup cadence — one event/work/day max, bounded and idempotent (the rollup's event carries `statDate`, and the fan-out worker's event-id dedupe absorbs re-runs).                                                                                                                                                                                                                                                              |
| **Ranked work feed**                                    | `GET /works/feed?scope=discover\|following\|communities&sort=recommended\|newest\|most_vouched&cursor&limit≤50`. **Scopes:** `discover` = all visible published works (excl. viewer's own); `following` = works by the viewer's **accepted connections** (Hatch has no user-follow mechanism — honest adaptation, Appendix C #8); `communities` = works posted in **or shared to** the viewer's active communities. Empty following/communities scope ⇒ **falls back to discover** (cold start, flagged in the response `fallback:true`). **Sorts:** `newest` = `(created_at, id)` keyset (existing helpers); `most_vouched` = `(vouch_count, created_at, id)` triple keyset on the denorm; `recommended` = **bounded-pool TS ranking** (next row). All paths run through `postVisibilityPredicate`.                                                                                                                                                                                                                                         | Dev-plan scopes×sorts verbatim, minus fabricated mechanisms. Deterministic SQL keysets for the two simple sorts; the blended sort gets the spec's own pool→rank→diversify algorithm.                                                                                                                                                                                                                                                                                                                   |
| **Recommended ranking = bounded pool + pure TS scorer** | Pool: the **500 most recent** works in scope with `created_at ≤ t0` (t0 = anchor timestamp minted on the first page, carried in the cursor) with their denorm counters + viewer-overlap flags fetched in one query. Score in **pure TS**: `src/lib/work-feed/scoring.ts` — `scoreWork(input, WORK_FEED_WEIGHTS)` with `WORK_FEED_WEIGHTS = { vouch: .30, comment: .15, engagement: .20, recency: .15, affinity: .10, skillMatch: .10 }` (each component normalized 0..1: `ln`-saturated counts, `exp(-ageHours/72)` recency vs t0, connection/co-community flags, `\|viewer.skills ∩ work.skills\|/3` capped). **Diversify:** max 3 works per creator within the top 20 (deterministic demotion pass). **Cursor = `{t0, offset}`** (base64url) — pages re-rank the same t0-anchored pool and slice; counter drift between pages may reorder marginally (accepted V1, Appendix C #7).                                                                                                                                                         | The spec's weight table collapsed onto V1-available signals (no CTR/dwell aggregates yet — views+clicks merge into `engagement`, flagged for re-blend Appendix C #14). Pure-TS scorer = the `lib/ats/scoring.ts` precedent exactly: isolated weights, golden-fixture unit tests, deterministic. A SQL score would be untestable-in-unit and duplicate the formula.                                                                                                                                     |
| **Work-card hydration (both feeds)**                    | Work cards everywhere gain `workMeta: { skills[], intents[], vouchCount, viewCount, myVouchedSkills[] }` and **stop returning `likeCount`/`myReaction`** for `post_type='work'` rows. Home-feed `buildPage` (already LEFT JOINs `portfolios`) reads the two new counter columns + batch-loads skills/intents/viewer-vouches for the page's work rows; the works feed reuses the same hydration helper (exported from the works barrel or shared in content — implementer's choice, one copy only).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The mockup card line "\[Skills\] \[🤝 Looking for: X\] \[Vouched by 8 · Viewed 234\]" verbatim; `myVouchedSkills` powers the vouch-button state, replacing `myReaction` per the user's like-replacement decision.                                                                                                                                                                                                                                                                                      |
| **Events & routing**                                    | New `DomainEventType`s + dispatcher routes: `work.vouched {targetUserId, skill}` → `[NOTIFICATIONS, ACTIVITY_LOG, POST_COUNTERS]`; `work.vouch_withdrawn {skill}` → `[POST_COUNTERS]`; `work.shared_to_community {communityId}` → `[ACTIVITY_LOG]`; `work.intent_set {intentTypes[]}` → `[]` (typed + emitted, no V1 consumer — the `job.published→[]` Stage-7 precedent); `work.recruiter_viewed {targetUserId, count, statDate}` → `[NOTIFICATIONS]`. **No `work.viewed` on the bus** (§0 capture row). `mapCategory`: `work.` prefix → `activities` (explicit arm). No new queues, no new workers — every consumer is an existing worker gaining arms.                                                                                                                                                                                                                                                                                                                                                                                    | Dev-plan events list, minus the view event (deviation flagged), on existing machinery only.                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Anti-abuse V1**                                       | New `RATE_LIMITS` classes: `vouch` = **10 / 86,400,000 ms** (the spec's 10/day, per-user via the existing userId-keyed interceptor) on `POST /works/:id/vouches`; `engagement` = 240/min on view + link-click. Plus the unique constraint (double-vouch impossible) and no-downvouch-by-construction. Reciprocity/coordination detection = Stage 11 (dev-plan D2 row).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Spec §17.1 anti-abuse table, V1 rows only. The interceptor already keys on userId — the 10/day cap is one record entry + one decorator.                                                                                                                                                                                                                                                                                                                                                                |
| **Zod / client contract**                               | New schemas in `src/modules/works/schemas/`: `vouch.schema.ts`, `intent.schema.ts`, `share.schema.ts`, `engagement.schema.ts`, `work-feed.schema.ts`, `work-analytics.schema.ts`. `portfolio.schema.ts` extended additively (`skills`, `intents` — both optional, default `[]`). Existing response shapes extended, never changed (work cards gain `workMeta`; the like fields are dropped **only** on work rows — a new-card-variant, documented in the schema).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | One Zod schema per request/response; additive evolution (the only subtraction — like fields on works — is the user's explicit product decision).                                                                                                                                                                                                                                                                                                                                                       |

---

## 1. Where this plugs into the existing codebase

| Existing file                                                  | Change required                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                         | New enums (`WorkIntentType`, `WorkIntentStatus`, `WorkViewSource`, `WorkLinkType`); new models `WorkSkill`, `WorkVouch`, `WorkIntent`, `WorkCommunityShare`, `WorkView`, `WorkLinkClick`, `WorkDailyStat`; `Portfolio` gains `vouchCount`/`viewCount` (Int, default 0); `User`/`Post`/`Community` back-relations (WS1). |
| `src/lib/domain/events/event-envelope.ts`                      | Add the five `work.*` event types + payload conventions (WS2.1).                                                                                                                                                                                                                                                        |
| `src/workers/dispatcher.worker.ts`                             | Five routing entries per §0 (WS2.2). No new queues/injections.                                                                                                                                                                                                                                                          |
| `src/workers/notification-fan-out.worker.ts`                   | Single-recipient arms `work.vouched` ("vouched for your work") + `work.recruiter_viewed` ("Recruiters viewed your work"); `displayTextFor` entries; explicit `work.` → `activities` in `mapCategory` (WS2.3).                                                                                                           |
| `src/workers/post-counters.worker.ts`                          | `work.vouched`/`work.vouch_withdrawn` arms updating `portfolios.vouch_count` (±1, floor 0) (WS3.3).                                                                                                                                                                                                                     |
| `src/workers/scheduler.worker.ts`                              | Reconcile arms for `portfolios.vouch_count` (from `work_vouches`) + `portfolios.view_count` (from `work_views`); new repeatable job `work-analytics.rollup` (03:30) delegating to the works barrel (WS8.1).                                                                                                             |
| `src/lib/queue/job-names.ts`                                   | `WORK_ANALYTICS_ROLLUP_JOB = 'work-analytics.rollup'` (no colons — BullMQ jobId rule).                                                                                                                                                                                                                                  |
| `src/modules/profile/activity-log.worker.ts`                   | Arms: `work.vouched` → "Vouched for a work", `work.shared_to_community` → "Shared a work to a community". Nothing for views (private-ish signal, not timeline material).                                                                                                                                                |
| `src/modules/content/engagement.service.ts`                    | `react()` rejects `post_type='work'` → `422 use_vouch_for_works`; `unreact()` untouched (WS3.4).                                                                                                                                                                                                                        |
| `src/modules/content/portfolio.service.ts`                     | Create/update write `work_skills` + `work_intents`; new barrel methods `setWorkSkills` (vouch-protected removal), `setWorkIntents`, `setIntentStatus` — all owner-validated, edit-window-exempt (WS4).                                                                                                                  |
| `src/modules/content/schemas/portfolio.schema.ts`              | `skills: string[] ≤10` (trim/lowercase/≤60, dedupe) + `intents: [{intentType, detail?}] ≤7` on create/update (WS4.1).                                                                                                                                                                                                   |
| `src/modules/content/index.ts`                                 | Export the three new barrel methods (+ the shared work-card hydration helper if placed here).                                                                                                                                                                                                                           |
| `src/modules/feed/feed.service.ts`                             | `communityFeed`: share LEFT JOIN + `COALESCE` sort key; `buildPage`: `workMeta` hydration + like-field suppression on work rows (WS5.3, WS7.4).                                                                                                                                                                         |
| `src/common/interceptors/rate-limit.interceptor.ts`            | `RATE_LIMITS` gains `vouch` (10/day) + `engagement` (240/min) (WS2.4).                                                                                                                                                                                                                                                  |
| `src/modules/profile/profile.service.ts` + `profile.module.ts` | Profile detail embeds `vouchedSkills` top-5 via works barrel `vouchSummaryForUser` (WS3.5).                                                                                                                                                                                                                             |
| `src/modules/events/events.module.ts`                          | Imports WorksModule (SchedulerWorker delegation — the Stage-6 precedent) (WS8.1).                                                                                                                                                                                                                                       |
| `src/app.module.ts`                                            | Import `WorksModule`.                                                                                                                                                                                                                                                                                                   |
| `prisma/seed.ts`                                               | Skills/intents/vouches/shares/views/stats fixtures (WS9.1).                                                                                                                                                                                                                                                             |
| `test/factories/prisma-mock.factory.ts`                        | Mocks for the seven new models.                                                                                                                                                                                                                                                                                         |
| `test/integration/{migration,event-bus}.test.ts`               | Stage-9 constraints/enums/indexes + the five routing assertions; FTS guard re-asserted.                                                                                                                                                                                                                                 |
| `package.json` / docker / CI / `.env`                          | **No changes** — no new dependencies, queues, services, or env vars.                                                                                                                                                                                                                                                    |

**Confirmed already in place (no work needed):** the full engagement machinery on posts (comments/saves/reposts work on works as-is); `work.published` event + activity arm; `postVisibilityPredicate`; keyset cursor helpers; `IdempotentEventHandler`; the 1h notification aggregation; `SlidingWindowRateLimiter` + userId-keyed interceptor; `isActiveCommunityMember`/`assertCanPostInCommunity`; `company_members` (recruiter source); `CommunityAnalyticsDaily` upsert pattern (template, untouched); UUIDv7 + `withTransaction`; Swagger/Zod pipeline.

> **Boundary rules (ESLint-enforced where applicable):**
>
> - **WorksModule** owns writes to `work_vouches`, `work_community_shares`, `work_views`, `work_link_clicks`, `work_daily_stats`. **ContentModule** owns writes to `work_skills`, `work_intents` (works-module endpoints call the content barrel). The `portfolios.view_count` in-path increment is works-module code inside the same insert tx — the documented exception (§0 capture row).
> - Import direction: `WorksModule` → {content, connections?} barrels + `lib/content/visibility`, `lib/community/membership`, `lib/redis`. `ProfileModule` → works barrel (micro-references). `EventsModule` → works barrel (scheduler delegation). `FeedModule` stays on direct SQL (documented feed exception) but calls no works services. **WorksModule imports neither profile, feed, events, nor company modules** — recruiter detection reads `company_members` via raw SQL in the capture service (worker-style read-model exception, documented; importing the company barrel for one EXISTS would invert the dependency spine).
> - Workers (post-counters, fan-out, scheduler, activity-log) read the new tables directly — the standing worker read-model exception.
> - Vouches are public data; views are **not** (only aggregates ever leave the API — no "who viewed" endpoint exists in V1; the premium seam will gate it).

---

## 2. Workstream dependency graph

```
WS0: Pre-flight (reaction-on-work audit, factory prep, communityFeed shape audit)
        │
        ▼
WS1: Schema & migration ──► WS2: Events, routes, notification arms,
        │                        rate-limit classes
        │                             │
        ├──────────────┬──────────────┤
        ▼              ▼              ▼
WS4: Skills &     WS3: Vouch      WS6: Engagement capture
     intents           system          (views, clicks, dedupe,
     (content          (service,       recruiter flag, view_count)
     barrel +          like-block,          │
     works             counters,            │
     endpoints)        micro-refs)          │
        │              │                    │
        ▼              ▼                    │
WS5: Community sharing                      │
     (share rows, communityFeed)            │
        │                                   │
        └───────────┬───────────────────────┘
                    ▼
        WS7: Ranked work feed (scoring lib, pool query,
             diversification, cursor, card hydration)
                    │
                    ▼
        WS8: Analytics (nightly rollup, endpoints,
             recruiter-view notification)
                    │
                    ▼
        WS9: Seed, tests, verification, exit gate
```

WS3/WS4/WS6 are parallelizable once WS1+WS2 land; WS5 needs WS4 (share validates against published works with the new metadata); WS7 consumes counters/skills/intents/shares from all of them; WS8 reads every raw table.

---

## WS0 — Pre-flight

### WS0.1 — Reaction-on-work audit

`SELECT COUNT(*) FROM reactions r JOIN posts p ON p.id = r.post_id WHERE p.post_type = 'work'` on the dev DB — record the count in the PR description. These rows survive (no migration touches them); the like-block is prospective only. Confirm no _other_ code path creates reactions besides `EngagementService.react` (grep `reaction.create`).

### WS0.2 — Note-only checks (no code)

- Confirm `buildPage`'s existing `portfolios` LEFT JOIN exposes a place to add the two counter columns without a second join.
- Confirm `communityFeed`'s cursor encode/decode is the shared helper (the `sort_ts` swap must keep the same cursor shape).
- Confirm `EDIT_WINDOW_MS` is only checked in `updatePortfolio` (the new barrel methods must not accidentally inherit it).
- Confirm `profile.service.ts` portfolio listing (lines ~94–116) — the micro-reference embed goes beside it, not into it.

### WS0.3 — Factory prep

Add `workSkill`, `workVouch`, `workIntent`, `workCommunityShare`, `workView`, `workLinkClick`, `workDailyStat` to `test/factories/prisma-mock.factory.ts`.

---

## WS1 — Schema & migration

### WS1.1 — Enums

```prisma
enum WorkIntentType   { showcasing collaborators opportunities feedback beta_testers investors hiring }
enum WorkIntentStatus { open filled }
enum WorkViewSource   { feed profile community search direct }
enum WorkLinkType     { github figma youtube }
```

### WS1.2 — Models

```prisma
model WorkSkill {
  postId String @map("post_id") @db.Uuid
  skill  String @db.VarChar(60)            // lowercased app-side; ≤10 per work app-enforced
  post   Post   @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@id([postId, skill])
  @@index([skill])                          // feed skill-overlap + future ATS v2
  @@map("work_skills")
}

model WorkVouch {
  id        String   @id @db.Uuid           // UUIDv7 app-side
  postId    String   @map("post_id") @db.Uuid
  voucherId String   @map("voucher_id") @db.Uuid
  skill     String   @db.VarChar(60)
  weight    Float    @default(1)             // cached at write; Stage-11 reputation seam
  note      String?  @db.VarChar(140)
  quiet     Boolean  @default(false)         // V2 seam — no API accepts it
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  post    Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  voucher User @relation(fields: [voucherId], references: [id], onDelete: Cascade)
  @@unique([postId, voucherId, skill])
  @@index([postId, skill])                   // per-skill counts
  @@index([voucherId, createdAt(sort: Desc)]) // vouches-given + daily rollup window
  @@index([createdAt])                       // rollup window scan
  @@map("work_vouches")
}

model WorkIntent {
  id         String           @id @db.Uuid
  postId     String           @map("post_id") @db.Uuid
  intentType WorkIntentType   @map("intent_type")
  detail     String?          @db.VarChar(120)
  status     WorkIntentStatus @default(open)
  createdAt  DateTime         @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt  DateTime         @updatedAt @map("updated_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@unique([postId, intentType])
  @@map("work_intents")
}

model WorkCommunityShare {
  postId      String   @map("post_id") @db.Uuid
  communityId String   @map("community_id") @db.Uuid
  sharedBy    String   @map("shared_by") @db.Uuid
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz()
  post      Post      @relation(fields: [postId], references: [id], onDelete: Cascade)
  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)
  @@id([postId, communityId])
  @@index([communityId, createdAt(sort: Desc)])  // community-feed surfacing
  @@map("work_community_shares")
}

model WorkView {
  id           String         @id @db.Uuid
  postId       String         @map("post_id") @db.Uuid
  viewerId     String         @map("viewer_id") @db.Uuid
  isRecruiter  Boolean        @default(false) @map("is_recruiter")   // captured at view time (§0)
  dwellSeconds Int?           @map("dwell_seconds")
  source       WorkViewSource
  communityId  String?        @map("community_id") @db.Uuid          // per-community stats seam
  viewedAt     DateTime       @default(now()) @map("viewed_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@index([postId, viewedAt(sort: Desc)])
  @@index([viewedAt])                              // nightly window scan
  @@map("work_views")
}

model WorkLinkClick {
  id        String       @id @db.Uuid
  postId    String       @map("post_id") @db.Uuid
  clickerId String       @map("clicker_id") @db.Uuid
  linkType  WorkLinkType @map("link_type")
  clickedAt DateTime     @default(now()) @map("clicked_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@index([postId, clickedAt(sort: Desc)])
  @@index([clickedAt])
  @@map("work_link_clicks")
}

model WorkDailyStat {
  postId         String   @map("post_id") @db.Uuid
  statDate       DateTime @map("stat_date") @db.Date
  views          Int      @default(0)
  uniqueViews    Int      @default(0) @map("unique_views")
  recruiterViews Int      @default(0) @map("recruiter_views")
  linkClicks     Int      @default(0) @map("link_clicks")
  vouchesGained  Int      @default(0) @map("vouches_gained")
  commentsGained Int      @default(0) @map("comments_gained")
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@id([postId, statDate])
  @@map("work_daily_stats")
}
```

`Portfolio` gains:

```prisma
  vouchCount Int @default(0) @map("vouch_count")
  viewCount  Int @default(0) @map("view_count")
```

Plus back-relations on `User` (`workVouches`), `Post` (all six), `Community` (`workShares`).

### WS1.3 — Migration

`prisma migrate diff` → `prisma/migrations/2026…_stage9_work_section/migration.sql`, hand-reviewed per [[prisma-migration-dev-gotchas]] (assert no FTS drops; all-additive — new tables + two defaulted columns, no rebuilds). Appended raw SQL: `CHECK (dwell_seconds IS NULL OR dwell_seconds >= 0)` on `work_views`; `CHECK (weight >= 0)` on `work_vouches`.

---

## WS2 — Events, routes, notification arms, rate limits

### WS2.1 — `DomainEventType` additions (`event-envelope.ts`)

`work.vouched` (payload `{ targetUserId, skill }`), `work.vouch_withdrawn` (`{ skill }`), `work.shared_to_community` (`{ communityId }`), `work.intent_set` (`{ intentTypes: string[] }`), `work.recruiter_viewed` (`{ targetUserId, count, statDate }`). Entity is always `post`/postId; actor = voucher/sharer/owner (recruiter_viewed: actor = system/null — follow the scheduler-emitted event convention used by lifecycle jobs).

### WS2.2 — Dispatcher routes (`dispatcher.worker.ts`)

```ts
['work.vouched',             [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.POST_COUNTERS]],
['work.vouch_withdrawn',     [QUEUES.POST_COUNTERS]],
['work.shared_to_community', [QUEUES.ACTIVITY_LOG]],
['work.intent_set',          []],   // typed, no V1 consumer (job.published→[] precedent)
['work.recruiter_viewed',    [QUEUES.NOTIFICATIONS]],
```

### WS2.3 — Notification arms (`notification-fan-out.worker.ts`)

Both single-recipient (`payload.targetUserId`): `work.vouched` → "vouched for your work" (aggregates naturally on `(recipient, 'work.vouched', post, id)` — "X and 3 others vouched"); `work.recruiter_viewed` → "Recruiters viewed your work" (actor-less arm — skip the actor push, set `aggregateCount` from `payload.count`). `mapCategory`: explicit `work.` → `activities`. Skip-own-action rule already covers self-vouch (blocked anyway).

### WS2.4 — Rate-limit classes (`rate-limit.interceptor.ts`)

`RATE_LIMITS` gains `vouch: { limit: 10, windowMs: 86_400_000 }` and `engagement: { limit: 240, windowMs: 60_000 }`. Decorate `POST /works/:id/vouches` with `@RateLimit('vouch')`; view + link-click with `@RateLimit('engagement')`.

---

## WS3 — Vouch system (`vouches.service.ts`)

### WS3.1 — Module skeleton

`src/modules/works/` — `works.module.ts` (imports ContentModule; provides the six services; controller), `works.controller.ts`, `schemas/`, `index.ts` barrel (exports module + `vouchSummaryForUser` + `WorkAnalyticsService` for the scheduler delegation + the card-hydration helper). Register in `app.module.ts`.

### WS3.2 — Vouch / withdraw / lists

- `POST /works/:postId/vouches {skill, note?}` (`@RateLimit('vouch')`): load post (`post_type='work'`, published, `deleted_at IS NULL`) else 404 → visibility via `postVisibilityPredicate` (raw EXISTS) else 404 → author/contributor check else `403 cannot_vouch_own_work` → `skill ∈ work_skills` else `422 skill_not_on_work` → INSERT (UUIDv7, weight 1) catching P2002 as idempotent no-op → on new row, emit `work.vouched`. Returns `{vouched: true, vouchCount}`.
- `DELETE /works/:postId/vouches/:skill`: delete-if-exists; emit `work.vouch_withdrawn` only when a row was deleted. `200 {removed: boolean}` — idempotent.
- `GET /works/:postId/vouches?skill=&cursor=&limit=`: visibility-gated public list (voucher card: id/name/avatar/headline via users join, skill, note, createdAt), keyset `(created_at, id)`.
- `GET /users/:userId/vouches-received`: `SELECT skill, COUNT(*) vouch_count, COUNT(DISTINCT voucher_id) voucher_count FROM work_vouches v JOIN posts p ON p.id = v.post_id WHERE p.author_id=$1 AND p.deleted_at IS NULL GROUP BY skill ORDER BY vouch_count DESC` — the micro-reference summary.

### WS3.3 — Counter arms

`PostCountersWorker`: `work.vouched` → `UPDATE portfolios SET vouch_count = vouch_count + 1 WHERE post_id=$1`; `work.vouch_withdrawn` → `GREATEST(0, vouch_count - 1)`. `SchedulerWorker.reconcileCounters()` gains `portfolios.vouch_count` (from `work_vouches` joined non-deleted posts) + `portfolios.view_count` (COUNT of `work_views`).

### WS3.4 — Like-block on works

`EngagementService.react()`: after loading the post, `if (post.postType === 'work') throw DomainException('use_vouch_for_works', …, 422)`. `unreact` untouched. Spec pins that `article`/`text`/`media`/`event`/`job` posts still react (regression).

### WS3.5 — Profile micro-references

Works barrel `vouchSummaryForUser(userId, limit=5)`; `ProfileService` embeds `vouchedSkills: [{skill, vouchCount, voucherCount}]` in the profile detail response (ProfileModule imports the works barrel — acyclic per §1 boundary rules).

---

## WS4 — Skills & intents (content barrel + works endpoints)

### WS4.1 — Create/update flow (`portfolio.service.ts` + schema)

`createPortfolioSchema`/`updatePortfolioSchema` gain `skills: z.array(z.string().trim().toLowerCase().min(1).max(60)).max(10).default([])` (deduped) and `intents: z.array(z.object({intentType: z.enum([...7]), detail: z.string().trim().max(120).optional()})).max(7).default([])` (unique per type — superRefine). `createPortfolio` writes both sets in the same tx; `updatePortfolio` (inside the 4h window) replace-sets them **subject to the vouch-protection rule** (WS4.2).

### WS4.2 — Barrel methods (edit-window-exempt, owner-validated)

- `setWorkSkills(postId, userId, skills[])` — owner check; computes removals; any removed skill with ≥1 vouch on this work ⇒ `409 skill_has_vouches {skills: [...]}`; else atomic replace (delete-removed + insert-added).
- `setWorkIntents(postId, userId, intents[])` — atomic replace-set (removals are how "closed" happens); emits `work.intent_set {intentTypes}`.
- `setIntentStatus(postId, intentId, userId, status)` — `open ⇄ filled`.

### WS4.3 — Works-module endpoints (thin wrappers)

`PUT /works/:postId/skills`, `PUT /works/:postId/intents`, `PATCH /works/:postId/intents/:intentId {status}` — each calls the content barrel (authz inside the barrel method; the endpoint is routing + DTO only).

---

## WS5 — Community sharing (`shares.service.ts`)

### WS5.1 — Share / unshare

- `POST /works/:postId/share {communityIds: uuid[] (1..5)}`: owner-only; work published + `visibility='everyone'` else `422 work_not_shareable`. Per community (independent, non-atomic): active membership (`isActiveCommunityMember`) + posting access (`assertCanPostInCommunity`) → upsert share row (PK dupe ⇒ `already_shared` no-op) → emit `work.shared_to_community`. Response: `{results: [{communityId, status: 'shared'|'already_shared'|'forbidden'|'not_found'}]}` — the Stage-8 per-community-results shape.
- `DELETE /works/:postId/share/:communityId`: owner **or** community admin/moderator (`getActiveCommunityRole`); idempotent `{removed: boolean}`.
- `GET /works/:postId/shares` (owner-only): the work's share list (community id/name + sharedAt) — powers the manage-shares UI.

### WS5.2 — Community-feed surfacing (`feed.service.ts`)

`communityFeed` SQL: add `LEFT JOIN work_community_shares wcs ON wcs.post_id = p.id AND wcs.community_id = $community`; predicate `(p.community_id = $community OR wcs.post_id IS NOT NULL)`; select + order by `COALESCE(wcs.created_at, p.created_at) AS sort_ts` with keyset `(sort_ts, p.id)` (cursor shape unchanged — timestamp|id). Membership gating for the community feed itself is already upstream (`assertFeedReadable`); shared works are `everyone`-visibility by rule, so no visibility hole opens.

### WS5.3 — Community-scoped stats seam

Views fired from a community context carry `communityId` (WS6) — stored on `work_views` for the future per-community breakdown (Appendix C #10). No V1 endpoint reads it.

---

## WS6 — Engagement capture (`engagement.service.ts` — works module)

- `POST /works/:postId/view {source, dwellSeconds?, communityId?}` (`@RateLimit('engagement')`): work exists/published/visible (404 otherwise); author/contributor ⇒ `204` uncounted; Redis `SET workview:{postId}:{viewerId} NX EX 21600` — already set ⇒ `204`; else compute `isRecruiter` (raw EXISTS: `company_members` role `admin|moderator` joined to live `companies`) and in one tx INSERT `work_views` + `UPDATE portfolios SET view_count = view_count + 1`. `201`. Client convention: fire once on card-leave/detail-close with dwell included — no update path.
- `POST /works/:postId/link-click {linkType}` (`@RateLimit('engagement')`): same guards (self-clicks uncounted, no dedupe — repeat clicks are meaningful); INSERT `work_link_clicks`. `201`.
- **No bus events** for either (§0) — the raw tables are the signal store; the daily rollup is the only reader besides the analytics endpoints.

---

## WS7 — Ranked work feed (`work-feed.service.ts` + `src/lib/work-feed/`)

### WS7.1 — Scoring lib (`src/lib/work-feed/scoring.ts` + `scoring.spec.ts`)

Pure, ATS-style:

```ts
export const WORK_FEED_WEIGHTS = {
  vouch: 0.3,
  comment: 0.15,
  engagement: 0.2, // views+clicks merged (no CTR/dwell aggregates yet — C#14)
  recency: 0.15,
  affinity: 0.1,
  skillMatch: 0.1,
} as const;

export interface WorkScoreInput {
  vouchCount: number;
  commentCount: number;
  viewCount: number;
  linkClicks: number;
  createdAt: Date;
  anchor: Date; // recency vs the cursor-carried t0
  isConnection: boolean;
  sharedCommunity: boolean;
  skillOverlap: number; // |viewer.skills ∩ work.skills|
}
export function scoreWork(i: WorkScoreInput, w = WORK_FEED_WEIGHTS): number;
```

Components normalized 0..1: `ln(1+n)/ln(1+CAP)` saturation (CAP 50 vouches / 100 comments / 500 views+clicks), `exp(-ageHours/72)` recency, `(isConnection ? .6 : 0) + (sharedCommunity ? .4 : 0)` affinity, `min(skillOverlap,3)/3`. Deterministic; golden fixtures pinned.

### WS7.2 — Pool query + scopes

One `$queryRaw`: published, non-deleted `post_type='work'` posts, `created_at <= $t0`, `postVisibilityPredicate`, viewer's own excluded; scope arm — `following`: author ∈ accepted connections; `communities`: `p.community_id ∈ viewer's communities OR EXISTS share row in them`; `discover`: no arm. Selects the two portfolio counters, `comment_count`, a `link_clicks` LEFT-JOIN COUNT (or 0 — implementer may fold into viewCount CAP), `is_connection`/`shared_community` EXISTS flags, and array_agg of `work_skills` for overlap against the viewer's `user_skills` (loaded once). `ORDER BY created_at DESC LIMIT 500`.

### WS7.3 — Rank, diversify, paginate

Score in TS → sort desc (tiebreak `created_at, id` desc) → diversification pass: max 3 per author within the first 20 positions (excess demoted after position 20, order otherwise preserved) → slice `[offset, offset+limit)`. Cursor `{t0, offset}` base64url; first call mints `t0 = now()`. Empty `following`/`communities` pool ⇒ rerun as `discover`, `fallback: true` (cold start: a new user's communities/skills still shape `discover` via affinity/skillMatch). `sort=newest` / `sort=most_vouched` skip all of this — plain SQL keysets (`(created_at,id)` / `(vouch_count, created_at, id)` on the denorm).

### WS7.4 — Card hydration

Shared helper (one copy) hydrates work cards: portfolio title/shortDescription/workType/cover, author chip, `workMeta {skills, intents (both statuses), vouchCount, viewCount, myVouchedSkills}` — skills/intents/viewer-vouches batch-loaded per page (`WHERE post_id IN (...)`). Home-feed `buildPage` work rows adopt it and **drop `likeCount`/`myReaction`** (other rows unchanged). `GET /works/feed` returns `{items, nextCursor, isEmpty, fallback?}`.

---

## WS8 — Creator analytics (`work-analytics.service.ts`)

### WS8.1 — Nightly rollup

`JOB_NAMES.WORK_ANALYTICS_ROLLUP_JOB = 'work-analytics.rollup'`; `SchedulerWorker.onModuleInit` registers it repeatable at `'30 3 * * *'` (jobId = job name — idempotent registration, no colons). Handler delegates to `WorkAnalyticsService.rollupDaily(yesterday)`:

```sql
INSERT INTO work_daily_stats (post_id, stat_date, views, unique_views, recruiter_views, link_clicks, vouches_gained, comments_gained)
SELECT ... FROM (
  work_views     WHERE viewed_at  IN [d, d+1): COUNT(*), COUNT(DISTINCT viewer_id), COUNT(*) FILTER (WHERE is_recruiter)
  work_link_clicks WHERE clicked_at IN window: COUNT(*)
  work_vouches   WHERE created_at IN window: COUNT(*)
  comments       WHERE created_at IN window (non-deleted, post_type='work'): COUNT(*)
) full-outer-joined by post_id
ON CONFLICT (post_id, stat_date) DO UPDATE SET <all six columns>   -- idempotent re-run
```

Then, for each row with `recruiter_views > 0`, emit `work.recruiter_viewed {targetUserId: author, count, statDate}` (event-id deterministic per (post, statDate) so fan-out dedupe absorbs re-runs).

### WS8.2 — Endpoints

- `GET /works/:postId/analytics` — owner-only 403: totals (live: `view_count`, `vouch_count`, `comment_count`, vouches-by-skill aggregate, link-click COUNT; from stats: `uniqueViews`/`recruiterViews` sums, documented "as of yesterday") + `daily`: last 30 `work_daily_stats` rows.
- `GET /me/work-analytics` — `{viewsThisWeek, viewsThisMonth, recruiterViewsThisWeek, trendingSkill}` (sums over the caller's works; trendingSkill = max-vouch skill in 30 days, `null` when no vouches).

---

## WS9 — Seed, tests, verification & exit gate

### WS9.1 — Seed additions (`prisma/seed.ts`, idempotent upserts)

Skills (3–5 each) + intents on the seeded works (at least one `collaborators` with detail "Backend Developer — FastAPI", one `opportunities`); vouches from several seeded users across skills (incl. one withdrawn — counter exercise); one work shared to the seeded community; `work_views` spread over 3 days incl. views by the Stage-8 company admin/moderator (recruiter rows) + dwell values; `work_link_clicks`; pre-computed `work_daily_stats` for those days (matching the rollup's arithmetic — the golden fixture for the rollup test); counters consistent (`vouch_count`/`view_count` match rows).

### WS9.2 — Unit tests (`*.spec.ts` colocated)

- `vouches.service.spec.ts` — validation matrix (404 draft/deleted/invisible/non-work; 403 author + contributor; 422 unknown skill; P2002 idempotent no-op; withdraw idempotency; note ≤140), micro-reference aggregation shape.
- `work-social` + `portfolio.service` specs — skills normalization/dedupe/cap; vouch-protected removal 409 (incl. via in-window `updatePortfolio`); intent replace-set + unique-type + status flip; edit-window EXEMPTION of the barrel methods (and continued enforcement on content PATCH).
- `shares.service.spec.ts` — owner-only, `work_not_shareable` (draft / connections-only), per-community result matrix (forbidden/not_found/already_shared/shared), unshare authz (owner/moderator/other→403).
- `engagement.service.spec.ts` — self/contributor 204, Redis NX dedupe 204, recruiter EXISTS arms (admin ✓ / moderator ✓ / plain member ✗ / deleted company ✗), same-tx counter increment, link-click no-dedupe.
- `lib/work-feed/scoring.spec.ts` — golden fixtures, weight-sum sanity, component caps, recency determinism vs anchor.
- `work-feed.service.spec.ts` — scope arms, diversification pass (fixture with 5 works by one author → 3 in top 20), cursor `{t0, offset}` round-trip, fallback flag, most_vouched keyset triple.
- `engagement.service (content) spec` — react on work → 422; react on text/article/event → unchanged; unreact on work allowed.
- Worker specs — post-counters vouch arms (±1, floor); fan-out `work.vouched` aggregation + `work.recruiter_viewed` actor-less arm + `mapCategory('work.')`; scheduler: two new reconcile arms + rollup job registration + delegation call; activity worker: vouch/share arms + **absence** of view arms.
- `work-analytics.service.spec.ts` — rollup SQL arithmetic (mocked), recruiter-notification emission gate (`count>0`), owner-only 403, trendingSkill null-case.

### WS9.3 — Integration tests (testcontainers)

- **`works.test.ts` (new flagship):** author publishes a work with skills+intents → second user vouches "react" → creator notified; vouch appears in `GET /works/:id/vouches` and the creator's `/users/:id/vouches-received` + profile `vouchedSkills` (exit-gate line) → duplicate vouch idempotent → 11th vouch same day 429 (rate limit, Redis-real) → withdraw → counter reconciles (run reconcile arm, assert equality) → author cannot vouch own work (403) → like on the work 422, like on a text post still 200 → skills PUT post-window succeeds; removing the vouched skill 409 → intents PUT + status flip → share to community (member ✓) → work surfaces in that community's feed at share time (`sort_ts` order asserted) → non-member share target reported `forbidden` → views fired by three users incl. the Stage-8 recruiter fixture (dedupe: repeat view 204) → link-click → run `rollupDaily` for today → `work_daily_stats` row matches (views/unique/recruiter/clicks/vouches) and re-run leaves it unchanged (idempotent) → recruiter-view notification exists → `GET /works/:id/analytics` totals + series correct, non-owner 403 → `GET /works/feed?sort=recommended` ranks the engaged work above a fresh zero-engagement work (deterministic fixture — dev-plan "ranking determinism" test) and `sort=newest` inverts it; `most_vouched` orders by the counter.
- `event-bus.test.ts` (extend) — the five WS2.2 routing assertions.
- `migration.test.ts` (extend) — new tables/enums/uniques/CHECKs + FTS guard.

### WS9.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy          # testcontainers + local dev DB
docker build -f infra/docker/Dockerfile.api .
```

Manual (`npm run dev`, three sessions — A creator, B viewer, C Stage-8 recruiter): A publishes a work with skills + "Looking for: Backend Dev" intent → B's works feed shows the card (skills chips, intent line, "Vouched by 0 · Viewed 0") → B opens (view fires), vouches "figma" with a note → A's notification + A's profile shows "figma — vouched by 1 peer" → B tries the like button on the work (422) and on a text post (works) → A shares to a community; the card appears in that community feed → C (company admin) views the work → next-day rollup (trigger `rollupDaily` manually) → A's analytics shows views/unique/1 recruiter view + "Recruiters viewed your work" notification → feed sort toggles reorder correctly → `GET /api/docs` lists every new endpoint.

### WS9.5 — Exit gate checklist (dev-plan Stage 9 gate + stage-specific)

- [ ] Migration applies clean (all-additive); FTS guard + all Stage 0–8 constraints green.
- [ ] **Vouch loop** — vouch a specific skill → creator's per-skill micro-references (endpoint + profile embed) update; uniqueness + withdraw idempotency proven; self/contributor blocked; 10/day rate limit enforced; no downvouch path exists.
- [ ] **Like replacement scoped to works** — reactions rejected on works only; every other post type regression-pinned.
- [ ] **Ranked feed** — recommended blend ranks engagement fixtures deterministically with recency fallback; newest/most_vouched keysets stable; diversification cap holds; empty scopes fall back with `fallback: true`.
- [ ] **Intent tags** — set at upload, rendered on every work card, open→filled lifecycle works post-window.
- [ ] **Community sharing** — share rows respect membership + posting access; shared work surfaces in the community feed at share time; visibility rule (`everyone`-only) enforced; unshare by owner/moderator.
- [ ] **Analytics** — nightly rollup idempotent + correct (views/unique/recruiter/clicks/vouches/comments); creator dashboard + profile aggregate read it; recruiter-view notification fires; owner-only.
- [ ] **Counters** — `vouch_count`/`view_count` denorms + nightly reconcile arms proven.
- [ ] Events typed + routed per WS2 (empty route documented); no new queues; `work.` category mapping proven.
- [ ] Seed demos the full loop; full CI green (lint → typecheck → unit → integration → migrate deploy → docker build); all Stage 0–8 suites stay green.

**Dev-plan exit gate:** _a viewer vouches a specific skill on a work and it appears in the creator's per-skill micro-references; the work feed ranks by engagement with recency fallback; a creator sees their analytics; a work carries an intent tag + community shares end-to-end._

---

## Appendix A — New/changed files at a glance

**New module** — `src/modules/works/` (works.controller; services: vouches / work-social / shares / engagement / work-analytics / work-feed; schemas: vouch / intent / share / engagement / work-feed / work-analytics; index barrel).

**New lib** — `src/lib/work-feed/` (`scoring.ts` + `scoring.spec.ts` — `WORK_FEED_WEIGHTS`, `scoreWork`).

**Changed** — `prisma/schema.prisma` (+ `…_stage9_work_section` migration); `src/lib/domain/events/event-envelope.ts`; `src/workers/dispatcher.worker.ts`; `src/workers/notification-fan-out.worker.ts`; `src/workers/post-counters.worker.ts`; `src/workers/scheduler.worker.ts` (+ `src/lib/queue/job-names.ts`); `src/modules/profile/activity-log.worker.ts`; `src/modules/content/` (engagement.service like-block; portfolio.service skills/intents + 3 barrel methods; portfolio.schema; index); `src/modules/feed/feed.service.ts` (communityFeed surfacing + work-card hydration); `src/common/interceptors/rate-limit.interceptor.ts`; `src/modules/profile/{profile.service,profile.module}.ts` (micro-reference embed); `src/modules/events/events.module.ts` (works-barrel import for scheduler delegation); `src/app.module.ts`; `prisma/seed.ts`; `test/factories/prisma-mock.factory.ts`; `test/integration/{migration,event-bus}.test.ts` + new `works.test.ts`.

**Deliberately untouched** — `resume-service/`; queue topology (`queues.ts`/`queue.module.ts` — zero new queues/workers); `AnalyticsRollupWorker`/`community_analytics_daily`; search indexer (C#11); `.env`/compose/CI.

**Dependencies** — none added.

## Appendix B — Edge-case coverage map

| Edge case                                                                           | Handled in                                                |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Vouch on own / contributed work → 403                                               | WS3.2 `cannot_vouch_own_work`                             |
| Vouch skill not on the work → 422                                                   | WS3.2 `skill_not_on_work`                                 |
| Duplicate vouch (same skill) → idempotent no-op                                     | WS3.2 P2002 catch (note not updated — C#9)                |
| Withdraw nonexistent vouch → 200 `{removed:false}`                                  | WS3.2                                                     |
| 11th vouch in 24h → 429                                                             | WS2.4 `vouch` class                                       |
| Vouch on draft / deleted / invisible / non-work post → 404                          | WS3.2 guards (`postVisibilityPredicate`)                  |
| Like a work → 422; like anything else → unchanged                                   | WS3.4 (+ regression tests)                                |
| Unlike a pre-existing like on a work → allowed                                      | WS3.4 (unreact untouched)                                 |
| Work deleted → vouches/shares/views vanish from every read                          | soft-delete joins in every aggregate/list (WS3.2/3.5/WS8) |
| Creator removes a vouched skill → 409 with skill list                               | WS4.2 `skill_has_vouches` (C#12)                          |
| Skills/intents/shares after the 4h edit window → allowed                            | §0 exemption row; WS4.2/WS5.1                             |
| Content edits after 4h → still blocked                                              | untouched `updatePortfolio` window                        |
| Share a connections-only or draft work → 422                                        | WS5.1 `work_not_shareable` (C#10)                         |
| Share to a community the owner isn't in / can't post in → per-community `forbidden` | WS5.1 results array                                       |
| Duplicate share → per-community `already_shared` no-op                              | WS5.1 PK upsert                                           |
| Unshare by community moderator → allowed; by stranger → 403                         | WS5.1                                                     |
| Shared work surfaces at share time, not publish time                                | WS5.2 `COALESCE` sort key                                 |
| Self/contributor view or click → not counted                                        | WS6                                                       |
| Repeat view within 6h → 204, not stored                                             | WS6 Redis NX dedupe                                       |
| Viewer's recruiter status changes later → history unchanged                         | `is_recruiter` captured at view time (§0)                 |
| Analytics for a work you don't own → 403                                            | WS8.2                                                     |
| Rollup re-run (redelivery/manual) → identical row, one notification                 | WS8.1 upsert + deterministic event id                     |
| >3 works by one creator in top 20 → demoted                                         | WS7.3 diversification                                     |
| Empty following/communities scope → discover fallback flagged                       | WS7.3 `fallback: true`                                    |
| New user, no connections/skills → engagement+recency-ranked discover                | WS7 cold-start (§0)                                       |
| Pagination under counter drift → marginal reorder accepted                          | WS7.3 `{t0, offset}` cursor (C#7)                         |
| Pre-Stage-9 works have no skills → owner adds via `PUT /works/:id/skills`           | §0 window-exemption row                                   |

## Appendix C — Open items flagged for product (do not block build)

1. **Vouch weight formula + decay (§17.10 #1/#4)** — V1 writes `weight = 1.0` for everyone; the column + `VOUCH_WEIGHTS` seam await the Stage-11 reputation formula (voucher verified score, seniority, confidence, spam decay) and the cold-start bootstrap decision (LinkedIn/GitHub signals).
2. **Quiet vouches (§17.10 #3)** — column ships `false`; the API to set it, and the "counts for weighting but hidden from lists" read rules, are V2 (user decision: public-only V1).
3. **Co-contributor vouches (§17.10 #2)** — spec wants them allowed with a marker + reduced weight; with weight=1 a marker is meaningless, so V1 blocks author + contributors. Revisit with #1.
4. **Reciprocity / coordination detection (§17.10 #5)** — Stage 11 (dev-plan D2 vouch-gaming row). V1 = rate limit + uniqueness only.
5. **Premium analytics gating** — recruiter _identification_ (who viewed), percentile ranks, peer benchmarks, exports = the billing-gated V2 tier; V1 ships free counts. `work_views` rows already carry everything the premium reads need.
6. **Trending notifications & percentile ranks** — "top 5% of your community this week" needs community benchmark aggregates that don't exist; deferred with #5. `work.recruiter_viewed` is the only rollup-driven notification in V1.
7. **No `work.viewed` bus event / cursor drift** — engagement capture is direct-insert (deviation from the dev-plan shorthand); the recommended-feed cursor re-ranks per page (marginal reorder under counter drift). Both are the spec's own Phase-1 posture; the raw tables are the future `feed_engagement_events` superset for ranking-weight tuning.
8. **"Following" scope = accepted connections** — Hatch has no user-follow mechanism. If product wants true creator-follows (asymmetric), that's a new Stage-2-adjacent feature; the scope arm is one predicate swap.
9. **Duplicate vouch ignores the new note** — idempotent no-op keeps writes simple; a note-update semantic is one UPDATE away if product wants it.
10. **Community-share visibility rule** — only `everyone`-visibility works are shareable; sharing a connections-only work would need a "shared-into-community implies member visibility" model change. Also: `work_views.community_id` is stored but no per-community stats endpoint exists yet (spec §17.5 item 5).
11. **Search does not index work skills** — the portfolio FTS doc body is unchanged (skills added post-publish would need a reindex trigger). Add `work.skills_updated` → SEARCH_INDEXER when skill-search matters.
12. **Vouch-protected skill removal** — 409 protects vouchers' signal but means a mis-tagged skill with one vouch is stuck; alternative (orphan the vouches, hide them) needs a product call.
13. **Micro-reference summaries are read-time** — one indexed GROUP BY; at scale, promote to a `user_skill_vouch_summary` table fed by the existing `work.vouched`/`work.vouch_withdrawn` events + reconcile.
14. **`WORK_FEED_WEIGHTS` v1 blend** — views+clicks merged into one `engagement` component (no CTR/dwell aggregates yet); the spec's 7-signal table (incl. dwell + commenter reputation) lands with Stage-11 weighting. Weights isolated and flagged for product review, ATS-precedent.
