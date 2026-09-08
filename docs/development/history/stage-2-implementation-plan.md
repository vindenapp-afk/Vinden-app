# Hatch — Stage 2: Onboarding, Profile & Connections — Implementation Plan

> **Companion to:** `Hatch_Architecture.md` (§7 Onboarding, §8 Profile/Connections), `Hatch_Development_Plan.md` (Stage 2).
> **Grounded in the ACTUAL codebase** as it exists after Stage 0–1, **not** the original doc's Passport/JWT design. Key deviation already baked into the repo: **authentication is Clerk** (`@clerk/backend`, svix webhooks), users are provisioned by the `user.created` Clerk webhook, and the request principal is loaded by `ClerkAuthGuard`. There are **no first-party sessions, no `user_active_sessions` table, no refresh-token rotation** — session listing/revoke is delegated to Clerk (`identity.service.ts`, exposed as `GET/DELETE /auth/sessions[/:id]`). Stage 2 must follow that reality.
>
> **Goal (Stage 2):** Full resumable onboarding; complete profile read/edit (4 tabs, experience/education/skills/socials); the connection graph + blocking; the activity-log projection; core Settings (export + delete-account request + notification settings). Completes architecture **Phase 1**.

### Why this stage matters / what it actually builds

Stage 0 gave the app a skeleton (auth, DB, queues, health checks) and Stage 1 gave it a body (a user record, media upload, notifications, presence) — but there is still no **social product** on top of it. A user can sign up and receive a push notification, but they cannot describe who they are, cannot find or add anyone else, and there is nothing for the "Activities" tab to show. Stage 2 is the stage where Hatch stops being infrastructure and starts being a networking app:

- **Onboarding** turns a bare Clerk-authenticated account into a usable profile — name, avatar, one of four role types (student/founder/professional/freelancer), interests, and starter communities — via a wizard that must survive the user closing the app mid-flow.
- **Profile** is the public-facing payoff of onboarding: everything the user entered becomes readable (their own and others') and editable, plus the free-form "About" data (experience, education, skills, social links) that onboarding doesn't collect.
- **Connections** is the actual social graph — the mechanism by which two profiles become mutually visible/linked, with request/accept/block semantics enforced at the database level so the API layer doesn't have to re-derive them.
- **Activity log** is what makes the Profile's "Activities" tab possible without a slow fan-in query across every other module — it's a dedicated projection fed by the same domain-event bus everything else already uses.
- **Settings (core)** closes the loop the account lifecycle opened in Stage 0 (`pending_deletion`, `DelayedJobHelper`) by giving the user an actual button to trigger it, plus the notification-preferences table that Stage 1's fan-out worker already reads.

Every one of these tracks is a consumer of the event bus and worker infrastructure built in Stage 0/1 — which is exactly why the precondition audit below matters: if the bus silently drops events or a worker crashes, Stage 2 features will appear to work in a manual smoke test (the HTTP response returns 200) while the async side effects (notification, activity row, counter update) never happen.

---

## 0. Preconditions — Stage 0/1 defects that block Stage 2, and their **current fix status**

Stage 2 depends on the event bus, the activity-log projection, and the notification fan-out actually working. This section was re-verified against the live codebase (not just the original review) — five of six original blockers are now fixed, one fix is incomplete, and a **new, previously-undetected bug (P7)** surfaced during re-verification. Treat this section as Stage 2, Task 0, and do not start Track 2.1–2.4 work until P7 is closed.

| # | Blocker | Why it blocks Stage 2 | Status | Detail |
|---|---|---|---|---|
| P1 | Dispatcher registry only routed `sample.test_event` (`dispatcher.worker.ts`). | Stage 1 events never reached any consumer. | ✅ **Fixed** | Registry now routes `user.created`, `post.created`, `comment.created`, `connection.requested/accepted`, `event.created/rsvp`, `mention.created`, `media.uploaded`, etc. **Caveat:** it only covers *existing* Stage 0/1 event types. None of the Stage 2 event types (`connection.removed`, `user.blocked`, `community.joined`, `onboarding.completed`, `profile.updated`, `experience.added`, `user.topics_set`) exist in the registry yet — see §7. Also note `connection.requested`/`connection.accepted` currently route to `[NOTIFICATIONS]` only, **not** `[NOTIFICATIONS, ACTIVITY_LOG]` — Stage 2 must add the `ACTIVITY_LOG` leg for both when it adds the other Stage 2 routes. |
| P2 | `NotificationFanOutWorker`/`MediaPostProcWorker` were never registered as providers; only `SampleWorker` ran on the `NOTIFICATIONS` queue. | The real notification worker never ran. | ⚠️ **Partially fixed — see P7** | `ACTIVITY_LOG`/`MEDIA_POSTPROC` are now registered in `BullModule.registerQueue`, and `NotificationFanOutWorker` / `MediaPostProcWorker` are now in `QueueModule`'s `providers`. **But `SampleWorker` was never removed**, and it still has `@Processor(QUEUES.NOTIFICATIONS)` — the exact same queue `NotificationFanOutWorker` binds. This is the condition P2 warned about, still present. Promoted to its own blocker below. |
| P3 | `Notification` model has no `updated_at` column but the worker wrote `updatedAt: new Date()` on aggregation. | Runtime crash (`Unknown argument 'updatedAt'`) on any aggregated notification. | ✅ **Fixed** | Implemented as *remove the field from the update call*, not the plan's alternate suggestion of adding an `updatedAt` column via migration. This is a valid fix (crash is gone), but note the schema still has no "last aggregated at" timestamp on `Notification` — cosmetic/future-nice-to-have only, not a Stage 2 blocker. |
| P4 | `mapCategory()` returned `'connections'`; the worker checked `settings['connections']`, but the column is `newConnections`. | Any user with a settings row had all notifications suppressed. | ✅ **Fixed** | `isCategoryEnabled()` now explicitly switches on category → `newConnections`/`events`/`mentions`/`allEnabled`-only for `activities`. This is the exact mapping Stage 2's Settings track (§6) must keep in sync with. |
| P5 | `/ready` was a stub returning `{ app: 'up' }`. | Deploys couldn't be gated on real dependency health. | ✅ **Fixed** | `HealthController` now uses Nest Terminus with a custom `PrismaHealthIndicator` (`SELECT 1`) and `RedisHealthIndicator` (`PING`) against the cache Redis. Note: only the **cache** Redis is checked, not the queue Redis — acceptable for now since BullMQ's own connection retry handles the queue side, but worth a one-line follow-up if the queue Redis becomes a deploy-blocking dependency. |
| P6 | `webhook.test.ts` didn't compile (`wh.sign()` misuse, implicit `any` header indexing). | CI `typecheck` was red. | ✅ **Fixed** | Test now signs manually via HMAC-SHA256 (`crypto.createHmac`) instead of relying on svix's `Webhook.sign`. `tsc --noEmit` and `npm run lint` are both clean (two lint regressions the fix introduced — a stray `let`, a `require()` import — were found and fixed in review). |
| P7 | **NEW — `SampleWorker` and `NotificationFanOutWorker` both bind `QUEUES.NOTIFICATIONS`.** BullMQ treats same-named `@Processor` classes as *competing consumers*: each job on that queue is claimed by whichever worker's internal loop locks it first, not by both. `SampleWorker.handle()` is a no-op logger. | Every real notification job (`user.created`, `connection.requested`, etc.) now has a nondeterministic chance of being silently swallowed by `SampleWorker` instead of processed by `NotificationFanOutWorker` — i.e. Stage 2's connection-notification happy path can flake in a way that's invisible to a single manual test and hard to reproduce. | ✅ **Fixed** | `SampleWorker` was deleted entirely (`src/workers/sample.worker.ts` no longer exists). `NotificationFanOutWorker` is now the sole `@Processor(QUEUES.NOTIFICATIONS)` consumer — confirmed via a repo-wide search for `@Processor`. `dispatcher.worker.ts`'s `sample.test_event → [NOTIFICATIONS]` routing entry was **kept** (not dead code — `canary.controller.ts` still emits it as the Stage 0 proof-of-bus event); `NotificationFanOutWorker` just no-ops that event type, which is correct/expected. `test/integration/event-bus.test.ts` was rewritten to stop claiming a "sample worker redelivery" test that no longer exists — it now honestly asserts the bus delivers the event to the sole consumer without error, and documents that it is not an idempotency test. |
| P8 | **NEW — `NotificationFanOutWorker` extends plain `WorkerHost`, not `IdempotentEventHandler`.** Found while closing P7: unlike every other worker in the queue system, it has **no `event_id`-based dedupe**. Its "aggregation" logic (`existingNotif` lookup + `aggregateCount: existingNotif.aggregateCount + 1`) only avoids duplicating the *same actor* inside `aggregatedActorIds` — it does **not** detect that the *same event* (same `event_id`) was delivered twice. | If BullMQ ever redelivers the identical job — worker crash after the DB write but before job ack, a manual retry, an at-least-once delivery hiccup — `aggregateCount` increments a second time for an event that was already fully processed, silently inflating "N people did X" counts and unread badges with no error thrown. This is a correctness bug, not a crash, so it won't show up in a manual smoke test. | ✅ **Fixed** | `NotificationFanOutWorker` now extends `IdempotentEventHandler`: its logic moved from `process(job)` into `handle(event): Promise<void>`, and the base class's `SET NX` Redis dedupe (`event:processed:notification-fan-out-worker:<event_id>`, 7-day TTL) runs before `handle()` is invoked. (Correction to this row's original fix note: no other worker actually used this pattern before — `media-postproc.worker.ts` also extends plain `WorkerHost` with no dedupe; it's a separate, lower-severity gap since media post-processing is idempotent-by-nature (re-deriving thumbnails/dimensions), not counter-incrementing.) Added `test/integration/notification-idempotency.test.ts`, which calls `worker.process(job)` twice with the identical `event_id` and asserts `aggregateCount` stays at `1`. **Not yet run end-to-end** — Docker/testcontainers were unavailable in the environment this was fixed in; `lint` and `typecheck` are clean, but run `npm run test:integration` before sign-off to confirm it passes against real Postgres/Redis. |

> **Do P1–P4, P6, P7, and P8 before writing Stage 2 endpoints.** P5, P7, and P8 are now closed and need no further action beyond running the new integration test once Docker is available. `media-postproc.worker.ts`'s lack of event_id dedupe is a known, separate, lower-severity gap (not tracked as a numbered blocker — media post-processing work is naturally idempotent) worth a follow-up if it ever writes non-idempotent side effects.

---

## 1. Codebase conventions Stage 2 MUST follow

Observed from Stage 0/1 — keep these identical so the module boundary lint and DI wiring stay intact:

- **IDs:** app-generated UUIDv7 via `generateId()` (`src/lib/db/id.helper.ts`). Every `create` passes an explicit `id`. Prisma models declare `id String @id @db.Uuid` (no `@default`).
- **Naming:** camelCase in Prisma models with `@map("snake_case")`; `@@map` table names; native PG enums with `@map`.
- **Validation:** one Zod schema per request/response in `schemas/*.schema.ts`; `createZodDto` for DTOs; global `ZodValidationPipe`. Query params need explicit `.default()`/coercion (see `notification.schema.ts`).
- **Auth:** every controller method gets the principal via `@CurrentUser() user: Principal` (`{ userId, clerkUserId, email, accountStatus, sessionId }`). `userId` is the internal UUID — use it for all FKs.
- **Guards:** `ClerkAuthGuard` + `OnboardingGuard` are global. Onboarding-step endpoints and `/auth/me`-style routes must carry `@SkipOnboardingCheck()` (a `pending_onboarding` user must be allowed to hit them). **Do not** mark them `@Public()` — they still need the authenticated principal.
- **Events:** build with `createDomainEvent(type, entityType, entityId, actorId, payload)`; emit via `EventDispatcher.emit()`. Add every new type to the `DomainEventType` union in `event-envelope.ts`.
- **Async side-effects:** never write a notification or activity-log row inside the request transaction. Emit an event; a registered worker consumes it (idempotent on `event_id` via `IdempotentEventHandler`).
- **Module barrels:** cross-module access only through `index.ts`. Stage 2 introduces `onboarding`, `profile`, `connections`, and `communities` (core only) modules under `src/modules/`.
- **Raw SQL:** use `rawQuery`/`rawExecute` helpers only where Prisma can't express it (the connection normalized-pair unique index and bidirectional lookup).

---

## 2. Schema additions (one migration: `stage2_social_graph`)

All additive. Author as a single Prisma migration; the normalized-pair unique index on connections is **raw SQL appended to the migration** (Prisma can't express a functional unique index).

> **Why one migration for four tracks:** Onboarding, Profile, Connections, and Communities-core all read/write disjoint tables, but they share `users` (via new profile columns) and all depend on the event bus being fixed (§0). Splitting the schema across four migrations would force an artificial ordering between tracks that don't actually depend on each other; one migration lets 2.1–2.3 be built in parallel (§10).
>
> **Formatting note:** the Prisma blocks below are written in the same multi-line enum/model style already used in `prisma/schema.prisma` (see `NotificationCategory`, `User`, etc.) — condensed one-line enum declarations are avoided here even though they're visually shorter, so this section can be copy-pasted directly into the schema file without reformatting.

### 2.1 Profile fields on `users` (expand `users`)
Add nullable columns (expand/contract-safe): `headline VARCHAR(100)`, `pronouns`, `location`, `about_me VARCHAR(1500)`, `cover_image_url`, `is_hatch_pro BOOLEAN DEFAULT false`, `is_campus_rep BOOLEAN DEFAULT false`, `is_verified BOOLEAN DEFAULT false`, `show_online_status BOOLEAN DEFAULT true`, `username CITEXT UNIQUE` (needed for `GET /profiles/:username`), `connection_count INT DEFAULT 0` (denormalized).

> **Username decision:** the profile read surface is keyed by `:username` (arch §8.1). Clerk may supply a username; if absent, generate one at `user.created` (webhook) or at onboarding `profile-base` from name + short suffix. Enforce uniqueness at the DB (`CITEXT UNIQUE`).

### 2.2 New models

```prisma
enum Role {
  student
  founder
  professional
  freelancer

  @@map("role")
}

enum EmploymentType {
  full_time
  part_time
  contract
  internship
  freelance

  @@map("employment_type")
}

enum WorkMode {
  onsite
  hybrid
  remote

  @@map("work_mode")
}

enum ConnectionState {
  pending
  accepted
  blocked

  @@map("connection_state")
}

model RoleProfile {
  id        String  @id @db.Uuid
  userId    String  @map("user_id") @db.Uuid
  role      Role
  data      Json    @db.JsonB           // full role-specific payload
  // promoted queryable columns (nullable):
  industry        String?
  stage           String?
  experienceLevel String? @map("experience_level")
  primarySkill    String? @map("primary_skill")
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz()
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([userId, role])              // one row per role; V1 UI enforces one role total
  @@map("role_profiles")
}

model UserTopic {
  userId    String @map("user_id") @db.Uuid
  topicName String @map("topic_name")
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([userId, topicName])
  @@map("user_topics")
}

model UserExperience {
  id        String  @id @db.Uuid
  userId    String  @map("user_id") @db.Uuid
  jobTitle  String  @map("job_title")            // required
  company   String?
  employmentType EmploymentType? @map("employment_type")
  startDate DateTime? @map("start_date") @db.Date
  endDate   DateTime? @map("end_date") @db.Date
  isCurrent Boolean  @default(false) @map("is_current")
  location  String?
  workMode  WorkMode? @map("work_mode")
  description String? @db.VarChar(1000)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId])
  @@map("user_experiences")
}

model UserEducation {
  id String @id @db.Uuid
  userId String @map("user_id") @db.Uuid
  institution String
  degree String?
  course String?
  startDate DateTime? @map("start_date") @db.Date
  endDate DateTime? @map("end_date") @db.Date
  isCurrent Boolean @default(false) @map("is_current")
  description String? @db.VarChar(1000)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId])
  @@map("user_educations")
}

model UserSkill {
  userId String @map("user_id") @db.Uuid
  skill  String
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([userId, skill])                 // dedupes; cap ≤50 enforced in service
  @@map("user_skills")
}

model UserSocialLink {
  userId   String @map("user_id") @db.Uuid
  platform String                       // free-text, NOT an enum — see deviation note below
  url      String
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([userId, platform])              // platform unique per user
  @@unique([platform, url])             // a social identity can't link to two users (arch §8.2)
  @@map("user_social_links")
}
```

> **Deviation from arch §8.2:** the architecture doc's data-model sketch shows `platform enum` for `user_social_links`. This plan uses a plain `String` instead, matching how every other "open option list" in this codebase (e.g. `industry`, `stage` on `RoleProfile`) is modeled as a promoted string column rather than a DB enum — new platforms (a new social network) don't need a migration this way. If product wants a hard-capped platform list (LinkedIn/GitHub/Twitter/Website/...), enforce it in the Zod schema instead of the DB; that gets you the same validation without a migration every time a platform is added or renamed.

```prisma

model UserConnection {
  id           String          @id @db.Uuid
  userId       String          @map("user_id") @db.Uuid
  connectionId String          @map("connection_id") @db.Uuid
  state        ConnectionState
  requestedBy  String          @map("requested_by") @db.Uuid
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt    DateTime @updatedAt @map("updated_at") @db.Timestamptz()
  @@index([userId, state])
  @@index([connectionId, state])
  @@map("user_connections")
  // CHECK + normalized-pair UNIQUE added via raw SQL below
}

model ActivityLog {
  id            String   @id @db.Uuid
  userId        String   @map("user_id") @db.Uuid
  activityType  String   @map("activity_type")
  entityType    String   @map("entity_type")
  entityId      String   @map("entity_id")
  displayString String   @map("display_string")
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz()
  @@index([userId, createdAt(sort: Desc)])
  @@map("activity_log")
}

// Communities-core ONLY (full module is Stage 5)
enum CommunityMemberRole {
  member
  admin
  moderator
  analyst

  @@map("community_member_role")
}

enum CommunityMemberStatus {
  active
  banned

  @@map("community_member_status")
}

model Community {
  id            String  @id @db.Uuid
  name          String  @db.VarChar(120)
  description   String? @db.VarChar(1500)
  profileMediaId String? @map("profile_media_id") @db.Uuid
  visibility    String  @default("public")          // public|private (enum arrives Stage 5)
  memberCount   Int     @default(0) @map("member_count")
  isRecommended Boolean @default(false) @map("is_recommended")  // seed flag for onboarding
  createdBy     String? @map("created_by") @db.Uuid
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz()
  deletedAt     DateTime? @map("deleted_at") @db.Timestamptz()
  members CommunityMember[]
  @@map("communities")
}

model CommunityMember {
  communityId String @map("community_id") @db.Uuid
  userId      String @map("user_id") @db.Uuid
  role        CommunityMemberRole   @default(member)
  status      CommunityMemberStatus @default(active)
  joinedAt    DateTime @default(now()) @map("joined_at") @db.Timestamptz()
  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)
  @@id([communityId, userId])
  @@map("community_members")
}
```

Add the reverse relations to `User` (`roleProfiles`, `topics`, `experiences`, `educations`, `skills`, `socialLinks`, `communityMemberships`).

### 2.3 Raw SQL appended to the migration
```sql
-- No self-connection
ALTER TABLE "user_connections" ADD CONSTRAINT chk_no_self_connect CHECK ("user_id" <> "connection_id");
-- Exactly one row per unordered pair (blocks duplicate requests in either direction)
CREATE UNIQUE INDEX uq_connection_pair ON "user_connections"
  (LEAST("user_id","connection_id"), GREATEST("user_id","connection_id"));
```

### 2.4 Seed (`prisma/seed.ts`)
Add: the **topic catalog** (interest options), the **avatar catalog** (fixed CDN URLs for the picker), and **~8–12 recommended communities** (`isRecommended = true`, topic/role-tagged). Idempotent upserts.

---

## 3. Track 2.1 — Onboarding module (`src/modules/onboarding/`)

**What this is for:** every user currently lands in `pending_onboarding` the instant the Clerk `user.created` webhook fires (Stage 1) — they have a `clerkId` and nothing else. `OnboardingGuard` (global, Stage 0) already blocks them from every other route until `isOnboardingComplete=true`. This track is the *only* way out of that gate: a five-step wizard that fills in enough of the `users` row (and its satellite tables) that the rest of the product has something to show. The resumability requirement isn't cosmetic — because the guard hard-blocks on every request, a user who can't resume mid-wizard is a user who is permanently locked out after a crash or a dropped connection.

**Files:** `onboarding.module.ts`, `onboarding.controller.ts`, `onboarding.service.ts`, `schemas/onboarding.schema.ts`, `index.ts`.

### Endpoints (all `@SkipOnboardingCheck()`, principal required)
Each step commits its data **and** advances `users.onboardingStep` in the **same Prisma transaction** (`withTransaction`), making the wizard resume-safe.

| Endpoint | Body (Zod) | Effect | Step |
|---|---|---|---|
| `PUT /onboarding/profile-base` | `firstName` (letters-only ≤50, req), `lastName` (letters-only ≤50), `avatarMediaId?` \| `avatarUrl?` | Update `users` names + `avatarUrl` (resolve `avatarMediaId`→cdnUrl via Media module barrel, or accept a catalog URL) | → 1 |
| `POST /onboarding/role` | discriminated union on `role` + role payload | Upsert `role_profiles` (unique `userId,role`); populate promoted columns | → 2 |
| `POST /onboarding/interests` | `topics: string[]` (≥3 unless `skipped:true`) | Bulk `createMany({ skipDuplicates: true })` into `user_topics`; emit `user.topics_set` | → 3 |
| `POST /onboarding/communities` | `communityIds: string[]` | `createMany` into `community_members` (`skipDuplicates`); `member_count` increment via event; emit `community.joined` per join | → 4 |
| `POST /onboarding/complete` | — | Set `isOnboardingComplete=true`, `accountStatus='active'`, final step; emit `onboarding.completed` | done |

### State-machine branch (arch §7.1)
Server returns a `nextStep` in each response. **Student** path: interests → `complete` (Home). **Founder/Professional/Freelancer**: interests → communities → `complete`. Encode as a function of `role`, not a hard-coded linear order. The client reads `nextStep`; the server also enforces it (a student calling `/communities` is a no-op-accept, other roles calling `/complete` before joining ≥0 communities is allowed since Join is "no skip" but has no minimum count).

### Role payload validation (Zod discriminated union)
Mirror arch §7.3 option lists exactly:
- **student:** `eduLevel` ∈ {Graduate, Undergraduate, High School}; college variant requires field/year/degree when college present; optional `collegeEmail`.
- **founder:** `startupName` (req), industry (9), stage (8), teamSize (4), fundingStage (10), optional `website` (url).
- **professional:** `jobTitle` (req), industry, experienceLevel (6), employmentType (4), careerGoals (multi, 5).
- **freelancer:** `primarySkill` (req), category (10), freelanceType (5), `minRate`/`maxRate` (min≤max, ≥0), optional `portfolioUrl`.

Promote `industry`/`stage`/`experienceLevel`/`primarySkill` into the typed columns for later feed/jobs filtering; keep the full object in `data` JSONB.

### Edge cases (arch §7.5) — all covered by Zod + constraints
First-name regex/length; avatar cap (delegate to Media); no-role block; min-field-missing block-but-skip; student finish-year>start-year; founder URL; freelancer min>max/negative; interests<3 gate; duplicate community join idempotent; crash → resume from `onboardingStep`.

**Events wired:** `user.topics_set`, `community.joined`, `onboarding.completed` → activity-log + (community.joined) notification/feed personalization.

---

## 4. Track 2.2 — Profile module (`src/modules/profile/`)

**What this is for:** onboarding *writes* a minimal profile (name, avatar, role, interests); this track is what makes that data visible and lets users flesh it out further (experience, education, skills, socials — the arch doc's "About" tab, none of which onboarding collects). It also owns the read path other modules will link to — anywhere Stage 3+ needs "show this user" (a post author, a comment author, a search result), it resolves through `GET /profiles/:username`. The **Activities** tab is the one genuinely new piece of infrastructure this track introduces: a dedicated event-sourced projection table, because querying "everything this user has done" live across posts/events/communities/connections on every profile view would be a slow fan-in query across modules that don't otherwise know about each other.

**Files:** `profile.module.ts`, `profile.controller.ts`, `profile.service.ts`, `schemas/profile.schema.ts`, `activity-log.worker.ts`, `index.ts`.

### Read surface
- `GET /profiles/:username` — assemble header (avatar/cover/headline/location/`connectionCount`/badges) + **About tab** (about_me, experiences, educations, skills, socials). Resolve `:username`→user; 404 if missing/soft-deleted. Include the viewer's connection-state to this profile (drives the "+"/pending/connected UI) via the bidirectional lookup (§5).
- `GET /profiles/:username/timeline-activities` — cursor-paginated `activity_log` read (`{ activities_log: [...] }` shape from arch §8.1), newest first, `(userId, createdAt DESC)` index.
- `PATCH /profiles/me` — edit header fields (headline ≤100, about ≤1500, pronouns, location, cover). Emit `profile.updated`.

### Sub-resource CRUD (all owner-scoped via `user.userId`)
`POST/PATCH/DELETE /profiles/me/experiences[/:id]` (cap ≤50; date end>start, no future start, desc ≤1000; emit `experience.added`), `.../educations` (cap ≤20; end>start; desc ≤1000), `.../skills` (cap ≤50; dedupe via PK), `.../social-links` (cap ≤10; unique platform per user; `@@unique(platform,url)` → "already linked" is a constraint rejection surfaced as 409). Field caps enforced in the service with the spec's exact messages; soft/hard delete per row is a hard delete (these are user-owned lists, not content).

### Activity-log projection worker (register in `ProfileModule`)
`ActivityLogWorker extends IdempotentEventHandler` (consumerName `'activity-log'`), on the `ACTIVITY_LOG` queue. Consumes the events the dispatcher now routes (P1): `connection.requested/accepted`, `community.joined`, `onboarding.completed`, `experience.added`, `profile.updated`. Maps each to an `activity_log` row with a rendered `displayString` + `entityType/entityId`. Idempotent on `event_id` (the base class handles the dedupe key). This is the pattern later stages extend (each new producer adds a case).

---

## 5. Track 2.3 — Connections module (`src/modules/connections/`)

**What this is for:** this is the actual "network" in "professional network" — a single `user_connections` table encodes the entire relationship graph (pending/accepted/blocked) between every pair of users, and every other feature that says "connections-only" (feed visibility in Stage 3, messaging permissions in Stage 4) reads through it. The design choice worth calling out: request/accept/block/self-connect rules are pushed into **database constraints** (a `CHECK` and a normalized-pair `UNIQUE` index, §2.3) rather than re-implemented as application-level guards in every service that touches the table — so "can't connect to yourself" and "can't send a duplicate request" are true by construction, not by convention.

**Files:** `connections.module.ts`, `connections.controller.ts`, `connections.service.ts`, `schemas/connection.schema.ts`, `index.ts`.

### Bidirectional lookup helper (raw SQL, `rawQuery`)
```sql
SELECT * FROM user_connections
WHERE (user_id = $1 AND connection_id = $2) OR (user_id = $2 AND connection_id = $1)
LIMIT 1;
```
Every action reads current pair-state through this before mutating.

### Endpoints
| Endpoint | Effect |
|---|---|
| `POST /connections` `{ targetUserId }` | Insert `state='pending', requestedBy=me`. Duplicate/self are **constraint rejections** (uq pair + chk_no_self) → 409. Emit `connection.requested` (→ notify target). Idempotency-Key honored. |
| `PATCH /connections/:id` `{ action: accept\|decline\|withdraw }` | Accept (target only): `state='accepted'`; increment both `connection_count` via event/worker; emit `connection.accepted` (→ notify requester). Decline/withdraw: delete row. |
| `DELETE /connections/:id` | Remove an accepted connection; decrement both counts. Emit `connection.removed`. |
| `POST /users/:id/block` | Upsert pair to `state='blocked'`, `requestedBy=me`; deletes any pending/accepted first (single txn). Emit `user.blocked`. |
| `DELETE /users/:id/block` | Unblock → delete row (back to Not Connected). |
| `GET /connections?state=&cursor=` | List my connections/pending, cursor-paginated. |

**Authorization nuance:** only the *recipient* of a pending request may accept; only the *requester* may withdraw; either party may remove an accepted connection. Enforce by comparing `user.userId` to `requestedBy`/the pair members — a 403 otherwise.

**Denormalized `connection_count`:** updated by a small worker consuming `connection.accepted`/`connection.removed` (keeps the write path fast; reconciliation job is Stage 9). Alternatively increment in the same txn for MVP simplicity — pick the txn approach for correctness now, note the event approach for scale.

**Blocking semantics for Stage 4:** blocking is only *recorded* here; message-send enforcement lands in Stage 4 (per the plan). Feed visibility already excludes non-connections for `connections`-scoped posts in Stage 3.

---

## 6. Track 2.4 — Settings core

**What this is for:** most of Settings is boring CRUD on purpose — that's a feature, not a gap. The three items below are the ones that actually reach into infrastructure Stage 0 already built (account lifecycle, delayed jobs, the notification-settings table Stage 1's worker already reads) rather than just writing a column; those are the ones worth designing carefully now so a later stage doesn't have to retrofit them.

Thin CRUD; three items touch cross-cutting systems.

- **Notification settings:** `GET/PUT /settings/notifications` over `user_notification_settings` (create-on-first-read default row). This is the table the fixed `NotificationFanOutWorker` (P4) reads — keep the column↔category mapping in one shared constant used by both.
- **Security (delegated to Clerk):** reuse the existing `GET /auth/sessions` + `DELETE /auth/sessions/:id` (Clerk-backed, confirmed live in `identity.controller.ts`). No new tables. Linked-account list = Clerk's external accounts (surface read-only).
- **Communities & feed personalization (arch §8.4 row, easy to miss):** the architecture doc lists a Settings row for editing interest/journey tags and feed toggles, backed by `user_topics` + `user_notification_settings`. Stage 2 doesn't need a separate endpoint for this — `POST /onboarding/interests` already upserts `user_topics` and is safe to call again post-onboarding (it's `createMany({ skipDuplicates: true })`, not a destructive replace). Either reuse that endpoint from the Settings screen, or add a thin `PUT /settings/interests` alias that calls the same service method — do **not** build a second interests-writing code path. Note the onboarding endpoint is additive-only (`skipDuplicates`); Settings needs a way to *remove* a topic too, so add `DELETE /settings/interests/:topicName` (simple delete on the `(userId, topicName)` composite key) rather than making the PUT do a destructive full-replace.
- **Data & Legal:**
  - `POST /settings/account/export` — enqueue an export job (BullMQ, `SCHEDULER` or a dedicated `exports` queue); worker assembles the user's rows into a JSON/zip artifact in S3, returns a signed URL via notification. MVP: enqueue + produce artifact; delivery can be a notification row.
  - `POST /settings/account/delete` — set `accountStatus='pending_deletion'`, `deletedAt=now()`, and schedule a **30-day purge** via `DelayedJobHelper.scheduleAt(..., +30d, jobId='purge:'+userId)`. Subsequent logins are already blocked by `ClerkAuthGuard` (`pending_deletion` → 401). A `cancel` route removes the delayed job and restores `active`.
- **Billing:** display-only stub (V2), per arch §8.4.

---

## 7. Events — additions to the bus

Add to `DomainEventType` (`event-envelope.ts`): `user.topics_set`, `community.joined`, `onboarding.completed`, `connection.requested`, `connection.accepted`, `connection.removed`, `user.blocked`, `profile.updated`, `experience.added`.

Dispatcher registry (P1) routes:
```
connection.requested  → [NOTIFICATIONS, ACTIVITY_LOG]
connection.accepted   → [NOTIFICATIONS, ACTIVITY_LOG]
connection.removed    → [ACTIVITY_LOG]
user.blocked          → [ACTIVITY_LOG]
community.joined      → [ACTIVITY_LOG]           (feed-personalization consumer arrives Stage 3)
onboarding.completed  → [ACTIVITY_LOG]
profile.updated       → [ACTIVITY_LOG]
experience.added      → [ACTIVITY_LOG]
user.topics_set       → [ACTIVITY_LOG]
```

> **Dropped the `SEARCH_INDEXER` leg from `profile.updated`.** `QUEUES.SEARCH_INDEXER` exists as a string constant in `queues.ts` but is **not** passed to `BullModule.registerQueue(...)` and has no injected `Queue` handle in `DispatcherWorker` — routing to it today would throw at runtime (`getQueue()` falls through to `undefined` and logs a warning, so it fails safe rather than crashing, but the event is silently dropped either way). Search indexing isn't a Stage 2 deliverable, so don't wire a route to a queue nothing consumes; add the leg (and the registration + injected queue) whenever a search module actually exists to consume it.

`NotificationFanOutWorker` must learn the Stage 2 recipient rules: `connection.requested` → notify `payload.targetUserId` (category `connections`); `connection.accepted` → notify the original requester. Extend `mapCategory` + add a recipient resolver keyed on event type (replace the "notify the actor themselves" Stage 1 stub). **Do this only after P7 is closed** — until `SampleWorker` stops sharing the `NOTIFICATIONS` queue, any new recipient-resolution logic added to `NotificationFanOutWorker` will inherit the same "job might get swallowed by the other consumer" risk.

---

## 8. Tests (Definition of Done)

**Unit:** onboarding role-payload validators (each role's min field + numeric/date rules); connection authorization rules; field-cap validators; category↔settings mapping.

**Integration (testcontainers PG + Redis):**
- Onboarding resumes from each step with data preserved; `onboardingStep` advances transactionally; ≥3-interest gate; idempotent community join; `complete` flips `isOnboardingComplete` + `active`; student vs non-student branch.
- Profile CRUD caps + date validation; social-link `(platform,url)` uniqueness → 409; `timeline-activities` returns projected rows after a `connection.accepted` event flows end-to-end (proves the dispatcher routes it, the activity-log worker consumes it, and — since this hits the shared `NOTIFICATIONS` queue too — proves P7 is actually closed, not just deployed).
- Connections: self-connect blocked (chk), duplicate request in either direction blocked (uq pair), accept/withdraw/remove authorization (403 for wrong actor), block→unblock, bidirectional lookup, `connection_count` correctness.
- Delete-account sets `pending_deletion` and a subsequent authenticated request is 401; purge job is scheduled with the deterministic jobId; cancel removes it.
- Notification aggregation no longer crashes (P3) and is delivered to onboarded users (P4).

**Event tests:** redelivery of `connection.accepted` produces exactly one notification + one activity row (idempotent on `event_id`).

---

## 9. Exit gate (Stage 2)

A user onboards fully (name → role → ≥3 interests → [role-branch] join a seeded community → complete), builds and edits a complete profile (About/experience/education/skills/socials), connects with / blocks other users, receives notifications for connection events, and sees the **Activities** tab populate from the projection. `typecheck`, unit, integration, and event tests are green; the dispatcher routes all Stage 2 events; `/ready` reports DB + cache Redis healthy (current implementation — it does not check the queue Redis; see P5 note in §0 if that gap needs closing before sign-off); connection-notification delivery is deterministic (P7 closed, not just P1–P4/P6).

---

## 10. Sequencing within Stage 2

```
Task 0  Close P7 (SampleWorker/NotificationFanOutWorker queue collision)  ← do first, blocks everything below
   │     (P1–P4, P6 are already fixed as of this review; P5 is fixed and non-blocking)
   │
   ├── Migration: stage2_social_graph + seed
   │
   ├─ 2.1 Onboarding ─┐
   ├─ 2.2 Profile ────┼─ (share the migration; parallel after it lands)
   ├─ 2.3 Connections ┘
   │        └─ Activity-log worker consumes 2.1/2.3 events
   └─ 2.4 Settings (needs notif-settings + delayed-job helper from Stage 0)
```

Onboarding, Profile, and Connections can be built in parallel once the migration lands and P7 is closed, because they interact only through the event bus (activity-log, notifications), not through direct calls. Unlike the original version of this plan, P1–P4 and P6 are no longer gating — they were fixed and re-verified live in the codebase (§0). P7 is the one remaining item that must land before any Stage 2 endpoint that emits a notification-bound event is considered done, since it's currently impossible to write a non-flaky test asserting "a connection request produces a notification."
