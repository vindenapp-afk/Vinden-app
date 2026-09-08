# Hatch — Stage 5: Communities (full module) — Implementation Plan

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§12 Communities, §4.3 Notifications, §4.5 Search, §4.6 Feed, §4.7 rate-limit/idempotency/reports, §16 API catalog, §17 event catalog), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 5), and the prior plans [implementation_plan.md](./implementation_plan.md), [Hatch_Stage2_Implementation_Plan.md](./Hatch_Stage2_Implementation_Plan.md), [implementation_plan_stage3.md](./implementation_plan_stage3.md), [implementation_plan_stage4.md](./implementation_plan_stage4.md).
>
> **Prerequisite:** Stages 0–4 are implemented and verified: foundation spine, Clerk identity, media pipeline, notification fan-out + WS badge push, onboarding, profile + activity log, connections incl. blocking, Communities-**core** (`communities` + `community_members` tables, seeded recommended communities, onboarding join), content/feed/search (posts carry `community_id`; `pg_trgm` community search; shared `reports` table), and messaging (community chats derive access from `community_members` at check time via `lib/community/membership.ts`; DM send path exported through the messaging barrel).
>
> **Goal of Stage 5:** the full Communities module on top of Communities-core — creation (creator → admin, optional role assignment + invites at creation), public/private membership flows (instant join vs request → approval), **invites sent via Hatch messaging**, the **Admin / Moderator / Analyst panel trio** with DB-enforced role caps (≤5 / ≤15 / ≤25, ≥1 admin always), posting-access + visibility enforcement on community posts, moderation over the shared `reports` table, and the **daily analytics rollup** (`community_analytics_daily`) read by the analyst panel. Completes architecture **Phase 2**.
>
> **Explicitly OUT of Stage 5 scope** (later stages, seams only): community **events** (Stage 6 — `events_enabled`/`event_access` columns land now, the Events module consumes them later; the community Events tab returns an empty stub), company-associated communities (Stage 8), counter-drift jobs beyond the member-count arm added here (Stage 9), OpenSearch (V2), Hatch-Pro gating (V2). The "most active day / peak hours" formula ships as hour-bucketed counts **pending product sign-off** (dev-plan D3 #3).

---

## 0. Resolved decisions (Stage 5)

| Decision                            | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Rationale                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where the module lives**          | New `src/modules/communities/` (the directory already exists, empty). Onboarding keeps its `POST /onboarding/communities` step endpoint but delegates the actual join to the new `CommunitiesService` (barrel import).                                                                                                                                                                                                                                                                                                                                                                         | One owner for `communities*` tables (module-ownership rule §1 of the dev plan). Onboarding currently duplicates join logic — with a live drift bug (WS0.1).                                                                                                                                                                     |
| **Role-cap enforcement**            | Guarded transaction: `pg_advisory_xact_lock(hashtextextended('community-roles:'                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |                                                                                                                                                                                                                                                                                                                                 | communityId, 0))` → read role counts → apply → re-assert caps (≤5 admin / ≤15 moderator / ≤25 analyst) + **≥1 admin**. All role/ban/remove/leave mutations for a community serialize on this lock. | Cross-row invariants can't be expressed as constraints; the advisory-lock convention was reserved for exactly this (dev plan §2.1.3, arch §12.1). First use in the codebase — helper goes in `lib/db`. |
| **Panel authorization**             | Role hierarchy rank `member=0 < analyst=1 < moderator=2 < admin=3`; a service-level `assertCommunityRole(communityId, userId, minRole)` (active membership + rank ≥ min). No custom guard/decorator — checks are contextual per arch §15.2's "never the global role" rule.                                                                                                                                                                                                                                                                                                                     | Admin ⊃ Moderator ⊃ Analyst is a linear order; a rank compare is the whole matrix. Service-level (not guard) because the communityId comes from the route param and needs a DB read anyway.                                                                                                                                     |
| **Private-community join**          | New `community_join_requests` table (pending/approved/declined) + partial unique index on pending. Public = instant member; private = request row + admins notified; approve creates the member row (emits `community.joined`); decline notifies. Rejoin: public instant, private needs a fresh request. Banned users are rejected from both paths.                                                                                                                                                                                                                                            | Arch §12.4 specifies request→approval but its data model omits a table for it; `community_members.status` (active/banned) can't represent "requested". Documented as a schema **extension**, not a deviation.                                                                                                                   |
| **Invites**                         | `community_invites` rows (arch table) + partial-unique pending pair. Invite delivery = **notification row + a DM via Hatch messaging** (`MessagingService.startDirect` → `MessageFlowService.sendMessage`, plain-text with the invite deep link) — both barrel imports. Blocked pairs / unmessageable invitees: the invite row + notification still land, the DM is skipped (per-invitee partial-success result, mirrors the Stage-4 forward contract). Accepting an invite joins directly (even private — the invite **is** the approval).                                                    | Dev-plan Stage 5: "invites are sent via Hatch messaging" is the hard Stage-4 dependency. Making the DM best-effort keeps blocking semantics intact without letting a block veto the invite itself.                                                                                                                              |
| **Who may invite**                  | Public communities: any active member. Private communities: moderator+. Invitee must not be a member, banned, or already-pending.                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Matches "invite from recent interactions" (member-driven growth) while keeping private membership admin-controlled. Flagged for product confirm (Appendix C).                                                                                                                                                                   |
| **`posting_access` semantics**      | `everyone` = any active member; `admins` = admin role only; `approved` = admins/moderators **plus members explicitly flagged** via a new `community_members.is_approved_poster` boolean (toggled from the admin members list). Non-members can never post regardless of setting (Stage-3 rule stands).                                                                                                                                                                                                                                                                                         | The spec names three options but never defines "approved members". A per-member flag is the smallest honest implementation; the alternative (per-post approval queues) is a much bigger feature. Flagged for product sign-off (Appendix C).                                                                                     |
| **Visibility semantics**            | `public`: discoverable, feed/members readable by anyone, instant join. `private`: **discoverable** (search/recommended show name/description/member-count only — arch: visibility "gates discovery **and join flow**", read as gating content), but feed, member list, guidelines detail, and chat require active membership; join = request→approval.                                                                                                                                                                                                                                         | Keeps private communities joinable (they must be findable to request). Content privacy is the enforced boundary.                                                                                                                                                                                                                |
| **Home-feed / search privacy**      | Extend the shared `postVisibilityPredicate` (`lib/content/visibility.ts`) with a community clause: a post with `community_id` is visible only if the community is not deleted AND (public OR viewer is an active member). Applies automatically to home feed, single-post read, and content search (all three already call the predicate).                                                                                                                                                                                                                                                     | Without this, Stage 5's first private community leaks its posts into every feed — the Stage-3 predicate predates private communities. One shared predicate, three surfaces fixed.                                                                                                                                               |
| **Community feed read**             | `communityFeed()` added to `FeedService` (keyset raw SQL, same shape as `home()`, filtered `p.community_id = :id`), exported through the feed barrel; the route `GET /communities/:id/feed` lives in the communities controller and does the private-membership gate before delegating.                                                                                                                                                                                                                                                                                                        | Feed module already owns the posts read model + card hydration; duplicating it in communities would fork the DTO. Controller-in-owner-module mirrors Stage 4's `GET /communities/:id/conversation` precedent.                                                                                                                   |
| **Moderation scope**                | Add nullable `reports.community_id`, stamped at filing time (post → its `community_id`; comment → parent post's; member report → the community route param). Moderator panel reads `WHERE community_id = :id`. Report **filing + status transitions** move into a shared `src/lib/reports/` helper used by content (existing post report) and communities (new comment/member reports + panel actions).                                                                                                                                                                                        | Arch §4.7 designates `reports` as a shared cross-cutting table; a lib helper is the established pattern for shared tables (`lib/content/visibility.ts`, `lib/community/membership.ts`). A moderator must never see reports outside their community — the column makes that a WHERE clause, not a join walk.                     |
| **Moderator actions**               | `remove` = soft-delete the reported post/comment (re-using content soft-delete semantics, emits `post.deleted`/`comment.deleted` so counters/search/feed stay correct) or **ban the member** for user reports; report → `actioned`. `dismiss` → `dismissed`. Reports whose entity is already deleted are auto-resolved (`dismissed`) at read time and hidden ("reported entity already removed → hide").                                                                                                                                                                                       | Arch §12.3 moderator panel row. Reusing the Stage-3 delete path keeps every downstream projection (counters, search, feed) consistent for free.                                                                                                                                                                                 |
| **Analytics architecture**          | **Incremental event-driven rollup**: `AnalyticsRollupWorker` on the (already-declared, never-registered) `ANALYTICS` queue, extending `IdempotentEventHandler`; each event upserts `community_analytics_daily` for `(community_id, event-date)` via raw `INSERT … ON CONFLICT DO UPDATE SET col = col + 1` and bumps an `hourly_activity` JSONB bucket (keys `"0"`–`"23"`). Analyst reads are pre-aggregated rows only; **top posts / top contributors** are live bounded queries (indexed by `community_id`). Nightly `counter.reconcile` job extended with a `communities.member_count` arm. | Arch §12.3: "analyst metrics are **not** computed live off transactional tables … projected from the event stream". Incremental (vs nightly batch) reuses the existing dispatcher + idempotent-handler machinery and makes the panel near-real-time; the required "rollup matches raw-event aggregation" test pins correctness. |
| **Community search**                | **No FTS projection.** Stage 3 already queries `communities` directly with `pg_trgm` (`search.service.ts::searchCommunities`) — description/member-count edits are instantly searchable with zero indexer work. The search-indexer worker gets **no** community arm; deleted communities are already excluded (`deleted_at IS NULL`).                                                                                                                                                                                                                                                          | The arch's "search indexer consumes community events" assumed a projection; Stage 3 chose direct-table trgm for people/communities and it's strictly simpler. Documented deviation; the OpenSearch swap (V2) revisits it.                                                                                                       |
| **Onboarding recommended-list gap** | `GET /communities/recommended` ships in this module with `@SkipOnboarding()` — the onboarding "Join Communities" step runs pre-completion, so the route must bypass the gate.                                                                                                                                                                                                                                                                                                                                                                                                                  | Stage-2 Track 2.1 specced "list-recommended + join endpoints" but only join was built (grep-verified: no communities controller exists). Closing it here is a Stage-2 debt item, and the exit gate ("onboarding Join step now backed by the full module") requires it.                                                          |
| **Discussions toggle → chat**       | `discussions_enabled=false` ⇒ `resolveCommunityConversation` 403s (community chat unreachable); `discussion_access='admins'` ⇒ only moderator+ may **send** (open/read stays member-wide). Both checks live in `lib/community/membership.ts` extensions so messaging keeps its boundary (no import of the communities module).                                                                                                                                                                                                                                                                 | Stage 4 deliberately derived community-chat access at check time so Stage 5 toggles/bans would work "with zero messaging-side work" — these two predicates are that payoff.                                                                                                                                                     |
| **Media kinds**                     | Add `community_icon` + `community_cover` to `MediaKind` (+ `MEDIA_CAPS` entries, image-only, 5 MB / 10 MB). Icon/cover set by `mediaId` with the standard caller-owned + `ready` + kind check.                                                                                                                                                                                                                                                                                                                                                                                                 | Existing kinds are all owner-scoped to other surfaces; reusing `avatar`/`cover_image` would corrupt the kind-based cap/validation semantics from Stage 1.                                                                                                                                                                       |
| **Deleting a community**            | Admin-only soft delete (`deleted_at`). Members/posts rows remain; visibility predicate + membership checks treat a deleted community as gone (feed hidden, chat unreachable via the existing `deletedAt: null` check in messaging, search excluded). No hard cascade.                                                                                                                                                                                                                                                                                                                          | Soft-delete is the platform convention; every read path already filters on it or gains the filter via the shared predicate.                                                                                                                                                                                                     |
| **Duplicate names**                 | Allowed (no unique constraint — the seed already relies on this). Create/update responses include `warning: 'A community with this name already exists'` when a live name collision exists.                                                                                                                                                                                                                                                                                                                                                                                                    | Arch §12.5: "duplicate community name allowed (warn)". Mirrors the Stage-3 report-own-post warning pattern.                                                                                                                                                                                                                     |

---

## 1. Where this plugs into the existing codebase

Stage 5 follows the established module conventions. It must **touch these existing files** (all confirmed present, with the noted as-built gaps):

| Existing file                                                          | Change required                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                 | Extend `Community` (full fields) + `CommunityMember` (`is_approved_poster`); new models `CommunityTag`, `CommunityGuideline`, `CommunityInvite`, `CommunityJoinRequest`, `CommunityAnalyticsDaily`; `visibility` String→enum; `reports.community_id`; new `MediaKind` values (WS1). |
| `src/modules/onboarding/onboarding.service.ts`                         | **WS0.1 bug fix** (member-count drift + events emitted inside the tx), then WS4.6: delegate the join to `CommunitiesService.join()` via the communities barrel.                                                                                                                     |
| `src/lib/domain/events/event-envelope.ts`                              | Extend `DomainEventType` with the Stage-5 community/report events + payload conventions (WS2.1).                                                                                                                                                                                    |
| `src/lib/queue/queue.module.ts`                                        | **Register the `ANALYTICS` queue** (declared in `queues.ts` since Stage 0 but never in `BullModule.registerQueue`) + provide `AnalyticsRollupWorker` (WS2.2).                                                                                                                       |
| `src/workers/dispatcher.worker.ts`                                     | Inject the `ANALYTICS` queue; add routes for all `community.*` events; append `QUEUES.ANALYTICS` to `post.published` / `post.liked` / `comment.added` (worker no-ops for non-community posts) (WS2.2).                                                                              |
| `src/workers/notification-fan-out.worker.ts`                           | Arms + display text for invite / join-request / approval / role-change events, incl. a multi-recipient arm for `community.join_requested` (admins), mirroring the Stage-4 `handleGroupInvite` pattern (WS2.3).                                                                      |
| `src/modules/profile/activity-log.worker.ts`                           | Arm for `community.created` → "Created a community" (`community.joined` arm already exists) (WS2.3).                                                                                                                                                                                |
| `src/lib/community/membership.ts`                                      | Extend with `assertCanPostInCommunity`, `communityDiscussionOpenAllowed`, `communityDiscussionSendAllowed` (WS6.1, WS6.4).                                                                                                                                                          |
| `src/lib/content/visibility.ts`                                        | Add the community-privacy clause to `postVisibilityPredicate` (WS6.2) — feed/search/single-post pick it up automatically.                                                                                                                                                           |
| `src/modules/content/content.service.ts`                               | Replace the inline `validateCommunityMembership` with the lib predicate incl. `posting_access` (WS6.1).                                                                                                                                                                             |
| `src/modules/content/engagement.service.ts` + `schemas/post.schema.ts` | Stamp `reports.community_id` on post report; add `POST /comments/:id/report`; move filing onto `lib/reports` (WS7.1–7.2).                                                                                                                                                           |
| `src/modules/feed/feed.service.ts` + `index.ts`                        | Add `communityFeed()` (keyset, `community_id` filtered); export `FeedService` through the barrel (WS6.3).                                                                                                                                                                           |
| `src/modules/messaging/messaging.service.ts`                           | `resolveCommunityConversation` honors `discussions_enabled`; `resolveSendContext` (community branch) honors `discussion_access` — both via the lib predicates (WS6.4).                                                                                                              |
| `src/workers/scheduler.worker.ts`                                      | Extend `reconcileCounters()` with a `communities.member_count` recompute arm (WS8.3).                                                                                                                                                                                               |
| `src/modules/media/…` (`MEDIA_CAPS`)                                   | Caps + allow-lists for `community_icon` / `community_cover` (WS1.4).                                                                                                                                                                                                                |
| `src/app.module.ts`                                                    | Import `CommunitiesModule`.                                                                                                                                                                                                                                                         |
| `prisma/seed.ts`                                                       | Full demo communities (public + private) with roles/guidelines/tags/invites/reports; keep the 10 recommended seeds (WS9.1).                                                                                                                                                         |
| `package.json`                                                         | **No new dependencies.**                                                                                                                                                                                                                                                            |

**Confirmed already in place (no work needed, listed to prevent re-building):** `communities`/`community_members` tables with the role/status enums; `member_count` denorm; `reports` table + `ReportEntityType` already containing `community` and `profile`; `pg_trgm` community search; posts carry `community_id` with an index; community chat get-or-create + membership-derived access (Stage 4); `IdempotentEventHandler` base; `withTransaction`/`rawQuery` helpers; `DelayedJobHelper` + repeatable-job precedent (`counter.reconcile`); notification aggregation + WS badge push; `QUEUES.ANALYTICS` constant.

> **Boundary rules (ESLint-enforced):**
>
> - `CommunitiesModule` owns all `communities*` tables. Content/feed/messaging/search read community state **only** through `lib/community/membership.ts` predicates (SQL-level shared-lib exception, per the Stage-4 note) — never by importing communities services.
> - `CommunitiesModule` imports **barrels only**: `@modules/messaging` (`MessagingService`, `MessageFlowService` — invites), `@modules/feed` (`FeedService` — community feed), media validation per the established helper pattern.
> - The shared `reports` table moves behind `src/lib/reports/` (arch §4.7 cross-cutting) — content and communities both consume the helper; neither reaches into the other's services for report work.
> - Onboarding imports `CommunitiesService` via the communities barrel (one-directional; communities never imports onboarding).

---

## 2. Workstream dependency graph

```
WS0: Pre-flight fixes (onboarding member-count drift, in-tx event emits)
        │
        ▼
WS1: Schema & migrations ──► WS2: Events, queues & worker arms
                                      │
                    ┌─────────────────┼──────────────────────┐
                    ▼                 ▼                      ▼
        WS3: Communities core   WS4: Membership & roles   (WS2 arms testable
        (create, read, edit,    (join/leave, private       with synthetic
         guidelines, tags,       approval, ban, role        events immediately)
         recommended list)       caps, atomic role-set)
                    └────────────┬────┘
                                 ▼
                    WS5: Invites via messaging + notifications
                                 │
                                 ▼
                    WS6: Access-control integration (posting access,
                         feed privacy, community feed, discussions toggle)
                                 │
                                 ▼
                    WS7: Moderation (reports lib, new report endpoints,
                         moderator panel)
                                 │
                                 ▼
                    WS8: Analytics (rollup worker, analyst reads,
                         member-count reconciliation)
                                 │
                                 ▼
                    WS9: Seed + tests + verification + exit gate
```

WS0→WS2 are sequential and block everything. WS3 and WS4 parallelize (same module, different services). WS5 needs WS4 (membership) + the Stage-4 messaging barrel. WS6 needs WS3/WS4 state to enforce. WS7 needs WS4 (moderator role) and touches content. WS8 needs WS2 (queue) + producers from WS3–WS7. WS9 last.

---

## WS0 — Pre-flight: close the Communities-core gaps in shipped code

Bugs/debt in shipped code that Stage 5 lands on top of. Do them first, as their own commits.

### WS0.1 — `OnboardingService.setCommunities` member-count drift

`onboarding.service.ts:143-178` bulk-inserts memberships with `skipDuplicates: true` but then **unconditionally** increments `communities.member_count` for every requested id — and onboarding steps are resume-safe by design, so a user re-submitting the step (or a payload with duplicate ids) inflates counts today. It also calls `dispatcher.emit` **inside** the transaction, so `community.joined` events escape a rollback and duplicate on retries.

Fix (minimal, ahead of the WS4.6 delegation):

1. Insert per community with `tx.communityMember.create` in a `try/catch` on `P2002`; increment `member_count` **only** when the insert actually happened.
2. Collect newly-joined ids and emit `community.joined` **after** the transaction commits.
3. Extend `onboarding.service.spec.ts`: re-running `setCommunities` with the same ids leaves `member_count` unchanged and emits no second event.

### WS0.2 — Note-only checks (no code)

- `src/modules/communities/` exists and is empty — WS3 populates it (no scaffolding conflicts).
- Stage-4 migration lesson: when `prisma migrate dev` generates the WS1 migration, **diff-check it for auto-generated `DROP`s of raw-SQL objects** (the Stage-4 migration silently dropped the Stage-3 FTS column/indexes; `migration.test.ts` now guards this — keep it green).

**Done when:** the drift spec passes; re-running the onboarding communities step is observably idempotent (integration `onboarding.test.ts` extended with a double-submit).

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

**Depends on:** WS0.

### WS1.1 — Enums

```prisma
enum CommunityVisibility {
  public
  private
  @@map("community_visibility")
}

enum CommunityPostingAccess {
  everyone
  approved
  admins
  @@map("community_posting_access")
}

// Shared by event_access / discussion_access feature toggles
enum CommunityFeatureAccess {
  everyone
  admins
  @@map("community_feature_access")
}

enum CommunityInviteStatus {
  pending
  accepted
  declined
  @@map("community_invite_status")
}

enum CommunityJoinRequestStatus {
  pending
  approved
  declined
  @@map("community_join_request_status")
}
```

`CommunityMemberRole` / `CommunityMemberStatus` already exist (Stage 2).

### WS1.2 — Extend `Community` + `CommunityMember`

```prisma
model Community {
  id                 String                 @id @db.Uuid
  name               String                 @db.VarChar(120)
  description        String?                @db.VarChar(1500)
  category           String?                @db.VarChar(60)   // admin-panel field; option list TBD (Appendix C)
  profileMediaId     String?                @map("profile_media_id") @db.Uuid
  coverMediaId       String?                @map("cover_media_id") @db.Uuid
  visibility         CommunityVisibility    @default(public)
  postingAccess      CommunityPostingAccess @default(everyone) @map("posting_access")
  eventsEnabled      Boolean                @default(true) @map("events_enabled")
  eventAccess        CommunityFeatureAccess @default(everyone) @map("event_access")
  discussionsEnabled Boolean                @default(true) @map("discussions_enabled")
  discussionAccess   CommunityFeatureAccess @default(everyone) @map("discussion_access")
  memberCount        Int                    @default(0) @map("member_count")
  isRecommended      Boolean                @default(false) @map("is_recommended")
  createdBy          String?                @map("created_by") @db.Uuid
  createdAt          DateTime               @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt          DateTime               @updatedAt @map("updated_at") @db.Timestamptz()
  deletedAt          DateTime?              @map("deleted_at") @db.Timestamptz()

  members      CommunityMember[]
  tags         CommunityTag[]
  guidelines   CommunityGuideline[]
  invites      CommunityInvite[]
  joinRequests CommunityJoinRequest[]

  @@index([isRecommended])
  @@map("communities")
}
```

On `CommunityMember`, add `isApprovedPoster Boolean @default(false) @map("is_approved_poster")` (the `posting_access='approved'` flag, §0) and `@@index([userId])` (the "my communities" read — currently only the composite PK exists, which doesn't serve `WHERE user_id =`).

> `visibility` changes from `String @default("public")` to the enum — Prisma can't express `USING`, so the generated migration must be **hand-edited** to:
> `CREATE TYPE community_visibility AS ENUM ('public','private');` then `ALTER TABLE communities ALTER COLUMN visibility DROP DEFAULT, ALTER COLUMN visibility TYPE community_visibility USING visibility::community_visibility, ALTER COLUMN visibility SET DEFAULT 'public';` (seed data only contains `'public'`, so the cast is safe).

### WS1.3 — New tables

```prisma
model CommunityTag {
  communityId String @map("community_id") @db.Uuid
  tag         String @db.VarChar(40)

  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)

  @@id([communityId, tag])   // ≤10 tags per community (app-enforced, mirrors post_tags)
  @@map("community_tags")
}

model CommunityGuideline {
  communityId String @map("community_id") @db.Uuid
  ordinal     Int
  text        String @db.VarChar(300)

  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)

  @@id([communityId, ordinal])   // atomic clear + batch-insert-by-ordinal rewrite (portfolio-blocks pattern)
  @@map("community_guidelines")
}

model CommunityInvite {
  id          String                @id @db.Uuid
  communityId String                @map("community_id") @db.Uuid
  inviterId   String                @map("inviter_id") @db.Uuid
  inviteeId   String                @map("invitee_id") @db.Uuid
  status      CommunityInviteStatus @default(pending)
  createdAt   DateTime              @default(now()) @map("created_at") @db.Timestamptz()
  respondedAt DateTime?             @map("responded_at") @db.Timestamptz()

  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)

  @@index([inviteeId, status])   // "my pending invites"
  @@index([communityId, status]) // admin invites list
  @@map("community_invites")
}

model CommunityJoinRequest {
  id          String                     @id @db.Uuid
  communityId String                     @map("community_id") @db.Uuid
  userId      String                     @map("user_id") @db.Uuid
  status      CommunityJoinRequestStatus @default(pending)
  decidedBy   String?                    @map("decided_by") @db.Uuid
  createdAt   DateTime                   @default(now()) @map("created_at") @db.Timestamptz()
  decidedAt   DateTime?                  @map("decided_at") @db.Timestamptz()

  community Community @relation(fields: [communityId], references: [id], onDelete: Cascade)

  @@index([communityId, status]) // admin approval queue
  @@index([userId, status])
  @@map("community_join_requests")
}

// Pre-aggregated analyst rows — the panel NEVER reads transactional tables (arch §12.3).
// Raw ids, no relations (projection-table convention: activity_log, search_documents).
model CommunityAnalyticsDaily {
  communityId         String   @map("community_id") @db.Uuid
  date                DateTime @db.Date
  membersJoined       Int      @default(0) @map("members_joined")
  membersLeft         Int      @default(0) @map("members_left")
  postsCreated        Int      @default(0) @map("posts_created")
  reactions           Int      @default(0)
  comments            Int      @default(0)
  eventsCreated       Int      @default(0) @map("events_created")   // Stage-6 producers; reserved
  rsvps               Int      @default(0)                          // Stage-6 producers; reserved
  memberCountSnapshot Int      @default(0) @map("member_count_snapshot") // last-write ≈ EOD member count
  hourlyActivity      Json     @default("{}") @map("hourly_activity") @db.JsonB // {"0":n,…,"23":n} across all activity

  @@id([communityId, date])
  @@map("community_analytics_daily")
}
```

On `Report`, add `communityId String? @map("community_id") @db.Uuid` + `@@index([communityId, status, createdAt])` (the moderator-panel read).

New `MediaKind` values: `community_icon`, `community_cover`.

### WS1.4 — Migration + appended raw SQL

1. `npx prisma migrate dev --name stage5_communities_full` — then **hand-review** per WS0.2 (no drops of `search_documents.tsv` / trgm indexes; hand-edit the visibility enum `USING` cast per WS1.2).
2. Append raw SQL:

```sql
-- One live invite / join-request per (community, user); history rows keep their status
CREATE UNIQUE INDEX uq_community_invites_pending
  ON "community_invites" ("community_id", "invitee_id") WHERE "status" = 'pending';
CREATE UNIQUE INDEX uq_community_join_requests_pending
  ON "community_join_requests" ("community_id", "user_id") WHERE "status" = 'pending';

-- A user never invites themself
ALTER TABLE "community_invites" ADD CONSTRAINT chk_no_self_invite
  CHECK ("inviter_id" <> "invitee_id");
```

3. `MEDIA_CAPS`: `community_icon` (image types, ≤5 MB), `community_cover` (image types, ≤10 MB).

**Done when:** `npx prisma migrate deploy` applies on a fresh testcontainers Postgres; `migration.test.ts` extended to assert the two partial unique indexes + the CHECK + the enum-typed `visibility` column exist, and re-assert the Stage-3 FTS guard.

---

## WS2 — Domain events, queues & worker arms

**Depends on:** WS1.

### WS2.1 — Extend `DomainEventType` (`src/lib/domain/events/event-envelope.ts`)

```ts
  // Stage 5: Communities (full module)
  // `community.joined` (Stage 2) stays the canonical member-join event — every
  //   join path (onboarding, self-join, invite-accept, request-approve) emits it.
  // Single-recipient notification events carry payload.targetUserId (worker convention);
  //   `community.join_requested` carries payload.adminIds: string[] (multi-recipient arm).
  // All community.* events carry payload.communityId + payload.communityName so
  //   workers never re-query for display text.
  | 'community.created'
  | 'community.updated'
  | 'community.deleted'
  | 'community.left'                 // payload: { communityId, reason? }
  | 'community.member_removed'       // admin removed a member; payload.targetUserId
  | 'community.member_banned'        // payload.targetUserId
  | 'community.member_unbanned'
  | 'community.role_changed'         // payload: { targetUserId, role }
  | 'community.invite_sent'          // payload: { targetUserId (invitee), inviteId }
  | 'community.invite_accepted'      // payload: { targetUserId (inviter), inviteId }
  | 'community.invite_declined'
  | 'community.join_requested'       // payload: { adminIds: string[], requestId }
  | 'community.join_approved'        // payload: { targetUserId (requester) }
  | 'community.join_declined'
  // Stage 5: moderation (post.reported exists since Stage 3)
  | 'comment.reported'
  | 'user.reported'
```

### WS2.2 — Queues + dispatcher routes

1. `queue.module.ts`: add `{ name: QUEUES.ANALYTICS }` to `BullModule.registerQueue` (the constant exists; the registration never happened) and provide `AnalyticsRollupWorker` (WS8.1).
2. `dispatcher.worker.ts`: inject the `ANALYTICS` queue; extend the registry:

```ts
// Stage 5: Communities
['community.created',         [QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]],
['community.updated',         []],
['community.deleted',         []],
['community.joined',          [QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]],   // was ACTIVITY_LOG only
['community.left',            [QUEUES.ANALYTICS]],
['community.member_removed',  [QUEUES.ANALYTICS]],
['community.member_banned',   [QUEUES.ANALYTICS]],
['community.member_unbanned', []],
['community.role_changed',    [QUEUES.NOTIFICATIONS]],
['community.invite_sent',     [QUEUES.NOTIFICATIONS]],
['community.invite_accepted', [QUEUES.NOTIFICATIONS]],
['community.invite_declined', []],
['community.join_requested',  [QUEUES.NOTIFICATIONS]],
['community.join_approved',   [QUEUES.NOTIFICATIONS]],
['community.join_declined',   [QUEUES.NOTIFICATIONS]],
['comment.reported',          []],   // moderation reads the reports table; no async consumer (MVP)
['user.reported',             []],
```

3. Append `QUEUES.ANALYTICS` to the existing `post.published`, `post.liked`, `comment.added` routes — the rollup worker looks up the post's `community_id` and **no-ops for non-community posts** (keeps producer payloads unchanged).

### WS2.3 — Notification & activity arms

`notification-fan-out.worker.ts`:

- Extend the `payload.targetUserId` switch-case with: `community.invite_sent`, `community.invite_accepted`, `community.join_approved`, `community.join_declined`, `community.role_changed`.
- New multi-recipient arm (mirrors `handleGroupInvite`): `community.join_requested` → one notification per `payload.adminIds` entry (settings-filtered, counters + badge per recipient).
- `displayTextFor` additions (name interpolation client-side from `payload.communityName` carried on the notification `entityId → community`): `invite_sent` → "invited you to join a community"; `invite_accepted` → "accepted your community invitation"; `join_requested` → "requested to join your community"; `join_approved` → "approved your request to join"; `join_declined` → "declined your request to join"; `role_changed` → "changed your community role".
- `mapCategory`: `community.*` → `activities` (the README's notification tabs have no community bucket).

`activity-log.worker.ts`: arm for `community.created` → "Created a community". (`community.joined` → "Joined a community" already exists.)

**Done when:** `event-bus.test.ts` extended — `community.joined` fans out to ACTIVITY_LOG + ANALYTICS; `community.join_requested` produces one notification row per admin; redelivery of the same `event_id` is idempotent (existing base-class guarantee re-asserted for one new arm).

---

## WS3 — Communities core (`src/modules/communities/`)

**Depends on:** WS1, WS2. Parallel with WS4.

### WS3.1 — Module skeleton

```
src/modules/communities/
  communities.module.ts
  communities.controller.ts      // public surface: create/read/join/leave/invites-inbox
  admin.controller.ts            // panel trio: admin + moderator + analyst routes
  communities.service.ts         // CRUD, guidelines/tags, recommended, detail assembly
  membership.service.ts          // join/leave/ban/remove/roles — owns the advisory lock (WS4)
  invites.service.ts             // invites + join requests (WS4/WS5)
  moderation.service.ts          // reports panel (WS7)
  community-analytics.service.ts // analyst reads (WS8)
  schemas/community.schema.ts
  schemas/membership.schema.ts
  schemas/moderation.schema.ts
  index.ts                       // barrel: CommunitiesModule + CommunitiesService (onboarding delegation)
```

All routes behind the global guards (auth + onboarding), **except** `GET /communities/recommended` (`@SkipOnboarding()` — consumed by the onboarding step, §0). Imports: `@modules/messaging` (WS5), `@modules/feed` (WS6.3), media validation helper.

### WS3.2 — Create (`POST /api/v1/communities`)

Zod: `name` 1–120 (trimmed, non-empty — "empty required fields blocked"), `description?` ≤1500, `category?`, `visibility`, `postingAccess`, `profileMediaId?`/`coverMediaId?` (caller-owned + `ready` + matching kind), `tags?` ≤10 (deduped), `guidelines?` ≤10 × ≤300 chars, feature toggles, `roleAssignments? [{userId, role}]` (must satisfy caps, targets must exist), `inviteeIds? ≤20`.

One transaction: community row (creator → `admin` member, `member_count` = 1 + role-assignees) + tags + guidelines by ordinal + role-assignee member rows (role-capped — reuse the WS4.2 cap validation; the "save-roles / discard-changes" UX is client-side, this endpoint **is** the atomic save). Post-commit: emit `community.created`, then run WS5 invite flow for `inviteeIds`. Response carries the duplicate-name `warning` when applicable (§0).

### WS3.3 — Read surface

- `GET /communities/recommended` — `isRecommended`, not deleted, + `isMember` flag for the caller. `@SkipOnboarding()`. **Closes the Stage-2 gap.**
- `GET /communities/mine` — active memberships (uses the new `@@index([userId])`), with role + unread-ish ordering by recency of membership.
- `GET /communities/:id` — detail/About assembly: core fields, tags, guidelines, member count, feature toggles, creator, my membership state (`role`, `status`, `isApprovedPoster`), my pending invite/join-request state, admins list (for the About header). **Private + non-member** ⇒ the limited discovery card only (name, description, member count, visibility, `joinRequestPending` flag) — no guidelines/tags/admins.
- `GET /communities/:id/members?role=&cursor=&limit=` — member+ only for private; cursor-keyset on `(joined_at, user_id)` ("large member list lazy-loaded"); hydrates user summaries batch-wise; `role` filter for the admin roles screen.

### WS3.4 — Admin edit surface (admin only via `assertCommunityRole(…, 'admin')`)

- `PATCH /communities/:id` — name/category/description/icon/cover/visibility/postingAccess/toggles (`events_enabled`, `event_access`, `discussions_enabled`, `discussion_access`). Emits `community.updated`. Duplicate-name warning as in create. Visibility public→private is allowed and takes effect at read time everywhere (predicates re-check per request).
- `PUT /communities/:id/guidelines` — atomic clear + batch-insert-by-ordinal (portfolio-blocks rewrite pattern; deterministic under races).
- `PUT /communities/:id/tags` — same rewrite pattern, ≤10.
- `DELETE /communities/:id` — soft delete + `community.deleted`. (Also the escape hatch for "leave as only admin → transfer or delete".)

**Done when:** create→detail round-trips every field; non-admin `PATCH` → 403; private detail hides content from non-members; recommended list reachable by a `pending_onboarding` user; guidelines rewrite is atomic under two concurrent PUTs (last-writer-wins, no interleaved ordinals).

---

## WS4 — Membership & roles

**Depends on:** WS1, WS2. Parallel with WS3. The invariant-heavy heart of the stage.

### WS4.1 — The role-cap guarded transaction (`membership.service.ts`)

Every mutation that changes the **role composition** of a community (role set/change, ban/remove/leave of privileged members, creation role-assignment) runs inside:

```ts
await withTransaction(this.prisma, async (tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'community-roles:' + communityId}, 0))`;
  // 1. read current active-member role counts
  // 2. apply the mutation(s)
  // 3. re-assert: admins ≤5 AND ≥1, moderators ≤15, analysts ≤25  → throw 422 on violation
});
```

`ROLE_CAPS = { admin: 5, moderator: 15, analyst: 25 }` as a module constant. The xact-scoped lock releases on commit/rollback automatically; concurrent assignments for the same community serialize, different communities don't contend. (First advisory-lock use in the codebase — add a `withCommunityRolesLock(tx, communityId)` helper next to `withTransaction` in `lib/db` for Stage 6's RSVP path to mirror.)

### WS4.2 — Role management (admin only)

- `PUT /communities/:id/roles { assignments: [{userId, role}] }` — the **atomic role-set save** behind the panel's save/discard UX: computes the diff vs current, applies inside one WS4.1 transaction, re-asserts caps + ≥1 admin. All-or-nothing: any violation rolls the whole set back (422 with the offending cap named).
- `PATCH /communities/:id/members/:userId/role { role }` — single change, same guard. Demoting the **last admin** blocked (409). Targets must be active members.
- Emits `community.role_changed` per changed user (→ notification).
- Approved-poster flag: `PATCH /communities/:id/members/:userId { isApprovedPoster }` (admin; no lock needed — not a role-cap row).

### WS4.3 — Join / leave

- `POST /communities/:id/join`:
  - Banned membership row ⇒ 403 ("banned-user join blocked"), both paths.
  - Already active ⇒ idempotent 200 ("already-member state").
  - **Public** ⇒ create member row + `member_count` increment (single tx) → emit `community.joined`.
  - **Private** ⇒ upsert pending `community_join_requests` row (partial unique makes retries idempotent) → emit `community.join_requested` with `adminIds` (admins of the community, queried once) → 202 `{ status: 'requested' }`.
- `GET /communities/:id/join-requests?cursor=` (moderator+) · `POST /communities/:id/join-requests/:requestId/approve|decline` (moderator+): approve = mark `approved` + create member row + count increment in one tx → emit `community.joined` **and** `community.join_approved`; decline = mark + `community.join_declined`. Request rows are decided at most once (status guard, 409 on re-decide).
- `POST /communities/:id/leave { reason? }`:
  - Caller is the **only admin and other members remain** ⇒ 409 `must_transfer_admin` (spec: "admin must transfer/demote before leaving" — no Stage-4-style auto-promote here; the panel exists in this stage, so the transfer UX is real). If the caller is the **sole member**, leaving is ⇒ 409 `must_delete_community` — they must `DELETE` it instead. _(Revised 2026-07-20: the original spec allowed this, but it stranded the community with zero members and no admin — unadministrable, and still listed in Discover if public, since `join()` only ever grants `member` and nothing consults `created_by`.)_
  - Otherwise: delete member row + decrement count (WS4.1 lock when the leaver holds a privileged role) → emit `community.left { reason }` (reason is a client-supplied dropdown string; stored only on the event/analytics, not a column).
  - Rejoin rules fall out of WS4.3 join (public instant; private new request).

### WS4.4 — Ban / unban / remove (moderator+ for ban of plain members; admin for privileged targets)

- `POST /communities/:id/members/:userId/ban` — set `status='banned'` (row kept — blocks rejoin), decrement `member_count`, WS4.1 lock when the target is privileged (a banned admin must not strand the ≥1-admin invariant — banning the last admin is blocked 409). Emits `community.member_banned`. Ban revokes chat access instantly (Stage-4 derive-at-check-time) and posting (WS6.1).
- `POST /communities/:id/members/:userId/unban` (admin) — back to `active`? **No** — unban **deletes the banned row** (user may rejoin via the normal flow; private still needs approval). Emits `community.member_unbanned`.
- `DELETE /communities/:id/members/:userId` (admin) — remove without ban (row deleted, count decremented, may rejoin). Last-admin guard as above. Emits `community.member_removed`.
- Rank rules: moderators can ban/remove plain members only; admins can act on anyone but the last admin. Self-targets rejected (use leave).

### WS4.5 — `assertCommunityRole` helper

`membership.service.ts` exposes `assertCommunityRole(communityId, userId, minRole)` (rank compare per §0; requires `status='active'`; loads once per request). The panel controllers call it first; "role changed mid-session → refresh state" resolves to this per-request check — no session caching of community roles anywhere.

### WS4.6 — Onboarding delegation

`OnboardingService.setCommunities` drops its inline insert loop (post-WS0.1) and calls `CommunitiesService.join(userId, communityId)` per id (barrel import; join is idempotent per WS4.3). Onboarding still owns the step advance in its own transaction. Seeded recommended communities are all public, so onboarding joins stay instant.

**Done when:** the race test passes — N concurrent `PATCH role=admin` against a community with 4 admins ends with exactly 5 admins and (N−1) 422s; last-admin demote/leave/ban all 409; banned user's join → 403, chat resolve → 403, post create → 403; private join → request → approve → member (and decline → still not a member); double-approve → 409.

---

## WS5 — Invites via messaging

**Depends on:** WS4 + the Stage-4 messaging barrel.

### WS5.1 — Send (`POST /communities/:id/invites { inviteeIds: string[] (≤20) }`)

Caller: active member (public) / moderator+ (private) (§0). Per invitee, in order:

1. Skip with a per-invitee result code when: self, not messageable (deleted/suspended/pending), already an active member, banned from the community, or already-pending (partial unique catches the race — treat `P2002` as `already_invited`).
2. Create the `community_invites` row (UUIDv7).
3. Emit `community.invite_sent` (→ notification row for the invitee, entity = invite).
4. **DM via Hatch messaging (best-effort):** `MessagingService.startDirect(inviter, invitee)` → `MessageFlowService.sendMessage(inviter, conversationId, { contentType:'text', contentBody: 'Join me in "{communityName}" on Hatch — hatch://communities/{communityId}?invite={inviteId}', clientGeneratedNonce: 'cinvite:' + inviteId })`. Blocked pair / DM failure ⇒ record `dmDelivered: false` for that invitee and continue — the invite + notification stand (§0). The deterministic nonce makes an interceptor-level retry of the whole endpoint unable to double-send the DM.

Response: `{ results: [{ userId, status: invited|already_member|already_invited|banned|not_messageable, dmDelivered }] }` — the "confirm Send invitations" UX confirms against this. Rate-limit: the endpoint rides the `default` class; the DM sends ride messaging's own `messaging` limiter inherently.

### WS5.2 — Respond

- `GET /communities/invites` — my pending invites (community card + inviter summary).
- `POST /communities/invites/:inviteId/accept` — invitee only; single tx: invite → `accepted` (+`respondedAt`), member row created (invite **is** the approval, even for private — §0), count increment. Emits `community.joined` + `community.invite_accepted` (→ inviter notified). Race with a ban/membership in the meantime: banned ⇒ 403 and the invite flips to `declined`; already-member ⇒ idempotent accept.
- `POST /communities/invites/:inviteId/decline` — invitee only; mark + emit `community.invite_declined` (no notification, per route table).
- `GET /communities/:id/invites` (moderator+) + `DELETE /communities/:id/invites/:inviteId` (revoke a pending invite, moderator+).

**Done when:** invite → invitee sees a notification **and** a DM lands in the existing DM thread (integration-asserted via the messaging tables); invite to a user who blocked the inviter still creates the invite/notification with `dmDelivered:false`; accept joins a **private** community without a join request; duplicate concurrent invites collapse to one pending row; endpoint retry doesn't duplicate the DM (nonce).

---

## WS6 — Access-control integration (content, feed, search, messaging)

**Depends on:** WS3/WS4 state.

### WS6.1 — Posting access (`lib/community/membership.ts` + `content.service.ts`)

New lib predicate (same file as `isActiveCommunityMember` — messaging/content stay boundary-clean):

```ts
assertCanPostInCommunity(prisma, communityId, userId): Promise<void>
// 404 community missing/deleted → NotFound
// 403 no active membership (banned included)
// then by posting_access:
//   everyone → ok
//   admins   → role === 'admin' else 403
//   approved → role ∈ {admin, moderator} OR is_approved_poster else 403
```

`ContentService.createPost` swaps its inline `validateCommunityMembership` for this (behavior superset; the old membership check is case `everyone`). The edit path re-checks only when `communityId` would change (it can't — posts don't move communities; no change needed, note in code).

### WS6.2 — Home-feed / search / single-post privacy (`lib/content/visibility.ts`)

`postVisibilityPredicate` gains a third identifier param `communityCol` and appends:

```sql
AND (p.community_id IS NULL OR EXISTS (
  SELECT 1 FROM communities c
  WHERE c.id = ${communityCol} AND c.deleted_at IS NULL
    AND (c.visibility = 'public' OR EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = c.id AND cm.user_id = ${viewerId}::uuid AND cm.status = 'active'))
))
```

All three call sites (feed `home()`, content single-post read, search content bucket) pass `Prisma.raw('p.community_id')` (or the projection's mirror — search joins back to `posts` for the community id, matching how it already joins for author state). Effect: private-community and deleted-community posts vanish from home feed, search, and direct reads for non-members — including **retroactively** when an admin flips public→private.

### WS6.3 — Community feed (`GET /communities/:id/feed?cursor=&limit=`)

- Route in `communities.controller.ts`: private ⇒ `assertCommunityRole(…, 'member')`-equivalent active-membership gate (public ⇒ open read).
- Delegates to a new `FeedService.communityFeed(viewerId, communityId, query)` — the `home()` raw query with `AND p.community_id = ${communityId}` replacing the affinity signals, same keyset cursor + card DTO, and the **same** visibility predicate (author-level blocks/mutes still apply inside a community). Export `FeedService` through the feed barrel.

### WS6.4 — Discussions toggle → community chat (`messaging.service.ts` + lib)

Two lib predicates: `communityDiscussionOpenAllowed` (community exists, not deleted, `discussions_enabled`) and `communityDiscussionSendAllowed` (open-allowed AND (`discussion_access='everyone'` OR role ∈ {admin, moderator})).

- `resolveCommunityConversation`: after the existing membership check, 403 when `!discussions_enabled` ("feature toggles … discussions + their access").
- `resolveSendContext` (community branch): sends additionally require `communityDiscussionSendAllowed`. Reads/history stay member-wide when discussions are enabled.

No other messaging change — bans/leaves already revoke chat via the Stage-4 derive-at-check-time design.

**Done when:** non-member posting to `posting_access='admins'` community → 403 while an admin posts fine; `approved` mode admits a flagged member and rejects an unflagged one; a private community's post is invisible in home feed/search/direct read to a non-member and visible to a member; flipping public→private hides existing posts from non-members on the next read; community feed pages stably under concurrent inserts; disabling discussions 403s chat open for everyone; `discussion_access='admins'` lets members read but only mods+ send.

---

## WS7 — Moderation (shared reports lib + moderator panel)

**Depends on:** WS4 (roles); touches content.

### WS7.1 — `src/lib/reports/` (shared-table helper, arch §4.7)

```
src/lib/reports/report.helper.ts
  fileReport(prisma, { reporterId, entityType, entityId, reason, detail?, communityId? })
    // one-report-per-user-per-entity idempotency (existing unique), returns { created, warning? }
  resolveReport(tx, reportId, action: 'actioned' | 'dismissed', moderatorId)
```

`EngagementService.report` (post) migrates onto `fileReport`, now stamping `communityId` from the post row. Emitted events unchanged (`post.reported`).

### WS7.2 — New report endpoints (producers for the panel)

- `POST /comments/:id/report { reason, detail? }` (content module, engagement controller) — stamps `communityId` via comment → post; entityType `comment`; emits `comment.reported`.
- `POST /communities/:id/members/:userId/report { reason, detail? }` (communities module) — the "flagged users" producer; reporter must be an active member; target must be a member; entityType `profile`, `communityId` = route param; emits `user.reported`.
- Both idempotent per reporter+entity (existing unique constraint → duplicate = success with `warning`).

### WS7.3 — Moderator panel (moderator+; `moderation.service.ts`)

- `GET /communities/:id/reports?entityType=post|comment|profile&status=pending&cursor=` — `reports WHERE community_id = :id`, newest-first keyset, hydrated with a snapshot of the reported entity (post text / comment text / member summary) + reporter summary. Reports whose entity is already soft-deleted (or member already gone) are flipped to `dismissed` lazily at read time and **excluded** ("reported entity already removed → hide").
- `POST /communities/:id/reports/:reportId/action { action: 'remove' | 'dismiss' }`:
  - Guard: report belongs to this community (404 otherwise) + `status='pending'` (409 re-action).
  - `dismiss` → `resolveReport(…, 'dismissed')`.
  - `remove` → in one tx: `resolveReport(…, 'actioned')` **plus** the enforcement — post ⇒ soft-delete via the content path (emits `post.deleted`, counters/search/feed self-heal); comment ⇒ soft-delete + `comment.deleted`; profile (flagged user) ⇒ **ban the member** (WS4.4 path incl. last-admin guard and count decrement).
  - Analyst (or member) hitting any write here → 403 ("analyst edit attempt → view-only" — analyst rank 1 < moderator rank 2).

**Boundary note:** post/comment soft-delete stays content-owned — `moderation.service.ts` calls a `ContentService.moderatorDeletePost/Comment(entityId)` exposed through the content barrel (skips the author-only check, keeps the cascade + events in one place), rather than writing to `posts` directly.

**Done when:** report a community post → appears in that community's panel only; moderator `remove` soft-deletes the post (gone from community feed + home feed + search projection) and marks the report `actioned`; `dismiss` leaves content up; flagged-user `remove` bans the member (chat + posting revoked); analyst on every panel write → 403; a second action on the same report → 409; a report filed on an already-deleted post never surfaces.

---

## WS8 — Analytics: rollup worker + analyst panel

**Depends on:** WS2 (queue), producers from WS3–WS7.

### WS8.1 — `AnalyticsRollupWorker` (`src/workers/analytics-rollup.worker.ts`, `@Processor(QUEUES.ANALYTICS)`)

Extends `IdempotentEventHandler` (`consumerName: 'analytics-rollup'` — the event_id dedupe makes redelivery safe, which matters doubly for `+= 1` writes). Per event:

1. Resolve `communityId`: from `payload.communityId` for `community.*`; for `post.published`/`post.liked`/`comment.added`, load the post's `community_id` (entity_id → post; `post.liked`/`comment.added` carry `postId` in payload per Stage 3) — **null ⇒ no-op** (non-community content).
2. Map to a column: `community.joined`→`members_joined`, `community.left`/`member_removed`/`member_banned`→`members_left`, `post.published`→`posts_created`, `post.liked`→`reactions`, `comment.added`→`comments`. (`events_created`/`rsvps` arms arrive with Stage 6.)
3. Raw upsert (one statement, race-safe under concurrency — no read-modify-write):

```sql
INSERT INTO community_analytics_daily (community_id, date, <col>, member_count_snapshot, hourly_activity)
VALUES ($cid, $eventDate, 1, $snapshot, jsonb_build_object($hour::text, 1))
ON CONFLICT (community_id, date) DO UPDATE SET
  <col> = community_analytics_daily.<col> + 1,
  member_count_snapshot = EXCLUDED.member_count_snapshot,
  hourly_activity = jsonb_set(
    community_analytics_daily.hourly_activity, ARRAY[$hour::text],
    (COALESCE(community_analytics_daily.hourly_activity->>$hour::text, '0')::int + 1)::text::jsonb);
```

`$eventDate`/`$hour` derive from `occurred_at` (UTC — timezone rendering is a client concern, noted for product with the peak-hours TBD). `$snapshot` = current `communities.member_count` (cheap read; last write ≈ EOD).

### WS8.2 — Analyst reads (`GET /communities/:id/analytics?range=7|30|90|all`, analyst+)

`community-analytics.service.ts`, pre-aggregated rows only + two bounded live queries:

- **Member metrics:** current `member_count`, joined/left totals over the range, growth series (daily `member_count_snapshot`, gap-filled client-side).
- **Engagement:** posts/reactions/comments (+ events/rsvps, zero until Stage 6) totals + daily series.
- **Most-active-day & peak hours:** from the daily rows — day = max total activity; peak hours = top hour buckets summed over the range. Response carries `formula: 'hour_buckets_v0'` so the client can label it (product sign-off pending, Appendix C).
- **Weekly day-wise activity:** range rows grouped by day-of-week (server-computed).
- **Top posts / top contributors:** live queries — top 5 posts by `like_count + comment_count` where `community_id = :id` and published/undeleted; top 5 contributors by post count in range. Bounded by the `communityId` index; explicitly the only non-pre-aggregated reads (documented in code).

`range=all` caps the series at 365 rows (older rows summed into totals).

### WS8.3 — Member-count reconciliation

Extend `SchedulerWorker.reconcileCounters()` (nightly `counter.reconcile`) with: `UPDATE communities c SET member_count = (SELECT count(*) FROM community_members m WHERE m.community_id = c.id AND m.status='active') WHERE …drift…` — the C4 "every denormalized counter has a reconciliation job" rule, now covering the counter this stage mutates from six paths.

**Done when:** the aggregation-equivalence test passes — fire a scripted mix of join/leave/post/like/comment events through the real bus, then assert `community_analytics_daily` totals equal a raw `GROUP BY` over the transactional tables, and redelivering every event changes nothing (idempotency); analyst GET returns the shaped payload; member on analytics → 403 is **not** the case (members are rank 0 — analytics requires rank ≥1) — member → 403, analyst/mod/admin → 200.

---

## WS9 — Seed, tests, verification & exit gate

**Depends on:** all prior.

### WS9.1 — Seed additions (`prisma/seed.ts`)

Idempotent upserts on top of the existing graph: keep the 10 recommended communities; flesh out "Student Founders" as the **full public demo** (Ada admin — already seeded as admin for the Stage-4 chat — plus a moderator, an analyst, ~6 members incl. one banned, tags, 3 guidelines, `posting_access='everyone'`); one **private** community ("YC W26 Batch", `posting_access='approved'`, one pending join request, one pending invite with its DM message row); community posts (so the community feed + analytics + one pending post report have data); a handful of `community_analytics_daily` rows for the analyst panel demo.

### WS9.2 — Unit tests (`*.spec.ts`, colocated)

- `membership.service.spec.ts` — role-cap math (all three caps, exact boundary), last-admin matrix (demote/leave/ban/remove), rank rules (moderator can't ban a moderator), ban-then-join rejection, public/private join branching, idempotent re-join.
- `communities.service.spec.ts` — create validation (empty name, >10 tags, bad media kind), duplicate-name warning, private-detail redaction, guidelines rewrite ordinal integrity.
- `invites.service.spec.ts` — per-invitee result matrix (self/member/banned/pending/unmessageable), blocked-pair ⇒ `dmDelivered:false` while invite persists, accept-into-private, accept-after-ban flips to declined, deterministic DM nonce.
- `moderation.service.spec.ts` — community-scope guard (foreign report 404), remove-vs-dismiss transitions, already-deleted auto-dismiss, analyst write → 403.
- `analytics-rollup.worker.spec.ts` — event→column map, non-community no-op, hour-bucket increment, snapshot write, idempotent redelivery.
- `notification-fan-out.worker.spec.ts` (extend) — new arms incl. the multi-admin `join_requested` fan-out + settings filtering.
- Zod schema specs; `lib/community` predicate specs (posting-access matrix, discussion toggles); `lib/reports` helper spec.
- `onboarding.service.spec.ts` (extend, WS0.1) — double-submit leaves counts/events unchanged.

### WS9.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- `communities.test.ts` — REST lifecycle: create (with roles + guidelines) → detail → PATCH → recommended list (as a pre-onboarding user) → join/leave → member list paging → soft delete hides everything.
- `community-roles.test.ts` — **the concurrency gate:** `Promise.all` of N role-assignments over the cap ⇒ exactly cap winners, losers 422 (real Postgres advisory lock); atomic role-set all-or-nothing; last-admin 409s.
- `community-membership.test.ts` — private join→approve/decline flow end-to-end incl. admin notifications; ban revokes chat (`GET /communities/:id/conversation` → 403) + posting; unban→rejoin.
- `community-invites.test.ts` — invite → notification row + DM message row exist; blocked-pair partial success; accept joins private; pending-dup collapses.
- `community-moderation.test.ts` — report post/comment/member → panel list → remove/dismiss → entity state + report status + downstream (`post.deleted` reached search/feed); analyst 403.
- `community-analytics.test.ts` — the WS8 aggregation-equivalence + redelivery test; analyst read shape; range filters.
- `content.test.ts` (extend) — posting-access matrix over real rows; private-community post invisible in home feed/search to non-member (WS6.2).
- `migration.test.ts` (extend) — WS1 indexes/constraints/enum + FTS regression guard.
- `event-bus.test.ts` (extend) — `community.joined` → ACTIVITY_LOG + ANALYTICS routing.

### WS9.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy          # against testcontainers
docker build -f infra/docker/Dockerfile.api .
```

Manual (via `npm run dev`, two authed sessions):

1. Create a community with tags/guidelines/icon, assign a moderator + analyst at creation → both capped screens render from `GET /communities/:id`.
2. Onboarding a fresh user: the Join-Communities step lists `GET /communities/recommended` and joins via the delegated path (exit-gate line: "the Stage-2 onboarding Join step is now backed by the full module").
3. Private community: user B requests → admin A gets the notification → approve → B is in; B's pre-approval reads showed the redacted card only.
4. Invite user C via the panel → C receives a notification **and** a DM from A containing the deep link → accept → member.
5. Post into the community as each posting-access mode; verify 403s; verify a private community's post never shows in a non-member's home feed or search.
6. Report a post as a member → moderator removes it in the panel → gone from feeds; analyst can see analytics but every panel write 403s.
7. Ban a member → their community chat immediately 403s (Stage-4 payoff); unban → rejoin.
8. Analyst panel shows joined/left/posts/likes series, most-active-day + peak hours over the seeded rows; 7/30/90/All filters.
9. Try to leave as the only admin of a multi-member community → blocked with `must_transfer_admin`; demote another admin in, then leave.
10. `GET /api/docs` lists all new endpoints.

### WS9.5 — Exit gate checklist (dev-plan Stage 5 gate + stage-specific)

- [x] Migration applies clean; partial uniques/CHECK/enum asserted; FTS guard still green. _(`migration.test.ts` Stage-5 case.)_
- [x] Role caps enforced **under concurrent assignment** (advisory-lock race test in CI); ≤5/≤15/≤25 exact. _(`communities.test.ts` concurrency case: 6 parallel admin promotions → exactly 5 admins, 4×200 + 2×422.)_
- [x] Can't remove/demote/ban the last admin; leave-as-only-admin requires handoff (or community delete). _(`communities.test.ts` last-admin + leave cases.)_
- [x] Posting access denies unauthorized post creates for all three modes; banned-user join/post/chat blocked. _(lib predicate `assertCanPostInCommunity`; ban→rejoin 403 + chat 403 in `communities.test.ts`.)_
- [x] Private-community flow: request → approval; declined stays out; rejoin needs a new request; content hidden from non-members across home feed, community feed, search, and single-post reads. _(private request→approve case; shared `postVisibilityPredicate` community clause covers all read surfaces.)_
- [x] Invites ride Hatch messaging (DM + notification) with blocked-pair partial success; accept joins directly. _(`communities.test.ts` invite case: DM conversation created + accept joins private community.)_
- [x] Moderator remove/dismiss over the shared `reports` table, community-scoped; enforcement reuses content soft-delete; analyst is view-only. _(`communities.test.ts` moderation case: report→panel→remove bans member; plain member on panel → 403.)_
- [x] **Analytics rollup** projects the event stream; analyst reads are pre-aggregated; member-count reconciliation armed. _(`communities.test.ts` analytics case + `analytics-rollup.worker.spec.ts`; scheduler `reconcileCounters` communities arm.)_
- [x] Onboarding "Join Communities" step is backed by the full module (recommended list + idempotent join, drift bug fixed). _(delegates to `CommunitiesService.join`; `onboarding.service.spec.ts` idempotency/dedup cases; `GET /communities/recommended` reachable pre-onboarding.)_
- [x] Full CI green: lint (0 errors) → typecheck → unit (320) → integration (70) → migrate deploy → docker build. All Stage 0–4 suites stay green.

---

## WS10 — Verification status (2026-07-09)

**✅ Stage 5 is implemented and verified.** lint clean (0 errors; pre-existing `any` warnings only); `tsc --noEmit` clean; **320 unit** + **70 integration** tests green; `nest build` succeeds; `prisma migrate deploy` applies the Stage-5 migration on fresh testcontainers and the dev DB; `prisma:seed` runs with the new Stage-5 demo data.

**Migration note (same lesson as Stage 4):** `prisma migrate dev` again wanted to auto-`DROP` the Stage-3 FTS objects (`search_documents.tsv`, its GIN index, `post_tags_tag_trgm_idx`) — those drops were removed by hand and the migration was authored via `prisma migrate diff` + three hand-edits (FTS-drop removal, `communities.updated_at` default for existing rows, `visibility` text→enum `USING` cast). `migration.test.ts` guards the FTS objects and asserts the Stage-5 schema. The local dev DB also carried stale state (missing Stage-3 raw objects + a stale Stage-4 checksum from its documented hand-edit); both were repaired non-destructively (re-adding the raw objects + updating the recorded checksum) rather than resetting.

**Not automated (deferred / product-gated, Appendix C):** the "most active day / peak hours" formula ships as `hour_buckets_v0` pending product sign-off; `posting_access='approved'` semantics and the invite-permission policy are flagged for confirmation. Community **events** (`events_enabled`/`event_access` columns + empty tab stub) await the Stage-6 Events module.

## Appendix A — New/changed files at a glance

**New module** — `src/modules/communities/` (controllers: communities/admin; services: communities/membership/invites/moderation/community-analytics; schemas; barrel).

**New worker** — `src/workers/analytics-rollup.worker.ts`.

**New libs** — `src/lib/reports/report.helper.ts`; extensions to `src/lib/community/membership.ts`; role-lock helper in `src/lib/db`.

**Changed** — `prisma/schema.prisma` (+ migration w/ raw SQL + hand-edited enum cast); `src/lib/domain/events/event-envelope.ts`; `src/lib/queue/queue.module.ts`; `src/workers/{dispatcher,notification-fan-out,scheduler}.worker.ts`; `src/modules/profile/activity-log.worker.ts`; `src/lib/content/visibility.ts`; `src/modules/content/{content.service,engagement.service,schemas/post.schema}.ts` (+ barrel export for moderator delete); `src/modules/feed/{feed.service,index}.ts`; `src/modules/messaging/messaging.service.ts`; `src/modules/onboarding/onboarding.service.ts`; media caps; `src/app.module.ts`; `prisma/seed.ts`.

**Dependencies** — none added.

## Appendix B — Edge-case coverage map (arch §12.5 → where handled)

| Edge case                                | Handled in                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| Already-member state                     | WS4.3 idempotent join (200)                                                               |
| Private-join-declined                    | WS4.3 decline path + notification                                                         |
| Post/event without permission blocked    | WS6.1 posting access (events: column seam for Stage 6)                                    |
| Banned-user join/post blocked            | WS4.3 / WS4.4 / WS6.1 (+ chat via Stage-4 derive)                                         |
| Leave-as-only-admin → transfer/delete    | WS4.3 `must_transfer_admin` + WS3.4 delete                                                |
| Role caps                                | WS4.1 advisory-lock guarded transaction                                                   |
| Duplicate community name allowed (warn)  | WS3.2 / WS3.4 warning field                                                               |
| Empty required fields blocked            | WS3.2 Zod (trimmed min-length)                                                            |
| Role changed mid-session → refresh state | WS4.5 per-request `assertCommunityRole`, no caching                                       |
| Large member list lazy-loaded            | WS3.3 keyset cursor                                                                       |
| Analyst edit attempt → view-only         | WS4.5 rank order + WS7.3 write guards                                                     |
| Reported entity already removed → hide   | WS7.3 lazy auto-dismiss at read                                                           |
| Full community block                     | **Ambiguous in source** — read as private-content blocking (WS6.2); flagged in Appendix C |

## Appendix C — Open items flagged for product (do not block build)

1. **"Most active day / peak hours" formula** (dev-plan D3 #3) — ships as UTC hour-bucketed counts tagged `hour_buckets_v0`; needs product sign-off (incl. whether buckets should be timezone-shifted per viewer).
2. **`posting_access='approved'` semantics** — implemented as an admin-managed `is_approved_poster` member flag (§0). Confirm against the intended UX before the admin panel UI freezes.
3. **Who may invite** — members (public) / moderator+ (private) per §0; confirm.
4. **"Full community block" edge case** — the source phrase is ambiguous (block-a-community vs member-cap vs private-content). Implemented as private-content blocking; if a user-level "block this community" mute is intended, it's an additive follow-up (mirrors `post_author_mutes`).
5. **Category option list** for communities (WS1.2 stores free text ≤60) — needs the canonical picker list.
6. **Stage-4 carry-over:** last-admin auto-promote in _group chats_ (messaging WS4.5) was flagged pending this stage's role-transfer UX — communities now require explicit transfer (WS4.3); decide whether group chats should align.

---

_End of Stage 5 implementation plan._
