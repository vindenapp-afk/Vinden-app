# Hatch — Stage 3: Content, Feed & Search — Implementation Plan

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§4.5 Search, §4.6 Feed, §4.7 idempotency, §10 Content & Feed, §16 API catalog, §17 event catalog), [Hatch_Tech_Stack_and_Procurement.md](./Hatch_Tech_Stack_and_Procurement.md), and the Stage 0 plan [implementation_plan.md](./implementation_plan.md).
>
> **Prerequisite:** Stages 0–2 are implemented and verified (foundation spine, identity, media pipeline, notification fan-out, realtime gateway scaffold, onboarding, profile, connections, settings).
>
> **Goal of Stage 3:** Ship the **content graph and the reading experience** — every post type the MVP supports, the reaction/comment/repost/save engine, drafts + scheduling, the personalized home feed, the shared report/mute pipeline, and the unified search subsystem (Postgres FTS + `pg_trgm`). After this stage a user can create, read, react to, and search content; the network becomes _alive_.
>
> **Explicitly OUT of Stage 3 scope** (later stages, seams only): Messaging (Stage 4), Communities feed/panels beyond the existing `communities` stub (Stage 5), Events as a first-class entity (Stage 6 — `event` post_type is reserved in the enum but its body table is not built here), Jobs (Stage 7), Company (Stage 8), OpenSearch swap (V2), `short_video`/`product`/`podcast` post types (V2, UI-hidden), multi-community posting (V2).

---

## 0. Resolved decisions (Stage 3)

| Decision                       | Choice                                                                                                                                                                                                         | Rationale                                                                                                                                                                                                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Post model shape**           | One polymorphic `posts` table (`post_type` discriminator) + type-specific satellite tables (`blogs`, `portfolios`, `post_media`).                                                                              | One feed query, one reaction/comment/repost/visibility system serves every type (arch §10.1).                                                                                                                                                                                  |
| **Blog editor storage**        | Markdown `TEXT` (`blogs.content_md`), **not** block JSON.                                                                                                                                                      | Arch §10.2 is emphatic: article = Markdown string; portfolio = blocks.                                                                                                                                                                                                         |
| **Portfolio editor storage**   | Ordered `portfolio_blocks` rows (`ordinal` + `block_type` + `meta jsonb`); **atomic clear-and-batch-insert** on save.                                                                                          | Deterministic last-write-wins ordering (arch §10.2).                                                                                                                                                                                                                           |
| **Reactions**                  | Single `reactions` row per `(post_id, user_id)` (upsert to change, delete to remove); 6 reaction types.                                                                                                        | `UNIQUE(post_id,user_id)` makes "change/remove" a constraint, not app logic (arch §10.1).                                                                                                                                                                                      |
| **Comment threading**          | `parent_comment_id` self-FK, **max depth 3**, enforced on insert.                                                                                                                                              | Arch §10.1 "max 3 levels deep".                                                                                                                                                                                                                                                |
| **Counters**                   | Denormalized `like_count`/`comment_count`/`repost_count`/`share_count`/`save_count` columns on `posts`, updated **by async workers off the event bus**, never in the request path; nightly reconciliation job. | Arch §4.6, §5 counters convention. Reads never aggregate child tables.                                                                                                                                                                                                         |
| **Feed pagination**            | Cursor pagination (`created_at` + `id` tiebreak), never offset.                                                                                                                                                | Arch §4.6.                                                                                                                                                                                                                                                                     |
| **Feed personalization (MVP)** | Recency + author affinity (connections/follows) + topic match (`user_topics`), simple + explainable.                                                                                                           | Arch §4.6; richer ranking is V2 (seam = the event stream).                                                                                                                                                                                                                     |
| **Search store (MVP)**         | A single unified `search_documents` projection table (`tsvector` + GIN) maintained by a **search-indexer worker**, plus `pg_trgm` for people/username/community prefix matching.                               | Arch §4.5: "modules emit `entity.created/updated/deleted`; an indexer keeps projections current; swapping OpenSearch changes only the indexer." A projection table (not per-table tsvector) keeps global search one query and makes the OpenSearch swap a pure indexer change. |
| **Scheduled posts**            | BullMQ **delayed job** promotes `scheduled → published` at `scheduled_for` (reuse `DelayedJobHelper` on the `SCHEDULER` queue), **not** a polling sweeper.                                                     | Arch §3.1 item 1.                                                                                                                                                                                                                                                              |
| **Mentions**                   | `@username` tokens parsed server-side on post/comment create, resolved to user ids, emit `mention.created` per mention.                                                                                        | Arch §10 events → notifications.                                                                                                                                                                                                                                               |
| **Reports & mute**             | Shared `reports` table (polymorphic `entity_type`/`entity_id`) consumed later by moderation panels; `post_author_mutes` for "mute author".                                                                     | Arch §4.7 shared report pipeline.                                                                                                                                                                                                                                              |
| **Idempotency**                | All content-creating POSTs require `Idempotency-Key` (existing global `IdempotencyInterceptor`).                                                                                                               | Arch §4.7 — prevents duplicate post/comment/apply.                                                                                                                                                                                                                             |
| **Media viewer**               | Pure client feature over `post_media` ordinal ordering — **no backend work** beyond returning ordered media.                                                                                                   | Arch §10.5.                                                                                                                                                                                                                                                                    |

---

## 1. Where this plugs into the existing codebase

Stage 3 follows the established module conventions exactly. Concretely it must **touch these existing files** (all confirmed present):

| Existing file                                | Change required                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prisma/schema.prisma`                       | Add all Stage 3 models + enums (WS1).                                                                                                                                                                                    |
| `src/lib/domain/events/event-envelope.ts`    | Extend `DomainEventType` union with content/search event types (WS2).                                                                                                                                                    |
| `src/workers/dispatcher.worker.ts`           | Add/confirm registry routes + inject the `SEARCH_INDEXER` queue (WS2). The registry already references `post.updated`/`post.deleted`/`comment.created`/`mention.created` as strings — these become typed + produced now. |
| `src/lib/queue/queues.ts`                    | `SEARCH_INDEXER` already defined — no change, but confirm.                                                                                                                                                               |
| `src/lib/queue/queue.module.ts`              | **Register `SEARCH_INDEXER` queue** (currently missing) + register the new Stage 3 workers as providers (WS2, WS7, WS8).                                                                                                 |
| `src/workers/notification-fan-out.worker.ts` | Add handlers for `post.liked`, `post.commented`, `comment.liked`, `mention.created`, `post.reposted` (WS7).                                                                                                              |
| `src/modules/profile/activity-log.worker.ts` | Add `case` arms for `post.published`, `post.liked`, `post.commented`, `post.reposted`, `work.published` (WS7).                                                                                                           |
| `src/app.module.ts`                          | Import `ContentModule`, `FeedModule`, `SearchModule` (WS3–WS8).                                                                                                                                                          |
| `prisma/seed.ts`                             | Add topic catalog + demo posts/blogs/portfolios (WS9).                                                                                                                                                                   |

> **Boundary rule (enforced by ESLint):** cross-module access goes through each module's `index.ts` barrel. Feed and Search read content; they import from `@modules/content` barrel, never reach into its service files. Content emits events; Search/Notifications/ActivityLog consume them — no synchronous cross-module writes.

---

## 2. Workstream dependency graph

```
WS1: Schema & migrations ──► WS2: Events + queue wiring
                                      │
        ┌─────────────────────────────┼──────────────────────────┐
        ▼                             ▼                            ▼
   WS3: Posts core            WS5: Engagement            WS8: Search subsystem
   (text/media/draft/         (reactions/comments/       (FTS migration, indexer
    schedule)                  reposts/saves/report/       worker, search API,
        │                      mute)                       recent searches)
        ▼                             │
   WS4: Editors                       │
   (blogs + portfolios)               │
        └──────────────┬──────────────┘
                       ▼
                  WS6: Home feed (read surface)
                       │
                       ▼
   WS7: Async workers (counters, scheduled-post promotion,
        activity-log arms, notification arms, reconciliation)
                       │
                       ▼
   WS9: Seed + tests + verification + exit gate
```

WS1→WS2 are sequential and block everything. WS3/WS5/WS8 parallelize after WS2. WS6 needs WS3–WS5. WS7 needs the producers wired. WS9 last.

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

> Prisma is the source of truth; the FTS, denormalized-counter triggers-by-worker, comment-depth guard, and normalized constraints drop to raw SQL appended into the migration (mirrors the Stage 2 `stage2_social_graph` migration pattern).

**Depends on:** Stage 2 schema (present).

### WS1.1 — Enums

Add to `schema.prisma`:

```prisma
enum PostType {
  text
  media
  article        // blog
  work           // portfolio
  event          // reserved: body table built in Stage 6; surfaced as a card only
  @@map("post_type")
}

enum PostVisibility {
  everyone
  connections
  only_me        // portfolios only; posts validate to everyone|connections in Zod
  @@map("post_visibility")
}

enum PostStatus {
  published
  draft
  scheduled
  @@map("post_status")
}

enum ReactionType {
  like
  celebrate
  support
  love
  insightful
  funny
  @@map("reaction_type")
}

enum WorkType {
  case_study
  research
  code
  marketing
  other
  @@map("work_type")
}

enum ProjectCategory {
  open_source
  academic
  company
  startup
  other
  @@map("project_category")
}

enum ReportEntityType {
  post
  comment
  profile
  community
  event
  job
  @@map("report_entity_type")
}

enum ReportStatus {
  pending
  reviewed
  actioned
  dismissed
  @@map("report_status")
}
```

### WS1.2 — Core content models

Mirror arch §10.1–10.2. Every table: UUIDv7 PK generated app-side (`generateId()`), `TIMESTAMPTZ`, soft-delete via `deletedAt` where the spec allows delete.

```prisma
model Post {
  id           String         @id @db.Uuid
  authorId     String         @map("author_id") @db.Uuid
  postType     PostType       @map("post_type")
  contentText  String?        @map("content_text") @db.VarChar(10000)  // ≤10,000 chars
  visibility   PostVisibility @default(everyone)
  communityId  String?        @map("community_id") @db.Uuid            // single community V1
  location     String?
  status       PostStatus     @default(published)
  scheduledFor DateTime?      @map("scheduled_for") @db.Timestamptz()
  isRepostOf   String?        @map("is_repost_of") @db.Uuid
  likeCount    Int            @default(0) @map("like_count")
  commentCount Int            @default(0) @map("comment_count")
  repostCount  Int            @default(0) @map("repost_count")
  shareCount   Int            @default(0) @map("share_count")
  saveCount    Int            @default(0) @map("save_count")
  createdAt    DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  editedAt     DateTime?      @map("edited_at") @db.Timestamptz()
  deletedAt    DateTime?      @map("deleted_at") @db.Timestamptz()

  author   User          @relation("PostAuthor", fields: [authorId], references: [id], onDelete: Cascade)
  media    PostMedia[]
  tags     PostTag[]
  blog     Blog?
  portfolio Portfolio?
  comments Comment[]
  reactions Reaction[]
  saves    PostSave[]
  reposts  Repost[]

  @@index([visibility, createdAt(sort: Desc)])
  @@index([authorId, createdAt(sort: Desc)])
  @@index([communityId, createdAt(sort: Desc)])
  @@index([status, scheduledFor])                 // scheduled-post sweeps/lookups
  @@map("posts")
}

model PostMedia {
  id      String @id @db.Uuid
  postId  String @map("post_id") @db.Uuid
  mediaId String @map("media_id") @db.Uuid
  ordinal Int
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@unique([postId, ordinal])
  @@index([postId])
  @@map("post_media")
}

model PostTag {
  postId String @map("post_id") @db.Uuid
  tag    String
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@id([postId, tag])                              // ≤10 tags per post (app-enforced)
  @@map("post_tags")
}

model Blog {
  postId       String  @id @map("post_id") @db.Uuid
  title        String  @db.VarChar(200)
  description  String? @db.VarChar(300)
  contentMd    String  @map("content_md")          // Markdown TEXT
  coverMediaId String? @map("cover_media_id") @db.Uuid
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@map("blogs")
}

model Portfolio {
  postId          String         @id @map("post_id") @db.Uuid
  title           String         @db.VarChar(50)
  shortDescription String?       @map("short_description") @db.VarChar(100)
  workType        WorkType       @map("work_type")
  startDate       DateTime?      @map("start_date") @db.Date
  endDate         DateTime?      @map("end_date") @db.Date
  isCurrent       Boolean        @default(false) @map("is_current")
  selfProject     Boolean        @default(false) @map("self_project")
  visibility      PostVisibility @default(everyone)
  coverMediaId    String?        @map("cover_media_id") @db.Uuid
  projectId       String?        @map("project_id") @db.Uuid
  githubUrl       String?        @map("github_url")
  figmaUrl        String?        @map("figma_url")
  youtubeUrl      String?        @map("youtube_url")

  post         Post                   @relation(fields: [postId], references: [id], onDelete: Cascade)
  project      Project?               @relation(fields: [projectId], references: [id])
  blocks       PortfolioBlock[]
  contributors PortfolioContributor[]
  @@map("portfolios")
}

model PortfolioBlock {
  id          String  @id @db.Uuid
  portfolioId String  @map("portfolio_id") @db.Uuid
  ordinal     Int
  blockType   String  @map("block_type")   // heading|paragraph|list|divider|tags|link|mention|button|image|code|file|embed
  contentText String? @map("content_text")
  mediaId     String? @map("media_id") @db.Uuid
  meta        Json?   @db.JsonB             // e.g. { language, embedProvider, url }
  portfolio Portfolio @relation(fields: [portfolioId], references: [id], onDelete: Cascade)
  @@unique([portfolioId, ordinal])
  @@index([portfolioId])
  @@map("portfolio_blocks")
}

model Project {
  id          String          @id @db.Uuid
  ownerId     String          @map("owner_id") @db.Uuid
  title       String          @db.VarChar(120)
  logoMediaId String?         @map("logo_media_id") @db.Uuid
  category    ProjectCategory
  createdAt   DateTime        @default(now()) @map("created_at") @db.Timestamptz()
  portfolios  Portfolio[]
  @@index([ownerId])
  @@map("projects")
}

model PortfolioContributor {
  portfolioId String @map("portfolio_id") @db.Uuid
  userId      String @map("user_id") @db.Uuid
  portfolio Portfolio @relation(fields: [portfolioId], references: [id], onDelete: Cascade)
  @@id([portfolioId, userId])
  @@map("portfolio_contributors")
}
```

### WS1.3 — Engagement models

```prisma
model Reaction {
  id           String       @id @db.Uuid
  postId       String       @map("post_id") @db.Uuid
  userId       String       @map("user_id") @db.Uuid
  reactionType ReactionType @map("reaction_type")
  createdAt    DateTime     @default(now()) @map("created_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@unique([postId, userId])                       // one active reaction per user per post
  @@index([postId])
  @@map("reactions")
}

model Comment {
  id             String    @id @db.Uuid
  postId         String    @map("post_id") @db.Uuid
  authorId       String    @map("author_id") @db.Uuid
  parentCommentId String?  @map("parent_comment_id") @db.Uuid
  contentText    String    @map("content_text") @db.VarChar(1000)
  likeCount      Int       @default(0) @map("like_count")
  depth          Int       @default(0)             // 0..2 (max 3 levels); guard on insert
  createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz()
  deletedAt      DateTime? @map("deleted_at") @db.Timestamptz()

  post           Comment[] @relation("CommentThread")  // see self-relation note
  post_          Post      @relation(fields: [postId], references: [id], onDelete: Cascade)
  parent         Comment?  @relation("CommentThread", fields: [parentCommentId], references: [id])
  reactions      CommentReaction[]
  @@index([postId, createdAt])
  @@index([parentCommentId])
  @@map("comments")
}

model CommentReaction {
  commentId String @map("comment_id") @db.Uuid
  userId    String @map("user_id") @db.Uuid
  comment Comment @relation(fields: [commentId], references: [id], onDelete: Cascade)
  @@id([commentId, userId])
  @@map("comment_reactions")
}

model PostSave {
  postId String   @map("post_id") @db.Uuid
  userId String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@id([postId, userId])
  @@index([userId, createdAt(sort: Desc)])         // "saved posts" list
  @@map("post_saves")
}

model Repost {
  postId String   @map("post_id") @db.Uuid
  userId String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  @@id([postId, userId])
  @@map("reposts")
}

model PostAuthorMute {
  muterId       String @map("muter_id") @db.Uuid
  mutedAuthorId String @map("muted_author_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  @@id([muterId, mutedAuthorId])
  @@map("post_author_mutes")
}

model Report {
  id         String           @id @db.Uuid
  reporterId String           @map("reporter_id") @db.Uuid
  entityType ReportEntityType @map("entity_type")
  entityId   String           @map("entity_id") @db.Uuid
  reason     String
  detail     String?
  status     ReportStatus     @default(pending)
  createdAt  DateTime         @default(now()) @map("created_at") @db.Timestamptz()
  @@unique([reporterId, entityType, entityId])     // one report per user per entity
  @@index([entityType, entityId])
  @@index([status, createdAt])
  @@map("reports")
}
```

> **Comment self-relation note:** the exact `@relation` naming above is illustrative — implement the standard Prisma self-relation (`parent`/`children` on `parentCommentId`) plus the `post` FK. The reviewer should run `npx prisma format` + `npx prisma validate` and fix relation-name collisions before generating the migration.

### WS1.4 — Search projection model

```prisma
model SearchDocument {
  id         String   @id @db.Uuid            // = entity id for 1:1 projection, or generated
  entityType String   @map("entity_type")     // post | blog | portfolio | user | community
  entityId   String   @map("entity_id") @db.Uuid
  title      String?
  body       String?
  authorId   String?  @map("author_id") @db.Uuid
  visibility String?                          // mirror for query-time filtering
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz()
  // tsv tsvector column + GIN index added via raw SQL (Prisma has no tsvector type)
  @@unique([entityType, entityId])
  @@map("search_documents")
}

model UserRecentSearch {
  id        String   @id @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  query     String
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  @@unique([userId, query])                    // upsert bumps createdAt; cap at 10 in app
  @@index([userId, createdAt(sort: Desc)])
  @@map("user_recent_searches")
}
```

Add the corresponding back-relations on `User` (`posts`, `projects`, `reactions` etc.) — Prisma requires both sides.

### WS1.5 — Migration + appended raw SQL

1. `npx prisma migrate dev --name stage3_content_feed_search` → generates the table/enum DDL.
2. **Append raw SQL** to the generated migration (mirrors Stage 2's `chk_no_self_connect` / `uq_connection_pair` pattern):

```sql
-- pg_trgm for name/username/tag prefix matching (citext ext already enabled)
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Repost points at a real post
ALTER TABLE "posts" ADD CONSTRAINT chk_repost_self
  CHECK ("is_repost_of" IS NULL OR "is_repost_of" <> "id");

-- Comment depth guard (defence in depth; app also enforces)
ALTER TABLE "comments" ADD CONSTRAINT chk_comment_depth CHECK ("depth" BETWEEN 0 AND 2);

-- FTS: generated tsvector column on the search projection + GIN index
ALTER TABLE "search_documents"
  ADD COLUMN "tsv" tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce("title",'')), 'A') ||
    setweight(to_tsvector('english', coalesce("body",'')), 'B')
  ) STORED;
CREATE INDEX search_documents_tsv_idx ON "search_documents" USING GIN ("tsv");

-- Trigram indexes for prefix/fuzzy people & tag search
CREATE INDEX users_username_trgm_idx ON "users" USING GIN ("username" gin_trgm_ops);
CREATE INDEX users_name_trgm_idx     ON "users" USING GIN
  ((coalesce("first_name",'') || ' ' || coalesce("last_name",'')) gin_trgm_ops);
CREATE INDEX post_tags_tag_trgm_idx  ON "post_tags" USING GIN ("tag" gin_trgm_ops);

-- Partial index: only surface published, non-deleted posts in feed reads
CREATE INDEX posts_feed_published_idx ON "posts" ("created_at" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;
```

3. Add `pg_trgm` to `datasource db { extensions = [citext, pg_trgm] }` in `schema.prisma` so `prisma migrate` doesn't try to drop it.

**Done when:** `npx prisma migrate deploy` applies cleanly against a fresh testcontainers Postgres; `npx prisma generate` produces the client; all constraints and indexes exist (assert in `migration.test.ts` addition).

---

## WS2 — Domain events + queue wiring

**Depends on:** WS1.

### WS2.1 — Extend the event type union

In `src/lib/domain/events/event-envelope.ts`, add to `DomainEventType`:

```ts
  // Stage 3: Content & Feed
  | 'post.published'
  | 'post.liked'
  | 'post.unliked'
  | 'post.commented'
  | 'post.reposted'
  | 'post.saved'
  | 'post.reported'
  | 'post.deleted'
  | 'post.updated'
  | 'comment.added'
  | 'comment.liked'
  | 'comment.deleted'
  | 'work.published'          // portfolio publish (activity log distinguishes work vs post)
  | 'blog.published'
  | 'mention.created'
  // Stage 3: Search
  | 'search.reindex'          // internal reindex trigger (optional; indexer also listens to entity events)
```

> Note: `post.created` already exists (legacy stub). Standardize on **`post.published`** for the real lifecycle event (matches arch §10.4/§17); keep `post.created` only if a test depends on it, otherwise remove.

### WS2.2 — Register the search queue + fan-out routes

1. `src/lib/queue/queue.module.ts`: add `{ name: QUEUES.SEARCH_INDEXER }` to `BullModule.registerQueue(...)` **(currently missing — this is a real gap)** and add the new workers (WS7/WS8) to `providers`.
2. `src/workers/dispatcher.worker.ts`:
   - Inject the `SEARCH_INDEXER` queue in the constructor and add it to `getQueue()`.
   - Update the `registry` map so content events fan out correctly:

```ts
['post.published',  [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
['post.liked',      [QUEUES.NOTIFICATIONS]],
['post.commented',  [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
['comment.added',   [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
['comment.liked',   [QUEUES.NOTIFICATIONS]],
['post.reposted',   [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
['post.saved',      [QUEUES.ACTIVITY_LOG]],
['post.updated',    [QUEUES.SEARCH_INDEXER]],
['post.deleted',    [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
['blog.published',  [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
['work.published',  [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],
['mention.created', [QUEUES.NOTIFICATIONS]],
['profile.updated', [QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER]],  // also reindex people
```

> The counter updates ride on the same events but are handled by a dedicated **counter worker** on a queue. Decision: route counter-affecting events (`post.liked`/`post.unliked`/`post.commented`/`comment.deleted`/`post.reposted`/`post.saved`) into a new `QUEUES.FEED_CACHE`-style consumer. To avoid adding a queue, **fold counter maintenance into the existing consumers** is _not_ clean (mixing concerns). **Chosen approach:** add a `POST_COUNTERS` queue (see WS7.1) and route counter events to it. Update `queues.ts`, `queue.module.ts`, and the dispatcher accordingly.

**Done when:** emitting a `post.published` event fans out to notifications + activity-log + search-indexer queues; `event-bus.test.ts` extended to assert search-indexer receives it.

---

## WS3 — Content module: posts core (`src/modules/content/`)

> Text + media posts, drafts, scheduling, edit (4h window), soft-delete. Blogs/portfolios are WS4; engagement is WS5; feed read is WS6.

**Depends on:** WS2.

### WS3.1 — Module skeleton

Create the standard structure:

```
src/modules/content/
  content.module.ts
  content.controller.ts        // posts CRUD
  content.service.ts
  schemas/post.schema.ts        // Zod: createPost, updatePost, publishOptions
  index.ts                      // barrel
```

Wire `ContentModule` into `app.module.ts`. All routes are gated by the global `ClerkAuthGuard` + `OnboardingGuard` (content requires completed onboarding — no `@SkipOnboardingCheck`).

### WS3.2 — Create post (`POST /api/v1/posts`)

- Zod body: `{ postType: 'text'|'media', contentText?, visibility, communityId?, location?, tags?: string[], mediaIds?: string[], status?: 'published'|'draft'|'scheduled', scheduledFor? }`.
- `@RateLimit('default')`; `Idempotency-Key` required (global interceptor handles dedup).
- Validation (arch §10.6):
  - `contentText` ≤ 10,000 chars; **at least one of** text or media for a published post (block empty publish).
  - `tags` ≤ 10.
  - `mediaIds` ≤ carousel cap; all must belong to caller, be `kind='post_media'`, `status='ready'` (look up `media_assets`); **mixed image/video disallowed** (V1 images only → reject any non-image).
  - `visibility ∈ {everyone, connections}` (reject `only_me` for posts).
  - `communityId`: if present, caller must be an `active` member (query `community_members`); single community only.
  - `scheduled`: `scheduledFor` required, must be in the future and ≤ 24h out (arch §10.3).
- Transaction: insert `posts` (+ `post_media` ordinals, + `post_tags`). Then:
  - `status='published'` → emit `post.published`; parse mentions in `contentText` → emit `mention.created` per resolved user.
  - `status='scheduled'` → schedule a delayed job (WS7.3), no publish event yet.
  - `status='draft'` → no events.
- Returns the created post (with ordered media, tags, author summary).

### WS3.3 — Edit / delete

- `PATCH /api/v1/posts/:id` — author only; allowed **within 4 hours** of `createdAt`, else `403` with the spec message; set `editedAt`; emit `post.updated` (→ search reindex). Cannot change `post_type`.
- `DELETE /api/v1/posts/:id` — author only; **soft-delete** (`deletedAt`) + **soft-cascade comments** (set `deletedAt` on child comments in the same transaction); emit `post.deleted` (→ activity-log tombstone + search de-index). Idempotent.

### WS3.4 — Read single post

- `GET /api/v1/posts/:id` — visibility-checked (see WS6.2 shared visibility helper); suspended-author posts hidden; returns denormalized counters + `myReaction`/`isSaved`/`isReposted` flags for the caller.

**Files:** `[NEW] src/modules/content/{content.module,content.controller,content.service}.ts`, `schemas/post.schema.ts`, `index.ts`. Plus a shared `mention.util.ts` (parse `@username`) and `visibility.util.ts` (WS6).

**Done when:** create/edit/delete text + media posts works; empty publish → 422; edit after 4h → 403; scheduled post is not visible in feed until promoted; duplicate `Idempotency-Key` returns cached response.

---

## WS4 — Editors: blogs (Markdown) + portfolios (blocks)

**Depends on:** WS3 (shares the `posts` row + publish/mention path).

### WS4.1 — Blog create/read (`POST /api/v1/blogs`, `GET /api/v1/blogs/:id`)

- Creates a `posts` row (`post_type='article'`) + a `blogs` row in one transaction.
- Zod: `{ title (≤200, req), description? (≤300), contentMd (req), coverMediaId?, visibility, tags?, status? }`.
- `contentMd` stored verbatim as Markdown TEXT (no server-side block parsing; rendering is client-side).
- On publish → emit `blog.published` (fan-out includes search-indexer, which projects `title`+stripped-markdown `body`).
- Edit within 4h; same rules as posts.

### WS4.2 — Portfolio create/update (`POST /api/v1/portfolios`, `PATCH /api/v1/portfolios/:id`)

- Creates `posts` row (`post_type='work'`) + `portfolios` row + ordered `portfolio_blocks` + `portfolio_contributors` in one transaction.
- Zod: `{ title (≤50, req), shortDescription? (≤100), workType, startDate?, endDate?, isCurrent?, selfProject?, visibility (everyone|connections|only_me), coverMediaId?, projectId?|newProject?, githubUrl?, figmaUrl?, youtubeUrl?, blocks: Block[], contributorUserIds?[] }`.
- **Block save = atomic clear-and-batch-insert** (arch §10.2): within the transaction, `deleteMany({ portfolioId })` then batch `createMany` by `ordinal`. This makes racey/out-of-order submissions deterministic (last full save wins).
- URL validation on `githubUrl`/`figmaUrl`/`youtubeUrl` (block invalid URL — arch §10.6/§8.5); date validation (`endDate > startDate`, no future start).
- Optional linked/created `project` (`projects` table); contributors resolved to user ids → `portfolio_contributors` chips.
- On publish → emit `work.published` (→ activity log "Added a work item" + search index).
- Portfolio count cap ≤ 20 per user (arch §8.5).

**Files:** `[NEW] src/modules/content/blog.controller.ts`, `portfolio.controller.ts` (or fold into `content.controller` with sub-paths), `schemas/blog.schema.ts`, `schemas/portfolio.schema.ts`; service methods in `content.service.ts` or split `blog.service.ts`/`portfolio.service.ts`.

**Done when:** a Markdown blog round-trips unchanged; a portfolio with N blocks saves atomically, re-saving with reordered blocks yields exactly the new order (no interleaving); invalid embed URL → 422; both surface as feed cards.

---

## WS5 — Engagement: reactions, comments, reposts, saves, report, mute

**Depends on:** WS3.

### WS5.1 — Reactions (`POST /api/v1/posts/:id/react`, `DELETE /api/v1/posts/:id/react`)

- Upsert on `UNIQUE(post_id, user_id)`: POST `{type}` sets/changes the reaction; DELETE removes it. Last-write-wins; client debounces.
- Emit `post.liked` on new/changed reaction (payload includes `targetUserId = post.authorId`, `reactionType`); emit `post.unliked` on remove (counter worker decrements; no notification).
- **Do not** write counters synchronously — the counter worker (WS7.1) maintains `posts.like_count`.
- Suppress self-notification (don't notify the author reacting to their own post — handled in the notification worker).

### WS5.2 — Comments (`POST /api/v1/posts/:id/comments`, threaded)

- Zod: `{ contentText (≤1000, req), parentCommentId? }`.
- **Depth guard:** if `parentCommentId` set, load parent; `depth = parent.depth + 1`; reject if `> 2` (3 levels: 0,1,2) with the spec message "reply to the comment instead".
- Parse mentions in comment text → `mention.created`.
- Emit `comment.added` (payload `targetUserId = post.authorId`) → notification + activity-log + counter increment.
- `GET /api/v1/posts/:id/comments?cursor=` — cursor-paginated top-level comments with nested replies (or `parentCommentId=` for a thread); excludes soft-deleted (render "comment deleted" client-side).
- `DELETE /api/v1/comments/:id` — author only, soft-delete, emit `comment.deleted` (counter decrement).
- Comment like: `POST/DELETE /api/v1/comments/:id/like` → `comment_reactions` upsert + `comment.like_count` via counter worker; emit `comment.liked`.

### WS5.3 — Repost / save / share

- `POST /api/v1/posts/:id/repost` (toggle) → `reposts` upsert/delete; emit `post.reposted`; counter worker maintains `repost_count`. A repost may also create a lightweight `posts` row referencing `is_repost_of` (decision: MVP = simple repost record + counter; a quote-repost with commentary can reuse `is_repost_of` + `content_text`). Keep MVP to the toggle record; flag quote-repost as a fast-follow.
- `POST /api/v1/posts/:id/save` (toggle) → `post_saves`; emit `post.saved`; `save_count` via worker. `GET /api/v1/posts/saved?cursor=` lists the caller's saved posts.
- `POST /api/v1/posts/:id/share` → increments `share_count` (counter worker) and returns a shareable link payload; no dedicated table needed for MVP (share is a copy-link action).

### WS5.4 — Report / mute (shared pipeline)

- `POST /api/v1/posts/:id/report` — writes `reports` (`entity_type='post'`); `UNIQUE(reporter,entity_type,entity_id)` makes duplicate reports idempotent; **warn when reporting own post** (return a soft warning, still allow). Emit `post.reported` (→ moderation queue consumer stubbed for Stage 5 panels).
- `POST /api/v1/posts/:id/mute-author` — writes `post_author_mutes`; feed queries exclude muted authors (WS6).
- Comment/profile report reuse the same `reports` table (endpoints minimal for Stage 3; entity types already in enum).

**Done when:** react/change/remove works and updates `like_count` (eventually, via worker); comment depth 4 is rejected; toggles are idempotent; reporting own post warns; muted author disappears from feed.

---

## WS6 — Home feed read surface (`src/modules/feed/`)

> The feed is a read model over content. Separate module (extraction seam), but reads `posts` via the content barrel / shared read queries. No writes.

**Depends on:** WS3–WS5.

### WS6.1 — Module + endpoint

```
src/modules/feed/
  feed.module.ts
  feed.controller.ts     // GET /api/v1/feed/home
  feed.service.ts
  index.ts
```

- `GET /api/v1/feed/home?limit=&cursor=` — cursor-paginated (`created_at DESC, id DESC`), `limit` default 20 capped at 50.

### WS6.2 — Visibility + filtering (query-time, arch §4.6)

Shared `visibility.util.ts` used by feed + single-post read:

- `everyone` posts globally visible.
- `connections` posts visible only to accepted connections of the author (+ the author). Uses the bidirectional `user_connections` accepted-state query (mirror the raw query already in `profile.service.ts`).
- Exclude: `status != 'published'`, `deletedAt != null`, suspended authors (`account_status='suspended'`), authors the viewer has muted (`post_author_mutes`), authors the viewer has blocked / been blocked by (`user_connections.state='blocked'`).
- Because this join set is non-trivial, implement the feed query as a **`$queryRaw`** (arch §3.1 sanctions raw SQL for the read-heavy path) with a keyset cursor.

### WS6.3 — Personalization (MVP, explainable)

- Blend score = recency + author affinity (connection/follow boost) + topic match against `user_topics` (posts whose `post_tags` intersect the viewer's interests get a boost).
- MVP keeps it a simple ordered query (recency-first with an affinity boost window), not a learned ranker — the event stream is already in place to train richer ranking later (V2).
- Response hydrates each card with denormalized counters + the caller's `myReaction`/`isSaved`/`isReposted` flags (batch-loaded, not N+1).

### WS6.4 — Offline/empty states

- Empty feed → return empty page + a flag so the client shows the empty-state copy.
- (Client caches last page + "Showing cached posts" banner — no backend work.)

**Done when:** feed returns only visible, published, non-muted, non-suspended posts in cursor order; a `connections`-visibility post is invisible to a non-connection; counters and per-viewer flags are correct; p95 read stays flat under a seeded dataset.

---

## WS7 — Async workers (counters, scheduling, activity log, notifications, reconciliation)

**Depends on:** producers wired (WS3–WS5).

### WS7.1 — Post counter worker (`src/workers/post-counters.worker.ts`)

- New `QUEUES.POST_COUNTERS` (add to `queues.ts` + `queue.module.ts` + dispatcher routes).
- Extends `IdempotentEventHandler` (dedupe on `event_id` so a redelivery can't double-count).
- Handles: `post.liked`(+1 like), `post.unliked`(−1), `post.commented`/`comment.added`(+1 comment), `comment.deleted`(−1), `post.reposted`(±1), `post.saved`(±1 save), `post.share`(+1 share), `comment.liked`(±1 on `comments.like_count`).
- Uses atomic `UPDATE ... SET like_count = like_count + 1` (raw or Prisma `increment`), never read-modify-write.

### WS7.2 — Reconciliation job (`src/workers/counter-reconcile.worker.ts` or scheduled)

- Periodic (BullMQ repeatable job on `SCHEDULER`) job that recomputes counters from source tables in batches and corrects drift (arch §5 counters convention, §4.6). Runs nightly; logs deltas as a metric.

### WS7.3 — Scheduled-post promotion (`src/workers/scheduled-post.worker.ts`)

- On post create with `status='scheduled'`, `content.service` schedules a delayed job via the existing `DelayedJobHelper.scheduleAt(jobName, {postId}, scheduledFor, jobId=postId)`.
- Worker on `SCHEDULER` queue: at fire time, in a transaction, flip `status → published` **iff still scheduled and not deleted**, set `createdAt`/publish timestamp appropriately, then emit `post.published` (+ mentions). Cancelling/deleting a scheduled post calls `DelayedJobHelper.cancel(postId)`.

### WS7.4 — Extend activity-log worker

In `src/modules/profile/activity-log.worker.ts`, add `case` arms:

- `post.published` → "Published a post"
- `blog.published` → "Published an article"
- `work.published` → "Added a work item"
- `post.liked` → "Liked a post" (actor = liker)
- `post.commented`/`comment.added` → "Commented on a post"
- `post.reposted` → "Reposted a post"
- `post.saved` → "Saved a post" (optional; may be private — decision: exclude saves from public activity log).

### WS7.5 — Extend notification fan-out worker

In `src/workers/notification-fan-out.worker.ts`, add cases:

- `post.liked` → recipient = `payload.targetUserId` (post author), category `activities`; **skip if actor == recipient**.
- `post.commented`/`comment.added` → recipient = post author (or parent-comment author for replies), category `activities`.
- `comment.liked` → recipient = comment author, category `activities`.
- `post.reposted` → recipient = post author, category `activities`.
- `mention.created` → recipient = mentioned user, category `mentions`.
- Improve `templateDisplayText` generation (currently `New activity: <type>`) to the aggregation-aware strings ("X and N others liked your post"); the existing aggregation branch already appends actors — just refine the display template per type.
- Respect `mapCategory` (already handles `post*`/`comment*` → activities, `mention*` → mentions).

**Done when:** liking a post eventually increments `like_count` and (for non-self) creates/aggregates one notification; a scheduled post auto-publishes at its time and then appears in feed + activity log; reconciliation corrects an artificially drifted counter.

---

## WS8 — Search subsystem (`src/modules/search/` + indexer worker)

**Depends on:** WS1 (search_documents), WS2 (SEARCH_INDEXER queue).

### WS8.1 — Search indexer worker (`src/workers/search-indexer.worker.ts`)

- Extends `IdempotentEventHandler`, `@Processor(QUEUES.SEARCH_INDEXER)`.
- Consumes `post.published`/`blog.published`/`work.published`/`post.updated` → **upsert** a `search_documents` row (`entityType`, `entityId`, `title`, `body` = text/stripped-markdown/portfolio title+desc, `authorId`, `visibility`). `post.deleted` → delete the row.
- Consumes `profile.updated` and `user.created` → upsert a `user` search doc (name/username/headline) so People search stays current. (Add `user.created`→SEARCH_INDEXER route.)
- Consumes `community.joined`/community create (Stage 5) later — leave the switch extensible.
- The `tsv` column is `GENERATED` (WS1.5), so the worker only writes `title`/`body`; Postgres maintains the vector.

### WS8.2 — Search API (`src/modules/search/`)

```
src/modules/search/
  search.module.ts
  search.controller.ts
  search.service.ts
  schemas/search.schema.ts
  index.ts
```

- `GET /api/v1/search?q=&type=&cursor=` where `type ∈ {all, posts, people, communities, blogs}` (Podcast V2).
  - **posts/blogs**: `search_documents` `tsv @@ websearch_to_tsquery('english', $q)`, `ts_rank` ordered, **visibility-filtered** for the caller (reuse WS6 visibility helper — a `connections` post only appears to connections).
  - **people**: `users` `pg_trgm` similarity on username + full name (`ORDER BY similarity DESC`), excluding blocked/deleted.
  - **communities**: `communities` name trigram match.
  - **all**: union of top results per bucket.
  - Raw `$queryRaw` for the FTS/`ts_rank`/`similarity` paths (arch §3.1).
  - Empty query / no results → the spec's empty-state/no-results payloads.
- Recent searches:
  - On a non-empty search, upsert `user_recent_searches` (`ON CONFLICT (userId, query) DO UPDATE SET createdAt=now()`), cap to 10 (delete older beyond cap).
  - `GET /api/v1/search/recent` → last 10; `DELETE /api/v1/search/recent` → "Clear all".

**Done when:** a freshly published post is searchable within seconds (after indexer runs); a `connections`-only post does not appear in a non-connection's search; people search matches partial username/name; recent searches save, cap at 10, and clear.

---

## WS9 — Seed data, tests, verification & exit gate

**Depends on:** all prior.

### WS9.1 — Seed additions (`prisma/seed.ts`)

- **Topic catalog** (closes a known Stage 2 gap — see `MEMORY.md`): insert the interest/topic reference list used by onboarding + feed personalization.
- Demo content: a handful of users → text posts, one Markdown blog, one block portfolio (with a project + contributor), reactions/comments/reposts, and reciprocal connections, so the feed + search have real data locally.
- Idempotent seed (upserts), safe to re-run.

### WS9.2 — Unit tests (`*.spec.ts`, colocated — mirror Stage 2 coverage)

- `content.service.spec.ts`: create validation (empty publish, tag/char caps, mixed-media reject, 4h-edit window, community-membership check, scheduled bounds), soft-delete cascade.
- `post.schema.spec.ts` / `blog.schema.spec.ts` / `portfolio.schema.spec.ts`: Zod boundaries.
- Reactions/comments service specs: upsert semantics, depth-3 rejection, self-notification suppression, toggle idempotency.
- `feed.service.spec.ts`: visibility filtering matrix (everyone/connections/blocked/muted/suspended), cursor paging, per-viewer flag hydration.
- `search.service.spec.ts`: query building, recent-search cap, visibility filter in results.
- Worker specs: `post-counters.worker.spec.ts` (increment/decrement + idempotent redelivery), `scheduled-post.worker.spec.ts` (promote only if still scheduled), `search-indexer.worker.spec.ts` (upsert/delete), extended `activity-log.worker.spec.ts` + notification worker arms.
- Portfolio atomic-rewrite: re-saving reordered blocks yields the exact new order.

### WS9.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- `content.test.ts`: full create→feed→react→comment→search lifecycle over real Postgres+Redis; idempotency-key dedup; scheduled post promotion (fast-forward via directly firing the delayed job).
- `feed.test.ts`: two users, connection-scoped visibility asserted end-to-end.
- `search.test.ts`: publish → indexer runs → FTS hit; visibility filter; recent searches.
- `event-bus.test.ts` (extend): `post.published` fans out to search-indexer + activity-log + notifications; counter worker updates `like_count`; redelivery does not double-count.
- `migration.test.ts` (extend): assert Stage 3 extensions (`pg_trgm`), the `tsv` GIN index, and the comment-depth/repost-self constraints exist.

### WS9.4 — Verification plan

```bash
npm run lint
npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy       # against testcontainers
docker build -f infra/docker/Dockerfile.api .
```

Manual (via `bash scripts/dev.sh` → `npm run dev`, with a valid Clerk session token):

1. `POST /api/v1/posts` (text) → 200; appears in `GET /api/v1/feed/home`.
2. `POST /api/v1/posts` (media) with ready `post_media` id → 200; carousel ordered.
3. `POST /api/v1/blogs` (Markdown) + `POST /api/v1/portfolios` (blocks) → both surface as feed cards.
4. React → `like_count` increments (after worker); change reaction → count stable; remove → decrements.
5. Comment + reply to depth 3 → 4th level rejected.
6. Repost/save toggles; `GET /api/v1/posts/saved` lists it.
7. Schedule a post 1 min out → it auto-publishes and appears in feed + activity log.
8. `GET /api/v1/search?q=...&type=posts` finds it; `type=people` matches a username prefix; recent searches populate + clear.
9. Connection-only post invisible to a non-connection in both feed and search.
10. Report own post → warning; mute an author → their posts leave the feed.
11. `GET /api/docs` shows all new Stage 3 endpoints (nestjs-zod OpenAPI).

### WS9.5 — Exit gate checklist

- [ ] Migration applies clean; `prisma generate` green; all constraints/indexes/extensions present.
- [ ] All post types (text, media, article, work) create, edit-within-4h, and soft-delete correctly.
- [ ] Reactions/comments/reposts/saves work; counters maintained by workers (not request path) and reconcile.
- [ ] Comment depth ≤3 enforced; mentions emit `mention.created` → notification.
- [ ] Drafts excluded from feed; scheduled posts auto-publish via delayed job.
- [ ] Home feed: cursor pagination, visibility/mute/block/suspend filtering, personalization, per-viewer flags — p95 < 300ms on seeded data.
- [ ] Search: FTS + trgm across posts/people/communities/blogs, visibility-filtered; recent searches capped at 10 + clear.
- [ ] Report/mute pipeline writes shared `reports` / `post_author_mutes`.
- [ ] Event fan-out: `post.published` → notifications + activity-log + search-indexer; idempotent handlers dedupe redelivery.
- [ ] `SEARCH_INDEXER` queue registered and consumed (closes the pre-existing wiring gap).
- [ ] Full CI green: lint → typecheck → unit → integration → migrate deploy → docker build.

---

## Appendix A — New/changed files at a glance

**New modules**

- `src/modules/content/` — posts, blogs, portfolios (controller(s), service(s), schemas, `mention.util.ts`, barrel).
- `src/modules/feed/` — home feed read surface + `visibility.util.ts`.
- `src/modules/search/` — search API + recent searches.

**New workers**

- `src/workers/post-counters.worker.ts`
- `src/workers/scheduled-post.worker.ts`
- `src/workers/search-indexer.worker.ts`
- `src/workers/counter-reconcile.worker.ts` (or a repeatable SCHEDULER job)

**Changed**

- `prisma/schema.prisma` (models/enums + `pg_trgm` extension) + new migration with appended raw SQL.
- `src/lib/domain/events/event-envelope.ts` (event union).
- `src/lib/queue/queues.ts` (`POST_COUNTERS`) + `src/lib/queue/queue.module.ts` (register `SEARCH_INDEXER` + `POST_COUNTERS` + new workers).
- `src/workers/dispatcher.worker.ts` (routes + inject search/counter queues).
- `src/workers/notification-fan-out.worker.ts` (content notification arms).
- `src/modules/profile/activity-log.worker.ts` (content activity arms).
- `src/app.module.ts` (import Content/Feed/Search modules).
- `prisma/seed.ts` (topic catalog + demo content).

## Appendix B — Edge-case coverage map (arch §10.6 / §8.5 → where handled)

| Edge case                                      | Handled in                                                      |
| ---------------------------------------------- | --------------------------------------------------------------- |
| Empty feed state                               | WS6.4                                                           |
| Publish with no text + no media                | WS3.2 validation                                                |
| Media caps / formats / images-only             | WS3.2 (revalidate against `media_assets`) + media pipeline §4.2 |
| Post > 10,000 chars                            | WS1.2 column cap + WS3.2 Zod                                    |
| Offline → save draft                           | draft status (WS3.2), client-driven                             |
| Post to deleted/non-member community           | WS3.2 membership check                                          |
| Comment/reply on deleted entity                | soft-delete render rule (WS5.2)                                 |
| Edit after 4h                                  | WS3.3 (403)                                                     |
| Mixed image/video carousel                     | WS3.2 reject                                                    |
| Tag limit 10 / comment 1,000 chars             | WS1.2 + WS3.2/WS5.2                                             |
| Nested reply limit 3                           | WS5.2 depth guard + `chk_comment_depth`                         |
| Save/repost toggle idempotency                 | WS5.3 composite-PK upsert/delete                                |
| Suspended-author posts hidden                  | WS6.2                                                           |
| Duplicate submission                           | global `Idempotency-Key` interceptor                            |
| Reaction change/remove                         | WS5.1 `UNIQUE(post,user)` upsert                                |
| Report own post warning                        | WS5.4                                                           |
| Portfolio block ordering race                  | WS4.2 atomic clear-and-batch-insert                             |
| Portfolio ≤20 / invalid embed URL / date order | WS4.2                                                           |
| Recent searches cap + clear                    | WS8.2                                                           |
| Connection-scoped visibility (feed + search)   | WS6.2 shared helper reused by WS8.2                             |

---

_End of Stage 3 implementation plan._

```

```
