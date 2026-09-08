# Database

The Hatch API is backed by a single **PostgreSQL 16** database, accessed
exclusively through **Prisma**. This document describes the schema conventions,
the data model by domain, and the operational workflows. It is a companion to
the source of truth, [`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma)
(~1,965 lines: ~75 models, ~55 enums), and the migration history in
[`backend/prisma/migrations/`](../../backend/prisma/migrations/).

For the *why* behind specific tables, see the per-stage design guides in
[`../development/history/`](../development/history/) and [`../api/`](../api/).

---

## 1. Engine & connectivity

| | |
|---|---|
| Engine | PostgreSQL 16 |
| ORM | Prisma (`prisma-client-js`, `previewFeatures = ["postgresqlExtensions"]`) |
| Extensions | `citext` (case-insensitive email/username), `pg_trgm` (fuzzy search), `vector` (pgvector — job matching) |
| Local | docker-compose Postgres on `:5433` — must be the `pgvector/pgvector` image (Neon ships pgvector natively in prod) |
| Prod | Neon (managed, autoscaling) |
| `DATABASE_URL` | **Pooled** connection — app runtime |
| `DIRECT_DATABASE_URL` | **Direct** connection — migrations only (`prisma migrate`) |

Two connection strings is a hard requirement: connection poolers (PgBouncer /
Neon pooler) can't run DDL, so migrations must bypass them.

## 2. Schema conventions

| Convention | Detail |
|---|---|
| **Table names** | `snake_case`, always via `@@map` (e.g. model `UserConnection` → table `user_connections`). Prisma fields stay `camelCase` with `@map`. |
| **Primary keys** | `String @id @db.Uuid` — **UUIDv7 generated app-side** (`src/lib/db/id.helper.ts`, `uuidv7` package), *not* a DB default. UUIDv7 is time-ordered, so `id` sort == insertion-time sort (relied on for message paging). Exception: `DeadLetterJob` uses `@default(uuid())` (v4 — ops table, order irrelevant). |
| **Join / edge tables** | Composite PK `@@id([a, b])`, no surrogate id (e.g. `community_members`, `reactions`, `post_saves`, `job_applications` uses a surrogate + `@@unique([jobId, applicantId])`). |
| **Timestamps** | All `@db.Timestamptz()`. `created_at` (`@default(now())`), `updated_at` (`@updatedAt`), `deleted_at` (nullable). Dates without time use `@db.Date` (experience/education, daily-stat partitions). |
| **Soft delete** | `deleted_at IS NULL` filter on `User`, `Post`, `Comment`, `Community`, `Event`, `Company`, `Job`, `Conversation`, `Message`. Hard deletes happen only in the account-purge job. |
| **Cascade** | Child rows use `onDelete: Cascade` to their owner. Exceptions: `Comment.parent` → `SetNull` (keep orphaned replies), `Post.job` / `Post.company` → no action (share-card projections). |
| **String caps** | Enforced at the column (`@db.VarChar(n)`) *and* in Zod — e.g. `content_text VarChar(10000)`, `headline VarChar(100)`, `about_me VarChar(1500)`, comment `content_body VarChar(1000)`, message `content_body VarChar(5000)`. |
| **Enums** | ~55, every one `@@map`ped to `snake_case`. They encode the domain vocabulary (reaction types, application statuses, community roles, event states, …). |
| **JSONB** | Used for genuinely schemaless / list payloads (`@db.JsonB`) — see §6. |
| **Denormalised counters** | Kept on the parent row, maintained by workers + a nightly reconcile — see §5. |
| **Projection tables** | Some tables carry **raw ids and no Prisma relations** by design (read models / analytics): `activity_log`, `community_analytics_daily`, `search_documents`, `work_daily_stats`, `work_views`, `work_link_clicks`, `post_author_mutes`, `user_connections`, `dead_letter_jobs`. |
| **Raw-SQL additions** | Migrations add things Prisma can't express: `CHECK` constraints (`chk_repost_self`, `chk_comment_depth`, `user_id <> connection_id`), a normalised-pair `UNIQUE` on `user_connections`, the `tsv` tsvector column + GIN index on `search_documents`, and the `vector(1024)` columns + IVF/HNSW indexes on `job_embeddings` / `seeker_match_profiles`. |

## 3. Data model by domain

### 3.1 Identity, profile & settings

| Table | Notes |
|---|---|
| `users` | The hub. `clerk_id` unique (Clerk is the IdP); `primary_email` + `username` are `citext` unique. Lifecycle in `account_status` (`pending_onboarding`→`active`; `suspended`; `pending_deletion`). Onboarding progress: `is_onboarding_complete` + `onboarding_step`. Denorm `connection_count`. Badges: `is_hatch_pro`, `is_campus_rep`, `is_verified`. Soft-deletable. |
| `identities` | Per-provider linkage (`@@unique([provider, providerSub])`). `provider ∈ {google, apple, email}`. |
| `role_profiles` | One row per `(user_id, role)`. Full answer set in `data` JSONB; a few columns "promoted" for querying (`industry`, `stage`, `experience_level`, `primary_skill`). |
| `user_topics` | Interests — `@@id([userId, topicName])`. |
| `user_experiences` / `user_educations` | About tab; `@db.Date` ranges + `is_current`; `description VarChar(1000)`. |
| `user_skills` | `@@id([userId, skill])`. |
| `user_social_links` | `@@id([userId, platform])` + `@@unique([platform, url])`. |
| `user_privacy_settings` | 1:1, **created lazily** — absence = defaults (`DEFAULT_PRIVACY` in `settings.schema.ts`), so a user who never opened the screen isn't treated as opted-out. Per-field `show_*` flags + `posts_visibility` / `community_visibility` / `contact_visibility` enums. |
| `user_notification_settings` | 1:1 toggle set (global `all_enabled` + per-category). |
| `activity_log` | Projection for the profile "Activities" tab. `@@index([userId, createdAt desc])`. Written by `ActivityLogWorker` off domain events. |

### 3.2 Connections

| `user_connections` | `state ∈ {pending, accepted, blocked}`, `requested_by`. Raw-id graph table (no relations). `CHECK (user_id <> connection_id)` + a normalised-pair `UNIQUE` (added in SQL) prevent self-connect and duplicate edges. Indexed both directions on `(*, state)`. Denorms into `users.connection_count`. |

### 3.3 Media

| `media_assets` | Owner + `kind` (`avatar`, `cover_image`, `post_media`, `event_poster`, `chat_*`, `resume`, `community_*`, …), `storage_key`, `cdn_url`, `content_type`, `byte_size`, `width`/`height`, `status` (`pending`→`ready`/`failed`). Bytes go direct-to-S3 via presigned PUT; a post-processing worker flips `status` and fills dimensions/`cdn_url`. |

### 3.4 Communities

| Table | Notes |
|---|---|
| `communities` | `visibility` (public/private), `posting_access` (everyone/approved/admins), `events_enabled`/`event_access`, `discussions_enabled`/`discussion_access`, denorm `member_count`, `is_recommended` (onboarding). Soft-deletable. |
| `community_members` | `@@id([communityId, userId])`, `role` (member/admin/moderator/analyst), `status` (active/banned), `is_approved_poster`. `@@index([userId])` for "my communities". |
| `community_tags` / `community_guidelines` | Ordinal-keyed child rows (atomic clear + batch re-insert pattern). |
| `community_invites` / `community_join_requests` | `pending`→`accepted`/`declined` (`approved` for requests). Indexed for "my pending invites" and the admin approval queue. |
| `community_analytics_daily` | `@@id([communityId, date])` pre-aggregated rollup — the analyst panel **never** reads transactional tables. `hourly_activity` JSONB (`{"0":n,…,"23":n}`). |

### 3.5 Content — posts (polymorphic) + editors

| Table | Notes |
|---|---|
| `posts` | The polymorphic spine. `post_type ∈ {text, media, article, work, event, job}`. `content_text VarChar(10000)`, `visibility`, optional `community_id` (one per post in V1), `status ∈ {published, draft, scheduled, pending_verification}` (`pending_verification` = a Work awaiting Vinden, author-visible only), `scheduled_for`, self-ref `is_repost_of`, Stage-8 `job_id`/`company_id` for share-cards. Denorm counters: `like/comment/repost/share/save_count`. `edited_at` (4-hour edit window enforced in service). Soft-deletable. Indexes for every read path: `(visibility, created_at desc)`, `(author_id, created_at desc)`, `(community_id, created_at desc)`, `(company_id, created_at desc)`, `(status, scheduled_for)`. |
| `post_media` | `@@unique([postId, ordinal])` — ordered carousel. |
| `post_tags` | `@@id([postId, tag])`, `@@index([tag])`. ≤10 app-enforced. |
| `blogs` | 1:1 with a `post` (`post_id` is the PK). `content_md` is **Markdown TEXT** — no block JSON. `title VarChar(200)`, `description VarChar(300)`, `cover_media_id`. |
| `portfolios` | 1:1 with a `post`. `work_type`, date range + `is_current`, `visibility` (incl. `only_me`), `self_project`, external links (`github_url`, `figma_url`, `youtube_url`, `docs_url`, `medium_url`, `dribbble_url` + `dribbble_profile_url` for Vinden), optional linked `project_id`. Works-only denorm `vouch_count` + `view_count`. |
| `portfolio_blocks` | Ordered block set (`@@unique([portfolioId, ordinal])`). `block_type ∈ heading\|paragraph\|list\|divider\|tags\|link\|mention\|button\|image\|code\|file\|embed`; `content_text`, `media_id`, `meta` JSONB (`{language, embedProvider, url}`). |
| `projects` | Reusable project a portfolio can attach to; `category ∈ {open_source, academic, company, startup, other}`. |
| `portfolio_contributors` | `@@id([portfolioId, userId])`. |

### 3.6 Content — engagement

| Table | Notes |
|---|---|
| `reactions` | `@@unique([postId, userId])` — one active reaction per user per post. `reaction_type ∈ {like, celebrate, support, love, insightful, funny}`. |
| `comments` | Threaded, `parent_comment_id` self-ref (`SetNull` on parent delete), `depth 0..2` (`CHECK chk_comment_depth`), `content_text VarChar(1000)`, denorm `like_count`, soft-deletable ("This comment was deleted."). Indexed `(post_id, created_at)` + `(parent_comment_id)`. |
| `comment_reactions` | `@@id([commentId, userId])` — comment likes. |
| `post_saves` | `@@id([postId, userId])` + `@@index([userId, created_at desc])` for the "Saved" list. |
| `reposts` | `@@id([postId, userId])`; also creates a `posts` row with `is_repost_of` set. |
| `post_author_mutes` | Raw-id graph table (`@@id([muterId, mutedAuthorId])`) — hide a person from your feed. |
| `reports` | `entity_type ∈ {post, comment, profile, community, event, job, company}`, `reason` + `detail`, `status ∈ {pending, reviewed, actioned, dismissed}`, optional `community_id` to scope the moderator panel. `@@unique([reporterId, entityType, entityId])` — one report per user per entity. |

### 3.7 Search

| Table | Notes |
|---|---|
| `search_documents` | Projection (`@@unique([entityType, entityId])`), `entity_type ∈ post\|blog\|portfolio\|user\|community`, `title`/`body`, `visibility` mirror for query-time filtering. A `tsv tsvector` column + GIN index are added via raw SQL; `pg_trgm` backs fuzzy matches. Kept current by the search-index worker off domain events. |
| `user_recent_searches` | `@@unique([userId, query])` (upsert bumps `created_at`), capped at 10 in-app. |

### 3.8 Messaging & realtime

| Table | Notes |
|---|---|
| `conversations` | `type ∈ {direct, group, community}`. `direct_key` = `"{minUserId}:{maxUserId}"` unique (dedupes 1:1). `community_id` unique for `type=community`. `send_permission` / `add_permission` (`everyone`/`admins`). Denorm `last_message_id` / `last_message_at`. `@@index([type, last_message_at desc])`. |
| `conversation_participants` | `@@id([conversationId, userId])`, `role`, `is_muted`/`is_pinned`, `notif_level` (`all`/`mentions`), `show_read_receipts`, `last_read_message_id` / `last_delivered_message_id` (receipts). `@@index([userId, isPinned])` — pinned-first inbox. |
| `messages` | `id` UUIDv7 ⇒ **id order == time order**. `content_type ∈ {text, image, audio, document, location}`, `content_body VarChar(5000)`, `attachment_media_id`, `location_lat/lng`, `client_nonce` (idempotent send), `reply_to_message_id` / `forward_of_message_id`, `link_preview` JSONB, soft-delete with `deleted_scope` (`everyone`). `@@index([conversationId, id desc])` — history paging + sync backfill. |
| `message_hides` | `@@id([messageId, userId])` — per-user "delete for me" (the enum can't say *who* hid it). |
| `user_devices` | Push registration — `platform ∈ {ios, android}`, `push_token` unique. |
| Realtime | No table — the Socket.IO gateway keeps presence in Redis (60s TTL) and fans out `server.to(room)` via the Redis adapter. Events: `MESSAGE_NEW/UPDATED/DELETED`, `CONVERSATION_NEW/UPDATED`, `TYPING`, `READ_UPDATED`, `UNREAD_COUNTS`, `NOTIFICATION_BADGE`. |

### 3.9 Events

| Table | Notes |
|---|---|
| `events` | `creator_id`, optional `community_id` / `company_id`, `post_id` unique (the feed card, set at publish). `start_at`/`end_at` `timestamptz` + `timezone` (IANA, display metadata). `category` + `event_type` (the Discover bucket), `price_type` (`free`/`paid` — paid is display-only in V1), `capacity` (NULL = unlimited) + denorm `attendee_count`, `status ∈ {draft, upcoming, live, past, cancelled}` (`live`/`past` materialised by a delayed job but reads always re-derive). Soft-delete = moderation removal only. Indexes: `(status, start_at)`, `(community_id, start_at)`, `(company_id, start_at)`, `(creator_id, start_at desc)`. |
| `event_speakers` / `event_guidelines` / `event_tags` | Ordinal- or tag-keyed child rows. |
| `event_attendees` | `@@id([eventId, userId])` kills double-RSVP at the constraint; `state ∈ {attending, withdrawn}`. Capacity-safe RSVP uses raw SQL. `@@index([userId, state])` for "My Events". |
| `event_saves` | `@@id([eventId, userId])`. |
| `.ics` export | `GET /events/:id/calendar.ics` — hand-rolled RFC-5545, no table. |

### 3.10 Company & recruiter panel

| Table | Notes |
|---|---|
| `companies` | `name`, `logo_media_id` / `banner_media_id`, `tagline`, `description VarChar(100)`, `industry_tags` JSONB (string[]), `size` / `company_type` / `investment_stage`, `website_url`, denorm `follower_count`, `is_verified` (V2 seam), `created_by`. Soft-deletable. Writes are CompanyModule-only; the jobs module keeps read-only card-hydration joins. |
| `company_locations` / `company_social_links` / `company_benefits` / `company_culture_media` | Child rows keyed by composite PK (platform / ordinal / benefit). App-enforced caps (≤10 locations, ≤15 benefits, …). |
| `company_members` | `@@id([companyId, userId])`, `role ∈ {admin, moderator, member}`, `title` (People-tab display). The **contextual-authorization table** — read via `src/lib/company-access` (shared with EventsModule). |
| `company_follows` | `@@id([companyId, userId])`. |
| `interviews` | Per `application_id`; `scheduled_at`, `duration_minutes`, `mode` (`online`/`in_person`), `location_or_link`, `assigned_to` (interviewer), `status ∈ {scheduled, completed, cancelled}`, `notes`. `@@index([status, scheduledAt])` for the Upcoming/Completed/Cancelled tabs. |

### 3.11 Jobs & ATS

| Table | Notes |
|---|---|
| `jobs` | `company_id`, `role_title`, `employment_type`, `work_mode`, `salary_min/max` (both null = "not disclosed") + `salary_currency` (default `INR`) + `salary_period`, `visa_sponsorship`, `description VarChar(10000)`, `urgency` (`none`/`hiring_urgently`), `hiring_contact_id`, `status ∈ {draft, active, paused, closed}`, `posted_at` (set on activation). Soft-deletable. `@@index([status, posted_at desc])` = the feed scan. |
| `job_skills_required` | `@@id([jobId, skill])` (lowercased) + `@@index([skill])` — preference + résumé-keyword filter. ≤20. |
| `job_locations` | `@@id([jobId, location])`. ≤5. |
| `job_saves` / `job_hides` | `@@id([jobId, userId])`. `job_hides` = the 3-dot "Hide Job" per-viewer feed exclusion. |
| `job_applications` | Surrogate id + `@@unique([jobId, applicantId])` (duplicate apply killed at the constraint). `resume_media_id` NOT NULL (snapshot at apply time), `cover_letter VarChar(2000)`, `status ∈ ApplicationStatus` (`applied`→`under_review`→`shortlisted`→`interview`→`offered`/`rejected`), ATS scores (`match_score`, `skill_match_score`, `portfolio_relevance_score`, `experience_level_score`, `profile_completeness_score` — written by `AtsScoringWorker`, null until scored). `@@index([jobId, matchScore desc])` = recruiter ranking. |
| `job_preferences` | 1:1 (`user_id` PK). `skills` / `work_modes` / `job_types` / `markets` JSONB arrays (some applied to matching, some stored-only in V1). `only_remote` / `only_responsive` filters. |
| `candidate_resumes` | 1:1. `resume_media_id`, `status ∈ {processing, ready, failed}`, `keywords` JSONB (string[≤10], written by `ResumeParseWorker` only via the AI sidecar), `suggestions` JSONB (form-fill hints — the saved `job_preferences` always win). |

### 3.12 Job matching (pgvector)

| Table | Notes |
|---|---|
| `job_embeddings` | 1:1 with `jobs`. `embedding vector(1024)` — Prisma `Unsupported()`, **written only via `$executeRaw`**; may be absent (matching then runs lexical-only). `model` + `content_hash` (sha256 of embedded text — skips re-embedding untouched jobs on backfill). Dimension must equal the AI sidecar's `embed_dimension`. |
| `seeker_match_profiles` | 1:1 with `users`. `embedding vector(1024)` + `skills` JSONB (`WeightedSkill[]` — `{skill, weight, source, verified}`), `families` JSONB (family → share, drives a discipline guard), `skill_count` / `verified_skill_count` / `has_resume`. Built from Work skills + résumé keywords. |

Recall path: filter `job_preferences` → take up to `MATCH_POOL_SIZE` (default 400) → vector re-rank against `seeker_match_profiles.embedding` → return the feed page. The embedding-provider API key lives **only** in the AI sidecar.

### 3.13 Work section — social layer (Stage 9)

| Table | Notes |
|---|---|
| `work_skills` | `@@id([postId, skill])` (lowercased) + `@@index([skill])`. Authored metadata (≤10/work). |
| `work_vouches` | The engagement primitive — a viewer validates a **specific skill** a Work demonstrates (**replaces Like on works**). `@@unique([postId, voucherId, skill])`, `weight` (cached, reputation seam), `note VarChar(140)`. Indexes: `(post_id, skill)` per-skill counts, `(voucher_id, created_at desc)` vouches-given + rollup, `(created_at)` rollup scan. Denorms into `portfolios.vouch_count`. |
| `work_intents` | "What do you want next?" — `intent_type ∈ {showcasing, collaborators, opportunities, feedback, beta_testers, investors, hiring}`, `status ∈ {open, filled}`. `@@unique([postId, intentType])`, ≤7/work. |
| `work_community_shares` | `@@id([postId, communityId])` — one Work surfaced into a community (share-row, not a card projection). |
| `work_views` / `work_link_clicks` | Engagement capture — **direct insert, no bus event**. Raw viewer id. `source ∈ {feed, profile, community, search, direct}`, `is_recruiter` captured at view time, `dwell_seconds`. |
| `work_daily_stats` | `@@id([postId, statDate])` — nightly rollup (`WorkAnalyticsService.rollupDaily`, idempotent upsert): views, unique/recruiter views, link clicks, vouches/comments gained. Powers the creator dashboard. |

### 3.14 Vinden — proof-of-work verification

| `work_verifications` | 1:1 with a Work `post` (`post_id` PK, upserted on re-verify). `status ∈ {processing, completed, failed, unverifiable}`, `source_type ∈ {github, pdf, pptx, gdoc, gslides, medium, dribbble}`, `source_ref`, `confidence 0..100` (ownership cap ⇒ ~76 max), `work_score 0..100`, `score_components` / `strong_signals` / `weak_signals` / `concerns` JSONB, `detected_skills` `String[]` (∩ `work_skills` at read = evidence-backed), `skill_scores` JSONB, `step_outputs` JSONB (raw sidecar payload — owner-only in the API), `report_version`. Produced by `VerificationWorker` calling the AI sidecar; on `completed` it promotes the post from `pending_verification` → `published`. |

### 3.15 Operational

| `dead_letter_jobs` | Exhausted BullMQ jobs — `queue`, `job_name`, `payload` JSONB, `error` TEXT, `attempts`, `failed_at`, `replayed_at`. Lets ops inspect + replay (`backend/scripts/replay-dlq.ts`) without Redis. Indexed on `queue` + `failed_at`. |

## 4. Relationship overview

`users` is the hub; almost every table has a `user_id` / `author_id` / `owner_id`
FK back to it with `onDelete: Cascade`. The other structural spines:

- **`posts`** fans out to `blogs` (1:1), `portfolios` (1:1), `post_media`, `post_tags`, `comments`, `reactions`, `post_saves`, `reposts`, and the whole Work social layer (`work_skills`, `work_vouches`, `work_intents`, `work_views`, `work_link_clicks`, `work_daily_stats`, `work_verifications`).
- **`communities`** → `community_members`, `_tags`, `_guidelines`, `_invites`, `_join_requests`, `work_community_shares`; and `posts.community_id`.
- **`companies`** → `jobs`, `company_*` child tables, `company_members`, `company_follows`; and `posts.company_id`, `events.company_id`.
- **`jobs`** → `job_skills_required`, `job_locations`, `job_saves`, `job_hides`, `job_applications` → `interviews`; plus `job_embeddings` (1:1).
- **`conversations`** → `conversation_participants`, `messages` → `message_hides`.
- **`events`** → `event_speakers`, `_guidelines`, `_tags`, `_attendees`, `_saves`; and `events.post_id` (1:1 card).

## 5. Denormalised counters

Kept on the parent row for O(1) reads; updated by workers in-path and **reconciled
nightly** so drift self-heals:

| Column | Reconcile source |
|---|---|
| `users.connection_count` | `count(user_connections WHERE state='accepted')` |
| `posts.{like,comment,repost,share,save}_count` | the respective engagement tables |
| `comments.like_count` | `comment_reactions` |
| `portfolios.vouch_count` / `view_count` | `work_vouches` / `work_views` |
| `communities.member_count` | `community_members WHERE status='active'` |
| `companies.follower_count` | `company_follows` |
| `events.attendee_count` | `event_attendees WHERE state='attending'` |
| `conversations.last_message_*` | latest `messages` row |

## 6. JSONB columns

| Table.column | Shape |
|---|---|
| `notifications.aggregated_actor_ids` | `string[]` — "X and N others" grouping |
| `role_profiles.data` | the full role-specific onboarding answer set |
| `community_analytics_daily.hourly_activity` | `{"0":n, …, "23":n}` |
| `portfolio_blocks.meta` | `{language, embedProvider, url}` etc. per block type |
| `messages.link_preview` | unfurled OG metadata |
| `companies.industry_tags` | `string[]` chips |
| `job_preferences.{skills,work_modes,job_types,markets}` | arrays; some applied to matching, some stored-only |
| `candidate_resumes.{keywords,suggestions}` | `string[≤10]` / `{role, location, yearsExperience}` |
| `seeker_match_profiles.{skills,families}` | `WeightedSkill[]` / `{family: share}` |
| `work_verifications.*` signals | `[{code, message}]`, `[{skill, score}]`, raw sidecar payload |
| `dead_letter_jobs.payload` | the original BullMQ job data |

## 7. Indexing strategy

- **Keyset pagination everywhere.** Composite `(<filter>, created_at DESC)` (or `id DESC`) indexes back every list: feed (`posts (visibility, created_at desc)`, `(author_id, …)`, `(community_id, …)`), notifications (`(recipient_id, is_read, created_at)`), messages (`(conversation_id, id desc)`), saved lists, "my events", recruiter ranking (`(job_id, match_score desc)`), etc. No `OFFSET`, no `COUNT(*)` on the hot path.
- **Lookup indexes** on every FK used for a reverse read (`community_members(user_id)`, `job_saves(user_id)`, `company_members(user_id)`, …).
- **`@@unique`** doubles as the integrity guard for toggles/edges (one reaction per user/post, no double RSVP, no duplicate apply, one report per entity).
- **GIN / `pg_trgm`** on `search_documents.tsv` (raw SQL).
- **pgvector** ANN index on `job_embeddings.embedding` / `seeker_match_profiles.embedding` (raw SQL; dimension 1024).

## 8. Migrations

- **Prisma migrate is the source of truth.** `backend/prisma/migrations/` holds ~22 timestamped migrations.
- Local: `npm run prisma:migrate` (`prisma migrate dev`) — creates a migration from schema drift and applies it via `DIRECT_DATABASE_URL`.
- CI / prod: `npm run prisma:deploy` (`prisma migrate deploy`) — applies pending migrations only, no drift detection. Runs in the PR pipeline and on deploy.
- `npm run prisma:generate` regenerates the client (also runs on `postinstall` paths).
- Constraints Prisma can't model (`CHECK`, partial/normalised `UNIQUE`, `tsvector`, `vector` columns + ANN indexes) are hand-written `ALTER TABLE` / `CREATE INDEX` statements inside the relevant migration's `migration.sql`.
- **Expand/contract only.** New columns are nullable or defaulted; renames/drops are done in two deploys. Stage-8's extension of the Stage-7 `companies` stub is the reference example.

## 9. Seed data

`backend/prisma/seed.ts` (`npm run prisma:seed`, `ts-node`) creates a coherent
demo dataset — users across all four roles, a network of connections, posts of
every type (text, media, article, work), communities with members + guidelines,
events with RSVPs, companies with jobs + applications, and seeded conversations —
so every screen renders non-empty in local dev. `scripts/seed-load-users.ts`
generates bulk users/posts for the k6 load suite.

## 10. Data lifecycle & retention

- **Soft delete** (`deleted_at`) on user-visible entities; every read path filters it.
- **Account deletion:** `POST` sets `account_status = pending_deletion`; a delayed `account.purge` job (30 days) — reversible until it fires — then, in one transaction: deletes the Clerk user first (can't re-auth mid-purge), hard-deletes private/relationship rows (`identities`, `user_devices`, `user_recent_searches`, `user_topics`, notification settings, `notifications`, `post_saves`, `event_saves`, `job_saves`, `job_hides`, `user_connections`, `work_vouches` given), and **anonymises** the `users` row (name → "Deleted User", null out PII) — authored posts/comments/messages survive, actorless.
- **Analytics tables** (`*_daily`, `work_views`, `work_link_clicks`) are append-mostly; a retention/rollup policy for the raw event rows is an open question (PRD §27).

---

*Keep this document in sync when `schema.prisma` changes materially (new domain, new
pattern, changed lifecycle). Field-level changes live in the schema + migration.*
