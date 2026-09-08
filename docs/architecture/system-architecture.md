# Hatch — End-to-End System Architecture

> **Status:** Living architecture specification
> **Scope:** MVP (V1) with explicit V2 seams called out
> **Source of truth:** `WhatsApp_Readme.md` (product/feature spec) cross-referenced with the decoded Figma design notes
> **Document structure:** Part I — Platform spine (this file). Part II — Domain modules, consolidated catalogs, deployment & roadmap.

---

## 0. How to read this document

This is written for engineers who will build Hatch from zero. It is deliberately layered:

1. **Section 1–3** establish *what we are building*, *the architectural style*, and *the technology decisions*. Read these once; they are the contract everything else obeys.
2. **Section 4** describes the **cross-cutting subsystems** — auth, media, notifications, real-time, search, feed, caching. Almost every feature in the README is a thin product layer over one of these. Getting these right is 70% of the engineering.
3. **Section 5** is the **data-model strategy** — naming, soft-delete, auditing, ID conventions — that all module schemas follow.
4. **Section 6 onward** documents modules. Each module follows the same template: *Responsibilities → Data model → APIs → Events → Key flows → Edge-case handling → V2 seams*.

A note on terminology: the README uses "Work" to mean *two different things* — (a) a tab on the **bottom navigation that surfaces jobs**, and (b) a **portfolio/case-study artifact** a user publishes. To avoid collisions this document calls the artifact a **Portfolio/Work item** and the jobs surface the **Jobs module**. Both are documented.

---

## 1. Product overview

Hatch is a **mobile-first professional networking platform** combining the social graph of a network like LinkedIn with creator tooling (rich blogs, portfolios), community spaces (Discord-style communities with moderation/analytics), an events system, and a jobs marketplace with a lightweight ATS.

### 1.1 Functional pillars

| Pillar | What it covers | README module |
|---|---|---|
| **Identity** | Google OAuth login, session management, account lifecycle | Authentication |
| **Onboarding** | Multi-step, role-specific profile bootstrap (Student / Founder / Professional / Freelancer), interests, community seeding | Onboarding |
| **Social graph** | Profiles, connections (request/accept/block), follows | Profile |
| **Content** | Posts (text/media/article/portfolio/event), reactions, threaded comments, reposts, drafts, scheduling | Home |
| **Messaging** | 1:1 DMs, group chats, community chats; real-time delivery | Messages |
| **Communities** | Community spaces with feeds, events, role-based admin/mod/analyst panels | Communities |
| **Events** | Discovery, RSVP, capacity management, event lifecycle | Events |
| **Jobs & hiring** | Job discovery + preferences, applications, ATS pipeline | Jobs / Work |
| **Companies** | Company pages, follows, team, job panel, applicant management | Company |
| **Notifications** | Cross-cutting fan-out feed with category + date filtering | Notifications |

### 1.2 Explicit MVP boundaries (from the spec)

These are **hard scope lines** the architecture must respect — we build the *seam* now, the *feature* later:

- **Auth:** Google OAuth only. Email-OTP and Apple Sign-In are **V2** (the decoded design's OTP screens map to the V2 path — we keep the `identities` abstraction so adding a provider is additive).
- **Posts:** `text`, `media` (images only), `article`, `work` (portfolio), `event` are MVP. `short_video`, `product`, `podcast` are **V2** and hidden in UI.
- **Onboarding roles:** single-role selection in V1; multi-role in V2 (schema supports many, UI enforces one).
- **Post to communities:** single community per post in V1; multi in V2.
- **Company verification:** open creation in V1; website-based verified badge via moderators in V2.
- **People tab gating:** full team list visible in V1; "Hatch Pro" gating in V2.

### 1.3 Non-functional targets (MVP)

| Concern | Target |
|---|---|
| Read latency (feed, profile) p95 | < 300 ms |
| Message delivery (in-app, online recipient) p95 | < 1 s |
| Notification fan-out (viral aggregation) | No user-perceived action slowdown; writes async |
| Availability | 99.5% MVP, design toward 99.9% |
| Media upload | Direct-to-storage (presigned), never proxied through app servers |
| Concurrent WS connections (initial) | 50k, horizontally scalable |

---

## 2. Architecture style

### 2.1 Modular monolith first, service-extraction seams pre-cut

For an MVP with a small team, a **modular monolith** is the correct call: one deployable, one datastore connection pool, in-process calls between modules — but with **hard module boundaries** enforced in code (each domain owns its tables; cross-module access goes through a published interface, never a foreign `JOIN` reaching into another module's tables).

This buys MVP velocity while letting the three highest-throughput concerns be lifted into independent services the moment load demands it:

```
                         ┌──────────────────────────────────────────────┐
                         │              HATCH MODULAR MONOLITH            │
                         │  (single deployable, internally partitioned)   │
                         │                                                │
  Mobile / Web   ──────► │  Identity │ Profile │ Content │ Communities    │
   (REST + WS)           │  Events   │ Jobs    │ Company │ Onboarding      │
                         │                                                │
                         │  ── extraction seams (cut now, split later) ── │
                         │     ⇢ Realtime/Messaging gateway               │
                         │     ⇢ Notification fan-out worker pool         │
                         │     ⇢ Search indexer                           │
                         └──────────────────────────────────────────────┘
                                │            │             │
                        ┌───────┘     ┌──────┘      ┌──────┘
                        ▼             ▼             ▼
                   PostgreSQL      Redis        Object store
                   (primary)   (cache/ephemeral)  (S3 + CDN)
                        │             │             │
                        └──────┬──────┴──────┬──────┘
                               ▼             ▼
                          Event bus     Search engine
                       (queue/streams)  (PG FTS → OpenSearch)
```

**Why not microservices on day one?** The README's data is densely relational (connections, posts↔comments↔reactions, jobs↔applications, community↔roles). Splitting these across services prematurely forces distributed transactions and chatty cross-service reads for a product that has not yet found scale. We pre-cut the seams instead.

### 2.2 The three extraction seams (built decoupled from day one)

| Seam | Why it's special | How it's decoupled in the monolith |
|---|---|---|
| **Realtime/Messaging** | Long-lived WebSocket connections scale on a different axis (connection count, not request rate) | Runs as a separate process group behind the same app, talking to Postgres + Redis pub/sub. Stateless WS nodes; presence/routing in Redis. |
| **Notification fan-out** | A viral post can generate 10k+ notifications from one action — must never block the user's request | All notification-generating actions emit a **domain event**; worker pool consumes and writes. App never writes notification rows synchronously. |
| **Search indexer** | Search is eventually-consistent and read-optimized; different storage engine | Modules emit `*.created/updated/deleted` events; an indexer projects them into the search store. MVP can run Postgres FTS in-process; the event contract is identical when swapped for OpenSearch. |

### 2.3 Request lifecycle (the spine every call passes through)

```
Client ─► Load balancer ─► API gateway / edge
                              │  • TLS termination
                              │  • Auth middleware (verify session JWT, load principal)
                              │  • Rate-limit middleware (Redis sliding window)
                              │  • Idempotency middleware (for mutating POSTs)
                              ▼
                       Module router
                              │  • Authorization (can this principal do this here?)
                              │  • Input validation (schema + business rules)
                              ▼
                       Domain service ──► Postgres (txn)
                              │       └─► emit domain event(s) ──► Event bus
                              ▼
                          Response  (+ async workers pick up events)
```

Every mutating endpoint is: **authenticate → authorize → validate → transact → emit event → respond.** Side effects (notifications, search indexing, email/push, ATS scoring, feed cache updates) happen *off* the request via events. This single discipline is what keeps p95 latency flat under fan-out.

---

## 3. Technology decisions

This is the **committed stack** (locked), not a menu. Rationale and alternatives are noted, but §3.1 — *critical implementation constraints* — is the part that prevents the expensive mistakes; read it before writing code.

| Layer | Committed choice (MVP) | Rationale | V2 / scale alternative |
|---|---|---|---|
| **Client** | React Native (or Flutter) | Single codebase for iOS+Android; the spec is entirely mobile UX (bottom nav, bottom sheets, FABs). | Add a Next.js **web** client (the spec hints at "Copy link … when features are on website") talking to the same API |
| **Backend framework** | **NestJS** (TypeScript) | Decorator-based modules + DI map 1:1 to the modular-monolith boundaries and the guards/interceptors request-lifecycle (§2.3). Scales cleanly toward microservices. | Extract a Go service for the realtime + fan-out tier if connection/throughput demands |
| **API style** | REST + OpenAPI (contract-first) | A stable public contract for a long-lived mobile app with independent release cadence. | Add GraphQL/BFF for web if useful. *Express + tRPC was considered and rejected for MVP — tRPC's value is a TS web monorepo; it gives a mobile (esp. Flutter) client nothing.* |
| **ORM / migrations** | **Prisma** | Best-in-class migrations + type inference + DX; Prisma schema is the source of truth for schema/migrations and ordinary CRUD. | — (see §3.1 for the raw-SQL paths Prisma won't cover) |
| **Validation** | **Zod** via `nestjs-zod` | One Zod schema = runtime validation + DTO types + generated OpenAPI. Shareable with a future Next.js web client. | — |
| **Primary DB** | **PostgreSQL** (15+) | Relational shape; heavy reliance on check/unique constraints; JSONB for polymorphic payloads. | Read replicas; partition hot tables (`messages`, `notifications`) |
| **DB hosting** | Managed Postgres — **AWS RDS/Aurora** default (co-located with S3), **Neon** if PR-branch previews are wanted, **Supabase** acceptable as Postgres-only | All three are plain Postgres to Prisma; see §3.1 for the pooling/RLS rules that differ by host | Aurora at scale |
| **Cache / ephemeral** | **Redis 7** | Rate limiting, presence, unread counters, feed cache, idempotency keys, OTP (V2), pub/sub for WS. **Run a separate Redis from the queue (§3.1).** | Redis Cluster |
| **Object storage** | **AWS S3** + **CloudFront** CDN | Presigned direct upload (decoded design specifies this); S3 is origin, CloudFront is the delivery layer. | Multi-region |
| **Background jobs / async** | **BullMQ** (Redis-backed) | Notifications dispatch, feed fan-out, email/push, ATS scoring, media post-processing, **delayed jobs** (scheduled posts, event reminders). | Kafka / SQS+SNS at volume if true pub/sub decoupling is needed |
| **Auth** | **Passport.js + JWT** over the `identities` abstraction | Strategy pattern for providers; JWT strategy validates our first-party tokens. | + Apple, + GitHub, + email OTP |
| **Search** | Postgres FTS + `pg_trgm` (MVP) | Zero extra infra; covers posts/people/communities/jobs at MVP scale. | OpenSearch / Elasticsearch (indexer swap only) |
| **Realtime** | WebSocket (Socket.IO) | Bi-directional messaging + live notification push; REST polling fallback per spec. | Dedicated WS fleet + sticky routing via Redis (or Go tier) |
| **Push** | FCM + APNs | Mobile push for messages/notifications. | + web push |
| **Auth provider** | Google OIDC | Only MVP login method. | + Apple, + email OTP |
| **Observability** | Structured logs + OpenTelemetry traces + metrics | Trace a request across module + worker boundaries. | Add APM dashboards/alerting |

### 3.1 Critical implementation constraints

These are the non-obvious rules where the committed stack and this architecture interact. Each is a real footgun, not a style preference.

1. **BullMQ is a job queue, not a pub/sub event bus — supply the fan-out yourself.** The domain-event model in this doc (§2.2, §4.3, §17) is *publish once, N independent consumers react*. BullMQ is point-to-point ("run this job once"). Bridge the gap with a **dispatcher**: a producer enqueues one `domain-event` job; a thin dispatcher worker consumes it and re-enqueues into each interested consumer's queue (notifications, search-indexer, activity-log, analytics, ATS). This keeps producers decoupled from consumers on a single broker. The event envelope (§17) and the "side-effects-via-events" discipline are unchanged; only the transport is BullMQ instead of Redis Streams. **Use BullMQ delayed jobs** for the genuinely time-based work — scheduled-post promotion and event reminders — instead of a polling sweeper.

2. **Two Redis instances, not one.** BullMQ's Redis **must** be `maxmemory-policy noeviction` — under LRU eviction the queue silently drops jobs. The cache/presence/counter/rate-limit Redis **wants** an LRU `maxmemory` policy. These are incompatible on one instance. Run **(a) a `noeviction` Redis for BullMQ** and **(b) an LRU Redis for cache + presence + unread counters + idempotency + WS pub/sub**. This is the one infra split that is non-negotiable.

3. **Prisma covers ~90%; the concurrency and search paths drop to raw SQL.** Prisma stays the source of truth for schema/migrations and ordinary CRUD, but these paths use `$queryRaw`/`$executeRaw` and raw migration SQL: the **capacity-safe RSVP and role-cap guards** (`SELECT … FOR UPDATE` + advisory locks, §13.2/§12), **full-text search** (`tsvector`/`pg_trgm`, §4.5), and **table partitioning** (§5/hardening). This is expected and fine — budget for a handful of raw queries in the locking and search layers.

4. **Google sign-in on mobile is ID-token verification, not Passport's web-redirect strategy.** The native Google SDK on the client returns an ID token; the backend verifies it against Google's JWKS (`google-auth-library.verifyIdToken`, optionally wrapped as a custom Passport strategy). `passport-google-oauth20`'s browser-redirect flow does **not** match the mobile handshake. Passport's **JWT strategy** is used for validating our *own* first-party access tokens. **Refresh-token rotation + reuse-detection + denylist (§4.1) is custom code in Redis** — Passport validates a token, it does not manage rotation.

5. **Make Zod the single source via `nestjs-zod`.** Don't mix Zod with Nest's class-validator DTOs across modules. Define one Zod schema per request/response; `nestjs-zod`'s `ZodValidationPipe` enforces it at runtime and generates the OpenAPI entry from it. (The "share with the frontend" benefit only materializes once a Next.js web client exists; for a Flutter client it's moot, but Zod remains the server-side validator either way.)

6. **DB-host specifics (whichever managed Postgres is chosen).** All are plain Postgres to Prisma; the needed features (`pg_trgm`, FTS, partitioning, advisory locks, `FOR UPDATE`) work everywhere. The rules that differ:
   - **Connection pooling (applies to Supabase Supavisor and Neon's pooler):** Prisma needs **two URLs** — `DATABASE_URL` → the **transaction-mode pooler** (Supabase port `6543`, with `?pgbouncer=true`) for the app runtime, and `directUrl` → the **direct connection** (port `5432`) for `prisma migrate`. Skipping this yields "prepared statement already exists" errors under load and migration failures. With API + WS + worker fleets all opening connections, the pooler is required regardless.
   - **Supabase only:** **do not enable RLS.** Supabase docs assume clients hit Postgres directly via PostgREST; in this architecture *only NestJS touches Postgres* (one privileged role) and authorization lives in our guards/contextual-role checks. Connect as a role that bypasses RLS and ignore Supabase tutorials that assume direct-client access.
   - **All hosts:** **migrations flow through Prisma only** — never the Supabase dashboard editor or a host's own migration tool, or you get schema drift. Treat the host as a dumb database; all schema changes go through Prisma in CI.
   - **Default recommendation:** since blobs are already on AWS S3, **RDS/Aurora** keeps DB↔app traffic inside one VPC/private network (lower latency, one security boundary). Reach for **Neon** if database-branching-per-PR is attractive for previews. **Supabase** is fine as a Postgres-only host if the team prefers it — just apply the three rules above. The choice changes nothing else in this architecture.

---

## 4. Cross-cutting subsystems

> These are shared services consumed by every module. Build them first; the product modules are thin layers on top.

### 4.1 Identity, sessions & authorization

**Authentication (Google OIDC → first-party session).**

The decoded design shows OTP/password screens, but the README is explicit: **MVP is Google-only.** We model identity so providers are pluggable.

Flow:
1. Client runs native Google Sign-In, obtains a Google ID token.
2. Client sends the ID token to `POST /api/v1/auth/google`.
3. Backend **verifies** the token signature/audience against Google's JWKS (never trusts client claims).
4. Backend looks up `identities` by `(provider='google', provider_sub=<google sub>)`.
   - **Found →** load user, issue first-party session, route per onboarding flag.
   - **Not found →** create `users` + `identities` in one transaction, route to onboarding.
5. Backend issues a **first-party session**: short-lived **access JWT** (15 min) + long-lived **refresh token** (rotating, stored hashed). Web uses HttpOnly+Secure+SameSite cookies; mobile uses secure device storage.

**Why a first-party session rather than passing Google tokens around?** Decouples our session lifetime, revocation, and multi-device control from Google. Adding Apple/OTP later issues the *same* first-party session — zero downstream change.

**Sessions & devices.** Each login writes a row to `user_active_sessions` (`device_hardware_name`, `geographic_city`, `session_token_hash`, `last_active_at`). Powers Settings → *Active sessions* (list devices, revoke per device). Revocation = delete the session row + add refresh-token jti to a Redis denylist until expiry. Concurrent multi-device sessions are allowed (README).

**Authorization model.** Two distinct layers — do not conflate them:

- **Global role** on the user (`role_assignment`: `pending_onboarding`, `active`, `suspended`, `pending_deletion`). Drives the onboarding gateway and account-lifecycle blocks.
- **Contextual roles** scoped to a resource: `company_members(role)`, community roles (`admin`/`moderator`/`analyst`), conversation roles (group `admin`). Authorization for company/community/group actions checks the *contextual* role, never the global one.

**Onboarding gateway (middleware).** If `is_onboarding_complete = false` and the request targets a gated route (home, messages, etc.), return `403` with a redirect payload to the resume step. Mirrors the decoded design's pending-onboarding interception.

**Account lifecycle.**

| State | Trigger | Behavior |
|---|---|---|
| `pending_onboarding` | New user created | Gated to onboarding routes only |
| `active` | Onboarding complete | Full access |
| `suspended` | Moderation action | Login allowed but content hidden; posts from suspended users hidden in feeds |
| `pending_deletion` | User requests deletion | Login **blocked** with "scheduled for deletion" message; hard purge after 30-day grace (request-based per spec) |

**Tables:** `users`, `identities`, `user_active_sessions`.

```
users
  id (uuid pk) · primary_email (citext, unique lower) · first_name · last_name
  avatar_url · is_onboarding_complete (bool) · onboarding_step (int)
  account_status (enum) · created_at · updated_at · deleted_at (soft)

identities
  id (pk) · user_id (fk) · provider (enum: google|apple|email)
  provider_sub (text) · email · created_at
  UNIQUE (provider, provider_sub)

user_active_sessions
  id (pk) · user_id (fk) · device_hardware_name · geographic_city
  refresh_token_hash · session_token_jti · last_active_at · created_at
```

**Edge cases handled here:** OAuth cancelled (no-op, return to landing), Google token verification failure (`401`, retry), network failure (client retries; idempotent), login while `pending_deletion` (block), session expired (refresh flow → if refresh invalid, re-auth).

---

### 4.2 Media & file pipeline

Every avatar, cover image, post image, portfolio asset, event poster, company logo, chat attachment, and résumé flows through one pipeline. **Binary data never transits the application servers.**

Flow (presigned direct upload):
1. Client requests an upload slot: `POST /api/v1/media/presign` with `{ kind, content_type, byte_size }`.
2. Backend validates **type allow-list** and **size cap per kind** (see table), then returns a short-lived presigned `PUT` URL + a `media_id`.
3. Client `PUT`s bytes **directly to object storage**.
4. Client confirms: `POST /api/v1/media/{id}/complete`. Backend marks the asset `ready`, enqueues a post-processing event (virus scan, thumbnail/transcode, dimension extraction), and returns the CDN URL.
5. Owning module stores only the **resulting URL/`media_id`** on its row.

**Validation caps (from README edge cases):**

| Kind | Max size | Allowed formats |
|---|---|---|
| Avatar / profile picture | 5 MB | JPG, PNG, WebP |
| Cover image | 10 MB | JPG, PNG, WebP |
| Post media (image) | 50 MB | JPG, PNG, WebP |
| Event / company poster/banner | 10 MB | JPG, PNG, WebP |
| Chat image | 20 MB | JPG, PNG, WebP |
| Chat audio | 25 MB / 10 min | mp3, m4a, ogg |
| Chat document | 50 MB | PDF, DOC, DOCX, … |
| Résumé | 10 MB | PDF, DOC, DOCX |

Server **re-validates** content-type and size on `complete` (clients lie). Large images are compressed; oversize beyond cap is rejected with the spec's exact messages.

**Default avatars / avatar picker.** The onboarding "pick an avatar" set and the "default avatar if skipped" are served as a fixed catalog of CDN URLs — selecting one just stores the URL, no upload.

**Table:** `media_assets` (`id`, `owner_user_id`, `kind`, `storage_key`, `cdn_url`, `content_type`, `byte_size`, `status: pending|ready|failed`, `width`, `height`, `created_at`).

---

### 4.3 Notification fan-out subsystem

This is the highest-leverage cross-cutting system. **No module ever writes a notification synchronously.** Modules emit domain events; the notification worker decides whether/what to write.

```
Action occurs (like, comment, connect, RSVP, status change, mention, new event …)
        │  emit domain event {type, actor, target, entity refs}
        ▼
   Event bus  ──►  Notification worker pool
                        │ 1. Load recipient(s) notification preferences
                        │ 2. Apply preference filters (muted? category off?)
                        │ 3. AGGREGATION CHECK (see below)
                        │ 4. Write notifications row (or update existing)
                        │ 5. Push real-time event to recipient's WS channel
                        │ 6. Enqueue mobile push (FCM/APNs) if eligible
                        ▼
                  notifications table + Redis unread counters
```

**Time-windowed aggregation (viral protection).** Before inserting, the worker looks for an existing **unread** notification of the same `(recipient, type, entity)` within a window. If found, it appends the new actor and rewrites the display string (`"Rajeev Kumar and 4,800 others liked your post"`) instead of inserting a new row. This caps write amplification on viral content (decoded design + README muting-flood case).

**Categories** (README): `Activities`, `Connections`, `Events`, `Mentions` — plus an `All` view. Each notification carries a `category` for tab filtering; **unread counts are maintained per category** in a Redis hash (`unread:{user_id}` → `{all, activities, connections, events, mentions}`), so the badge and tab counts never run `COUNT(*)` scans.

**Date filtering** (README presets: Today, Yesterday, Last 7/30 Days, This Month, Last Month, Custom Range) is a query-time `created_at` filter on the notifications read API.

**Delivery channels:** (1) in-app feed (the row), (2) real-time WS push for the badge/toast, (3) mobile push if the recipient is offline and the category is enabled.

**Tables:** `notifications`, `user_notification_settings`.

```
notifications
  id (pk) · recipient_id (fk) · category (enum) · notif_type (enum)
  actor_id (fk, nullable for system) · template_display_text
  entity_type · entity_id · aggregated_actor_ids (jsonb)
  aggregate_count (int) · is_read (bool) · created_at
  INDEX (recipient_id, is_read, created_at)

user_notification_settings
  user_id (pk/fk) · all_enabled (bool)
  new_followers · new_connections · mentions · messages · events  (bools)
```

---

### 4.4 Real-time gateway (WebSocket)

Powers **messaging** (primary) and **live notification/badge push** (secondary). Stateless WS nodes; all routing state in Redis.

- **Connection:** client opens WS with its access JWT; node authenticates, registers `presence:{user_id} → {node_id, connections}` in Redis and subscribes the socket to the user's channels (their `user:{id}` channel + each active `conversation:{id}` they participate in + their `community:{id}` chat channels).
- **Routing across nodes:** when node A must deliver to a user connected on node B, it publishes to a Redis pub/sub channel that B is subscribed to. No node-to-node coupling.
- **Presence / last seen:** heartbeat refreshes a TTL key; expiry ⇒ offline + `last_active_at` stamp. "Online status visible (can be hidden)" is a per-user privacy flag respected at read time.
- **Typing indicators:** ephemeral pub/sub only, never persisted; suppressed for offline users (edge case).
- **Reliability:** every outbound message carries a server `message_id`; client tracks `last_processed_id`. On reconnect the client calls `GET /api/v1/messages/sync?since_id=` (REST fallback) to backfill gaps — exactly the decoded design's disconnection-recovery contract. A `client_generated_nonce` on each outbound message dedupes retries.

The message **payload schema** and persistence live in the Messaging module (Part II); this section owns the *transport*.

---

### 4.5 Search subsystem

Unified search backs both the **global header search** (README Home §10: All / Posts / People / Communities / Blogs, + Podcast V2) and entity-scoped searches (jobs, conversations, events, community member pickers).

- **MVP:** Postgres full-text (`tsvector` columns + GIN indexes) for posts/articles/communities/events, and `pg_trgm` for name/username/company prefix matching. Good enough at MVP scale, zero extra infra.
- **Contract:** modules emit `entity.created/updated/deleted` events; an indexer keeps search projections current. When we swap in OpenSearch for V2, **only the indexer changes** — the event contract and query API are stable.
- **Recent searches** are stored per user (`user_recent_searches`, capped, with "Clear all"). Empty-state and no-results messages follow the README copy.

---

### 4.6 Feed & ranking subsystem

The home feed (README Home) is a personalized, paginated stream. The decoded design prescribes the performance pattern; we adopt it:

- **Cursor pagination** (`limit`, `cursor_timestamp`) — never offset pagination — to keep feed reads O(page) and avoid layout shift on insert.
- **Denormalized counters.** `like_count`, `comment_count`, `repost_count`, `share_count` live **on the post row** as cache columns. Reactions/comments update them via async workers off the event bus; reads never aggregate child tables.
- **Visibility filtering at query time.** `everyone` posts are globally visible; `connections` posts are visible only to accepted connections of the author (and the author). Suspended-author posts are excluded.
- **Personalization (MVP):** ranked by a blend of recency + author affinity (connections/follows) + topic match (the onboarding interests). Kept simple and explainable for V1; the event stream is in place to train richer ranking later.
- **Offline:** client caches the last feed page and shows it with a "Showing cached posts" banner, syncing on reconnect (README).

---

### 4.7 Rate limiting, idempotency & abuse control

Shared middleware applied at the gateway, configured per route class:

- **Rate limiting** — Redis sliding-window counters. Auth/OTP-style endpoints are strict (the decoded design's 5-attempts/15-min → `429` + temporary Redis block key). Messaging has a per-user send rate limit ("Slow down…"). Reaction/save/apply endpoints are **debounced** client-side *and* protected server-side.
- **Idempotency** — mutating POSTs accept an `Idempotency-Key`; the key + response are cached in Redis for a short window so retries (network failures, duplicate taps, duplicate post/apply submissions) don't double-write. This is the backbone of every "prevent duplicate" edge case (duplicate connection request, duplicate apply, duplicate join, duplicate post).
- **Soft moderation hooks** — report endpoints across posts/comments/communities/events/jobs/profiles write to a shared `reports` table consumed by moderation panels (community Moderator panel in Part II).

---

## 5. Data-model strategy

Conventions every module table obeys (so the schema reads consistently and migrations are predictable):

| Convention | Rule |
|---|---|
| **Primary keys** | UUID v7 (time-sortable) — friendly to cursor pagination and distributed generation. |
| **Timestamps** | `created_at`, `updated_at` on every table; `TIMESTAMPTZ`, UTC stored, rendered in the user's local timezone (events explicitly require this). |
| **Soft delete** | `deleted_at` nullable. "Delete" is soft except where the spec says *permanent* (account hard-purge after 30 days; hard-delete is a Prohibited action for the assistant but a legitimate backend job). Cascades (delete post → cascade comments) are modeled as soft-cascade. |
| **Module ownership** | Each table is owned by exactly one module. Cross-module reads go through that module's service interface, not raw joins. |
| **Polymorphic payloads** | Role-specific onboarding data, block-editor content metadata, and notification entity refs use `JSONB` with a discriminator column. |
| **Enums** | Native Postgres enums for closed sets (statuses, roles, types) to push invariants into the DB. |
| **Counters** | Denormalized counter columns are updated by workers, with a periodic reconciliation job to correct drift. |
| **Constraints** | Push invariants to the DB: unique `(provider, provider_sub)`; `user_id <> connection_id`; unique composite on connections; capacity checks; role-count caps. |

### 5.1 Domain-level entity map (high level)

```
                 ┌──────────┐        ┌─────────────────┐
                 │  users   │───1:N──│   identities    │
                 └────┬─────┘        └─────────────────┘
       1:1 role detail│        ┌──────────────────────────────┐
   ┌──────────────────┼────────┤ student/founder/professional/ │
   │                  │        │ freelancer _profiles (JSONB)   │
   │                  │        └──────────────────────────────┘
   │        ┌─────────┼─────────┬───────────────┬──────────────┐
   │        ▼         ▼         ▼               ▼              ▼
   │   user_topics  user_     user_         user_          (Part II:)
   │  (interests)  experiences educations   connections     posts, blogs,
   │                                       (graph + state)   portfolios,
   ▼                                                         conversations,
 community_members ──► communities ──► community roles       messages,
 company_members  ──► companies   ──► jobs ──► applications   events, …
 event_attendees  ──► events
 notifications ◄── (events from every module)
```

Module-specific schemas are defined in each module section (Part I covers Identity, Onboarding, Profile/Connections, Notifications; Part II covers the rest).

---

## 6. Module — Identity & Authentication

*(Cross-cutting internals are in §4.1; this section frames it as a product module for completeness.)*

**Responsibilities:** Google OIDC sign-in, first-party session issuance & refresh, multi-device session management, account lifecycle gating.

**APIs:**
- `POST /api/v1/auth/google` — verify Google ID token; create-or-login; returns session + routing decision (`onboarding` | `home`).
- `POST /api/v1/auth/refresh` — rotate refresh token, issue new access token.
- `POST /api/v1/auth/logout` — revoke current session (delete row + denylist jti).
- `GET /api/v1/auth/sessions` — list active devices (Settings → Security).
- `DELETE /api/v1/auth/sessions/{id}` — revoke a device.

**Routing decision table** (README post-auth):

| Condition | Route |
|---|---|
| Identity just created | Onboarding |
| Identity exists, onboarding complete | Home |
| Identity exists, `is_onboarding_complete = false` | Onboarding (resume at `onboarding_step`) |
| `account_status = pending_deletion` | Block + message |

**Events emitted:** `user.created`, `user.logged_in`, `session.revoked`.

**Key flow — first sign-in:**
```
Client Google Sign-In → POST /auth/google (ID token)
  → verify against Google JWKS
  → identities lookup miss
  → TXN: insert users(account_status=pending_onboarding) + identities
  → issue access+refresh
  → emit user.created
  → respond { route: "onboarding", session }
```

**Edge cases:** see §4.1 lifecycle + OAuth table. All transient failures are safe to retry because create-or-login is idempotent on `(provider, provider_sub)`.

**V2 seams:** add `apple` and `email` providers (the decoded OTP screens implement the `email` provider — OTP delivery reuses the notification/email worker; rate-limit + 5-min expiry contract already specified in §4.7).

---

## 7. Module — Onboarding

**Responsibilities:** Walk a new user through a resumable, role-specific setup wizard; persist progress step-by-step; seed interests and community memberships; flip `is_onboarding_complete` at the end.

### 7.1 Flow (README) and its state machine

```
[Start: name] → [Profile picture] → [Role select: ONE of 4]
      │                                   │
      │              ┌────────────────────┼────────────────────┐
      ▼              ▼            ▼                 ▼            ▼
   first_name    Student       Founder      Working Prof.   Freelancer
   (required)    details       details        details        details
   last_name     (skippable)   (skippable*)  (skippable*)   (skippable*)
                     │              │             │              │
                     └──────────────┴──────┬──────┴──────────────┘
                                           ▼
                                  [Interests: ≥3 or skip]
                                           │
                        Student path ──────┤ (skip/continue → Home)
                        other roles ───────┤
                                           ▼
                                  [Join Communities] (no skip; Continue)
                                           ▼
                                  [You're all set] → Home
                                  is_onboarding_complete = true
```

\* Each role form has a **minimum required field** to enable Continue (Founder: startup name; Professional: job title; Freelancer: primary skill; Student college variant: if College entered, then Field/Year/Degree required). Skip is always available on role-detail and interests steps. Name step: first name required, letters-only, ≤50 chars each.

> **Subtle routing rule from the spec:** the **Student** path goes interests → Home, while **Founder/Professional/Freelancer** go interests → **Join Communities** → Home. The state machine encodes this branch; don't hardcode a single linear path.

### 7.2 Resumability

Each step commits its data and advances `users.onboarding_step` (INT). On re-login with `is_onboarding_complete=false`, the gateway routes to the step indicated by `onboarding_step` with previously entered data preserved (README "App closed/crashed during onboarding → resume + restore progress"). This makes the wizard crash-safe and network-fault-tolerant without client-side persistence.

### 7.3 Data model

Polymorphic role detail — one canonical pattern: a single `role_profiles` table discriminated by `role`, with role-specific fields in `JSONB`, **plus** typed columns for anything queried/filtered (so jobs/feed personalization can filter without JSON gymnastics). Alternatively, four typed tables (`student_profiles`, etc.) as the decoded design names them. This document recommends the **single discriminated table** for fewer migrations; both are acceptable.

```
role_profiles
  id (pk) · user_id (fk) · role (enum: student|founder|professional|freelancer)
  data (jsonb)        -- full role-specific payload
  -- promoted/queryable columns (examples):
  industry · stage · experience_level · primary_skill
  created_at · updated_at
  UNIQUE (user_id, role)        -- one per role; V1 enforces one role total in UI

user_topics            -- interests
  user_id (fk) · topic_name (text)
  PRIMARY KEY (user_id, topic_name)
  -- bulk insert ON CONFLICT DO NOTHING (decoded design)

-- community seeding writes to community_members (Communities module)
```

**Role-specific payload shapes** (validated server-side against the README option lists):
- **Student:** `edu_level` (Graduate/Undergraduate/High School), college/university, field_of_study, start/end or "currently studying", degree, optional college_email; or high-school variant (school, class, location).
- **Founder:** startup_name (req), one-line description, industry (9 opts), stage (8 opts), team_size (1/10+/50+/100+), funding_stage (10 opts), optional website.
- **Professional:** job_title (req), company, industry, location, experience_level (6 opts), employment_type (4 opts), career_goals (multi, 5 opts).
- **Freelancer:** primary_skill (req), category (10 opts), freelance_type (5 opts), min/max rate, optional portfolio URL, location, current_status (3 opts), project_preferences (multi, 3 opts).

### 7.4 APIs

- `PUT /api/v1/onboarding/profile-base` — names + avatar (`media_id` or picked-avatar URL).
- `POST /api/v1/onboarding/role` — selected role + role payload (upsert into `role_profiles`).
- `POST /api/v1/onboarding/interests` — bulk topic insert (≥3 unless skipped).
- `POST /api/v1/onboarding/communities` — join selected communities.
- `POST /api/v1/onboarding/complete` — set `is_onboarding_complete=true`, route to Home.

Each call advances `onboarding_step` in the same transaction.

### 7.5 Edge-case handling (mapped from README)

| Case | Handling |
|---|---|
| First name empty / invalid chars / >50 | Block + field-level message; letters-only regex, length cap |
| Avatar >5MB / wrong format / upload fail | Media pipeline caps (§4.2); allow skip → default avatar |
| No role selected | Block proceed |
| Multiple roles tapped | UI enforces single-select (schema allows many for V2) |
| Role min-field missing | Block Continue but allow Skip |
| Student finish year ≤ start year | Validation error |
| Founder invalid URL / Freelancer min>max or negative rate | Validation errors |
| Interests <3 (and not skipped) | Block Continue |
| Duplicate community join | Idempotent; show joined state |
| Network/app-close/crash | Resume from `onboarding_step`, data preserved |
| Skip all optional | Allowed → completion with name-only minimum |

**Events emitted:** `onboarding.step_completed`, `onboarding.completed`, `user.topics_set`, `community.joined`.

---

## 8. Module — Profile & Connections

**Responsibilities:** Owns the public/private profile surface, the four profile tabs, profile editing (experience/education/skills/socials), the **connection graph** with its state machine, blocking, and the (extensive) Settings surface.

### 8.1 Profile read surface

A profile (README): cover image, badges (verification — *to be ideated*; medal — campus reps; crown — Hatch Pro), avatar, full name, headline (≤100), location, connection count, edit/settings entry, and four tabs:

| Tab | Content | Backing data |
|---|---|---|
| **Activities** | Chronological activity log (events attending/saved, posts liked/shared/commented, communities joined, discussions started, live sessions) | `activity_log` projection (event-sourced) |
| **About** | About-me (≤1500), Experience list, Education list, Skills (tags), Social links | `users`, `user_experiences`, `user_educations`, `user_skills`, `user_social_links` |
| **Work** | Portfolio/Work items with links (figma/github/website), collaborators, tags, media, engagement metrics, "Add Work" | Portfolio module (Part II) |
| **Posts** | User's own posts + up to 3 **Highlights** + "View All" | Content module (Part II) |

The **Activities tab** is best served by an **activity-log projection**: every relevant domain event (`post.liked`, `event.rsvp`, `community.joined`, …) is appended to a per-user `activity_log` table by a worker. This keeps the tab a single cheap indexed read instead of a cross-module fan-in query. (Mirrors the decoded design's `timeline-activities` endpoint shape.)

```
GET /api/v1/profiles/:username/timeline-activities
→ { activities_log: [ { activity_id, timestamp, activity_type,
                         display_string, entity_reference_id } ] }
```

### 8.2 Data model

```
users                         -- (shared with Identity; profile fields here)
  ... headline · pronouns · location · about_me · cover_image_url
  is_hatch_pro (bool) · is_campus_rep (bool) · is_verified (bool)
  show_online_status (bool)

user_experiences
  id · user_id · job_title (req) · company · employment_type (enum)
  start_date · end_date · is_current (bool) · location
  work_mode (enum: onsite|hybrid|remote) · description (<=1000)

user_educations
  id · user_id · institution · degree · course · start_date · end_date
  is_current · description (<=1000)

user_skills            (user_id, skill)  -- max 50
user_social_links      (user_id, platform enum, url)  -- max 10; platform unique per user

user_connections       -- the graph
  id · user_id · connection_id · state (enum: pending|accepted|blocked)
  requested_by · created_at · updated_at
  CHECK (user_id <> connection_id)
  UNIQUE (least(user_id,connection_id), greatest(user_id,connection_id))

activity_log
  id · user_id · activity_type · entity_type · entity_id
  display_string · created_at
  INDEX (user_id, created_at DESC)
```

### 8.3 Connection state machine

```
        ┌─────────────┐  send request   ┌─────────┐  accept   ┌──────────┐
        │ Not Connected├───────────────►│ Pending ├──────────►│ Accepted │
        └──────┬──────┘                 └────┬────┘           └────┬─────┘
               │ block                       │ withdraw/decline    │ remove
               ▼                             ▼                     ▼
          ┌─────────┐ ◄───────────── (any state) ────────► Not Connected
          │ Blocked │  unblock → Not Connected
          └─────────┘
```

**Bidirectional query** (decoded design) — a relationship exists in either direction:
```sql
SELECT * FROM user_connections
WHERE (user_id = $1 AND connection_id = $2)
   OR (user_id = $2 AND connection_id = $1);
```
The normalized-pair unique index `(least, greatest)` plus `CHECK (user_id <> connection_id)` enforce *no self-connect* and *no duplicate request* at the DB level — every README "connect to self / duplicate request / connect to blocked" case is a constraint rejection, not application logic.

**Connect entry points are everywhere** (post author "+", comment author, hiring contact, People tab cards) — they all funnel into `POST /api/v1/connections`. The "+ disappears after request sent" UI state reads from connection state.

### 8.4 Settings surface

The README enumerates a large Settings tree. Architecturally these are mostly thin CRUD over user-scoped tables, with three that touch cross-cutting systems:

| Settings area | Backing |
|---|---|
| Profile/role/interests editing | Profile + Onboarding tables (role change allowed post-onboarding) |
| Communities & Feed personalization (journey/interests tags, feed toggles) | `user_topics` + `user_notification_settings` + feed personalization inputs |
| Security & Access (linked Google account, active sessions, revoke) | Identity (`identities`, `user_active_sessions`) |
| Billing & Payments (plan, payment method, invoices) | **Billing (V2-ish)** — *see note* |
| Data & Legal (export, delete account request, policies) | Account lifecycle (§4.1) + async export job |

> **Decision flag — Billing:** The README lists Billing/Payments/Subscriptions ("Hatch Pro"). Payment handling (entering card data, executing charges) is sensitive and out of scope to build casually; integrate a PCI-compliant processor (e.g., a hosted checkout) and never store raw card data. Treat as a **V2 module** with only the *plan display* surfaced in MVP. Flagged for product decision.

Settings behavior (README): each page has back (top-left) + Update (top-right); changes apply only on explicit Update; user stays on the page after Update.

### 8.5 Edge cases (mapped)

Field caps (name ≤50, headline ≤100, about ≤1500, exp/edu desc ≤1000, skills ≤50, socials ≤10, portfolio ≤20, experience ≤50, education ≤20), date validations (end>start, no future start), invalid social URL, linked-social-already-used (unique constraint on social identity), block/unblock states, remove-connection confirm, delete-account 30-day grace, highlight ≤3, network-failure local save. All map to either DB constraints, validation middleware, or the idempotency/lifecycle systems already defined.

**Events emitted:** `connection.requested`, `connection.accepted`, `connection.removed`, `user.blocked`, `profile.updated`, `experience.added`, plus activity-log appends.

---

## 9. Module — Notifications

*(Subsystem internals in §4.3; product framing here.)*

**Responsibilities:** Present the notification feed with category and date filtering; maintain read state; surface unread badges.

**Read APIs:**
- `GET /api/v1/notifications?category=&date_preset=&cursor=` — paginated feed; `is_read=FALSE` index keeps unread queries fast.
- `PUT /api/v1/notifications/mark-read` — `{ notification_ids: [...] }` batch mark; decrements Redis counters.

**UI behavior (README):** tapping the bell hides bottom nav; rows show actor, action, place (e.g., a community), snippet, timestamp; unread highlighted blue; per-category badge counts; calendar icon opens the date-filter bottom sheet with presets + custom range.

**Write path:** never synchronous — see §4.3 fan-out, aggregation, and preference filtering.

**Notification types** (derived from README categories): Activities (post like/comment/reply, trending), Connections (request sent/accepted), Events (RSVP/reminder/update/new event), Mentions (post/comment mentions).

**Post-notification navigation:** each row carries `entity_type` + `entity_id` (+ `action_metadata_payload.target_route` in the decoded design) so tapping deep-links to the post/event/profile/community.

**Edge cases:** notification for deleted entity (resolve at render → drop or show "no longer available"), preference-disabled category (worker filters before write), viral flood (aggregation), muted source (suppressed).

---

## Part I — closing notes

What Part I delivered: the **spine** — architecture style, tech decisions, the seven cross-cutting subsystems that every feature reuses, the data-model conventions, and the four foundation modules (Identity, Onboarding, Profile/Connections, Notifications) that constitute the README's **Phase 1: Core Infrastructure**.

**Part II will cover (Phase 2 + Phase 3):**
- **Content & Feed** — post types, the Markdown blog editor, the block-based Portfolio/Work editor, reactions, threaded comments, reposts, drafts, scheduling, reporting, search, media viewer.
- **Messaging** — DM / group / community chat, content types, the WebSocket message contract, read receipts, pin/mute, delete-for-everyone window, search.
- **Communities** — feed/events/about, the Admin/Moderator/Analyst panel trio, role caps, posting/visibility access, invites, analytics.
- **Events** — discover/my-events, filters, RSVP/withdraw, capacity, lifecycle states, edit/cancel.
- **Jobs & Work** — job discovery, preferences, apply, save, the ATS application-status pipeline, hiring signals.
- **Company** — creation, profile tabs, follow, the company admin panel, job panel, applicants/applicant-detail, interviews, share.
- **Consolidated API catalog, domain-event catalog, deployment topology, the phased implementation roadmap, and the full non-functional/observability/security appendix.**


---
---

# Part II — Domain modules, catalogs & operations

> Builds on Part I. Every module here is a product layer over the cross-cutting subsystems (§4) and obeys the data-model conventions (§5). Modules are grouped by the README's implementation phases: **Phase 2 (Social Engagement)** = Content/Feed, Messaging, Communities; **Phase 3 (Enterprise & Operations)** = Events, Jobs, Company. (Events sits across 2/3; treated here.)

---

## 10. Module — Content & Feed

**Responsibilities:** Owns posts of all types, the two creation editors (Markdown blog + block-based portfolio), reactions, threaded comments, reposts, saves, shares, drafts, scheduling, post-level reporting/muting, and the home feed read surface (feed *infrastructure* is §4.6).

### 10.1 The post as a polymorphic entity

The README's "+ Add New" FAB creates one of several artifacts, but they all surface as **cards in feeds**. Architecturally there is a `posts` table that is *polymorphic over `post_type`*, with type-specific bodies in satellite tables. This lets one feed query, one reaction/comment/repost system, and one visibility model serve every type.

| `post_type` | Body lives in | MVP |
|---|---|---|
| `text` | `posts.content_text` | ✅ |
| `media` | `posts` + `post_media[]` (images only V1) | ✅ |
| `article` (blog) | `blogs` (Markdown `TEXT`) | ✅ |
| `work` (portfolio) | `portfolios` + `portfolio_blocks[]` | ✅ |
| `event` | `events` (standalone entity, surfaced as a card) | ✅ |
| `short_video` / `product` / `podcast` | satellite tables | V2 (UI hidden) |

```
posts
  id · author_id · post_type (enum) · content_text (nullable)
  visibility (enum: everyone|connections) · community_id (nullable)
  location (nullable) · status (enum: published|draft|scheduled)
  scheduled_for (nullable) · is_repost_of (nullable fk)
  like_count · comment_count · repost_count · share_count   -- denormalized
  created_at · edited_at · deleted_at
  INDEX (visibility, created_at DESC), INDEX (author_id, created_at DESC),
  INDEX (community_id, created_at DESC)

post_media        id · post_id · media_id · ordinal     -- carousel order
post_tags         post_id · tag        (max 10 per post)

reactions
  id · post_id · user_id · reaction_type (enum: like|celebrate|support|love|insightful|funny)
  created_at · UNIQUE (post_id, user_id)   -- one reaction per user; change = update

comments
  id · post_id · author_id · parent_comment_id (nullable; max depth 3)
  content_text (<=1000) · like_count · created_at · deleted_at

comment_reactions  (comment_id, user_id)  -- comments can be liked
post_saves         (post_id, user_id)      -- bookmarks
reposts            (post_id, user_id, created_at)
```

> **Reaction model note:** the README allows 6 reaction types but one active reaction per user per post (change/remove). The `UNIQUE (post_id, user_id)` constraint + upsert handles "change reaction or remove it" cleanly; rapid taps are debounced (client) and last-write-wins (server).

> **Comment depth:** "max 3 levels deep — reply to the comment instead." Enforced by walking `parent_comment_id` depth on insert; beyond 3 the API rejects with the spec message.

### 10.2 The two editors (architecturally different on purpose)

The README is emphatic about a distinction the decoded design blurred:

- **Blog/Article editor = Markdown.** *"Markdown-based editor (not block-based, not Notion-style)… Content stored as a plain Markdown string (TEXT column) — no JSON blocks."* So `blogs.content_md TEXT` + one `cover_image media_id`. Toolbar (H1-3, bold, italic, lists, blockquote, fenced code, links) is a client-side Markdown helper; the server stores and renders Markdown. Preview renders client-side.

- **Portfolio/Work editor = block-based.** This *is* the structured block editor (the decoded design's `blog_blocks` actually maps here). A portfolio is a sequence of ordered blocks: headings, paragraph, lists, divider, tags, link, mention, button, cover/image, code snippet, file upload, and embeds (GitHub/Figma/YouTube). Each block is a row with an `ordinal`.

```
blogs
  post_id (pk/fk) · title · description · content_md (TEXT) · cover_media_id

portfolios
  post_id (pk/fk) · title (<=50) · short_description (<=100)
  work_type (enum: case_study|research|code|marketing|other)
  start_date · end_date · is_current · self_project (bool)
  visibility (everyone|connections|only_me) · cover_media_id
  project_id (nullable fk)         -- linked/created project
  github_url · figma_url · youtube_url

portfolio_blocks
  id · portfolio_id · ordinal (int) · block_type (enum)
  content_text (nullable) · media_id (nullable) · meta (jsonb)  -- e.g. code language
  -- atomic re-write on save (decoded design): clear + batch insert by ordinal

projects              -- reusable, can be linked across portfolio items
  id · owner_id · title · logo_media_id
  category (enum: open_source|academic|company|startup|other)
portfolio_contributors (portfolio_id, user_id)   -- collaborator chips
```

**Ordering-conflict handling (decoded design):** on save, within a transaction, **clear existing blocks for that `portfolio_id` and batch-insert** the full ordered set by `ordinal`. This makes out-of-order/racey submissions deterministic — last full save wins, no partial interleaving.

### 10.3 Creation, drafts, scheduling

The New-Post flow (README §5) ends in a publish sheet: choose visibility (everyone/connections) + optional "post to community" (single community V1) + **save as draft** + **schedule (24h)**.

- **Draft:** `status=draft`, excluded from feeds, visible only to author. The "discard or save as draft?" interstitial on exit hits the draft endpoint.
- **Scheduled:** `status=scheduled`, `scheduled_for` set; a worker promotes it to `published` at the time (event-bus delayed message / periodic sweep). On publish it emits `post.published` → feed cache + notifications + activity log.

### 10.4 APIs (representative)

- `POST /api/v1/posts` — create (text/media); body includes visibility, optional `community_id`, tags, `media_ids[]`, draft/schedule flags. Idempotency-Key required.
- `POST /api/v1/blogs` / `POST /api/v1/portfolios` — create article / portfolio (block array for the latter).
- `GET /api/v1/feed/home?limit=&cursor=` — cursor-paginated personalized feed (§4.6).
- `POST /api/v1/posts/{id}/react` — upsert reaction (`{type}`); `DELETE` to remove.
- `POST /api/v1/posts/{id}/comments` — add comment/reply (depth-checked).
- `POST /api/v1/posts/{id}/repost` · `POST /api/v1/posts/{id}/save` (toggle).
- `POST /api/v1/posts/{id}/report` · `POST /api/v1/posts/{id}/mute-author`.
- `PATCH /api/v1/posts/{id}` — edit (allowed within **4 hours** per README; after that, blocked).
- `DELETE /api/v1/posts/{id}` — soft-delete + cascade-soft comments (author only).

### 10.5 Search & media viewer

Global header search (All/Posts/People/Communities/Blogs; Podcast V2) is served by §4.5; recent searches saved with "Clear all." The full-screen media viewer (swipe carousel, pinch-zoom) is a pure client feature over `post_media` ordering.

### 10.6 Edge cases (mapped, high-signal subset)

Empty feed state; block publish with no text+no media; media caps (50MB, formats) via §4.2; post ≤10,000 chars; offline → save draft; post-to-deleted-community error; comment/reply on deleted entity; edit-after-4h block; report-own-post warning; mixed image/video carousel disallowed; tag limit 10; comment limit 1,000; nested-reply limit 3; save toggle; suspended-author posts hidden; duplicate submission prevented via Idempotency-Key. All resolve to validation, the media pipeline, soft-delete semantics, or idempotency.

**Events emitted:** `post.published`, `post.liked`, `post.commented`, `post.reposted`, `post.reported`, `comment.added`, `post.deleted`, `mention.created` (for @-mentions → notifications). Consumed by: feed cache, notifications, activity log, search indexer.

---

## 11. Module — Messaging

**Responsibilities:** 1:1 DMs, group chats (≤100), community chats; message persistence and content types; pin/mute/search; read receipts; delete semantics. Transport is the §4.4 real-time gateway.

### 11.1 Unified conversation model

One model spans all three chat types (README "Conversation Types"):

```
conversations
  id · type (enum: direct|group|community) · title (group/community)
  avatar_media_id · community_id (nullable; for community chats)
  created_by · send_permission (enum: everyone|admins)  -- group/community
  add_permission (enum: everyone|admins)
  created_at · deleted_at

conversation_participants
  conversation_id · user_id · role (enum: member|admin)
  is_muted · is_pinned · joined_at · last_read_message_id
  notif_level (enum: all|mentions)   -- group/community
  PRIMARY KEY (conversation_id, user_id)

messages
  id · conversation_id · sender_id
  content_type (enum: text|image|audio|document|location)
  content_body (text, <=5000 for text) · attachment_media_id (nullable)
  location_lat · location_lng (nullable)
  client_nonce (dedupe) · reply_to_message_id (nullable)
  created_at · deleted_at · deleted_scope (enum: none|self|everyone)
  INDEX (conversation_id, created_at)
```

### 11.2 Real-time message contract (decoded design, adopted verbatim in shape)

Outbound frame:
```json
{
  "event_type": "NEW_MESSAGE_SUBMIT",
  "payload": {
    "conversation_id": "…",
    "sender_id": "…",
    "message_type": "text",
    "content_body": "…",
    "attachment_resource_url": null,
    "client_generated_nonce": "clk-msg-…"
  }
}
```
Server validates → persists → assigns `message_id` → fans out to participant channels via Redis pub/sub (§4.4) → updates unread counters → enqueues push for offline participants. `client_generated_nonce` dedupes retries; reconnect backfills via `GET /messages/sync?since_id=`.

### 11.3 Unread counters & read receipts

Unread counts use a **Redis hash per user** keyed by conversation, incremented on inbound and reset on read — never a `COUNT(*)` per inbox load (decoded design). Read receipts: per-participant `last_read_message_id`; the sender computes Sent/Delivered/Read (DM) or "Read by N" (group) from participants' read pointers. Read receipts can be disabled (then only "Delivered" shows).

### 11.4 Roles, permissions, lifecycle

- **Group:** creator = admin; admin-only actions (rename, icon, remove members, set permissions) enforced via participant `role`. Group auto-deletes when no members remain.
- **Community chat:** participants derived from community membership; community admins moderate; **leaving the community removes chat access**; deleting the community deletes the chat.
- **Pin limit 5** (Redis/flag); **mute** suppresses notifications but still badges.

### 11.5 APIs

- `GET /api/v1/conversations` — inbox (sorted by recent; pinned first).
- `POST /api/v1/conversations` — start DM / create group (members, name).
- `GET /api/v1/conversations/{id}/messages?before=` — paginated history (oldest-at-top render).
- `POST /api/v1/conversations/{id}/messages` — send (also flows via WS; REST is the fallback/first-send path).
- `POST /api/v1/messages/{id}/forward` · `DELETE /api/v1/messages/{id}?scope=self|everyone`.
- `PATCH /api/v1/conversations/{id}/participants/me` — mute/pin/notif-level.
- `GET /api/v1/messages/sync?since_id=` — reconnect backfill.

### 11.6 Edge cases (mapped)

Message to/from blocked user blocked; empty/whitespace-only blocked; text ≤5000; per-type file caps (§4.2); offline → queue+retry ("sent when online"); recipient deleted → block; self-conversation blocked; forward-to-blocked blocked; audio >10min auto-stop; rapid messages rate-limited; link preview generated; muted shows badge no alert; pin >5 restricted; **delete-for-everyone within 1 hour**, else delete-for-self; typing indicator hidden for offline. These map to block/permission checks, §4.2 caps, §4.4 reliability, and §4.7 rate-limiting.

**Events emitted:** `message.sent`, `conversation.created`, `message.deleted`. Consumed by: notifications (new-message push if enabled), activity log (community discussions started).

---

## 12. Module — Communities

**Responsibilities:** Community spaces (feed + events + about), creation, membership/invites, the **role-based panel trio (Admin / Moderator / Analyst)**, posting/visibility access control, moderation, and analytics.

### 12.1 Data model

```
communities
  id · name (<=120) · description (<=1500) · profile_media_id · cover_media_id
  visibility (enum: public|private)
  posting_access (enum: everyone|approved|admins)
  events_enabled (bool) · event_access (enum) · discussions_enabled (bool)
  discussion_access (enum) · created_by · member_count (denorm) · deleted_at

community_tags          (community_id, tag)
community_guidelines    (community_id, ordinal, text)

community_members
  community_id · user_id · role (enum: member|admin|moderator|analyst)
  status (enum: active|banned) · joined_at
  PRIMARY KEY (community_id, user_id)

community_invites
  id · community_id · inviter_id · invitee_id · status (pending|accepted|declined)
```

**Role caps (README, DB-enforced):** ≤5 admins, ≤15 moderators, ≤25 analysts per community; **≥1 admin always** (block removing last admin; admin must transfer/demote before leaving). Enforced with a guarded transaction (count check + advisory lock) since these are cross-row invariants.

### 12.2 Posting & visibility access

`posting_access` (everyone / approved members / admins) is checked on every community post create; `visibility` (public/private) gates discovery and join flow (private = invite/approval only). Both are admin-editable (pen icons in About).

### 12.3 The panel trio (role-gated)

Access is hierarchical: **Admin ⊃ Moderator ⊃ Analyst**.

| Panel | Who | Capabilities |
|---|---|---|
| **Admin** | Admin | Edit community (name/category/icon/description), set posting/visibility, manage roles (with the save-roles / discard-changes flow), members & invites, guidelines, feature toggles (events/discussions + their access), save/draft |
| **Moderator** | Moderator, Admin | Reported posts (remove/dismiss), reported comments (remove/dismiss), flagged users (remove/dismiss) — backed by the shared `reports` table (§4.7) |
| **Analyst** | Analyst, Moderator, Admin | Read-only analytics with time filters (7/30/90/All): member metrics + growth, engagement (posts/likes/comments/events, most-active-day & peak hours), weekly day-wise activity, event analytics, top posts/contributors |

**Analytics architecture:** analyst metrics are **not** computed live off transactional tables. A worker rolls up daily `community_analytics_daily` snapshots from the event stream (`post.published`, `post.liked`, `member.joined`, `event.rsvp`, …); the panel reads pre-aggregated rows. "Most active day / peak hours" math is a windowed aggregation over activity timestamps (the README flags the exact formula as TBD — implement as hour-bucketed counts, flagged for product sign-off).

### 12.4 Membership flows

Create (creator → admin, optional role assignment + invites at creation), join (public = instant; private = request/approval), leave (with reason dropdown; admin must hand off first), invite (from recent interactions; confirm "Send invitations"), rejoin (public allowed; private needs new approval). Community posts/events are created from the in-community FAB and inherit the community as audience.

### 12.5 Edge cases (mapped)

Full community block; already-member state; private-join-declined; post/event without permission blocked; banned-user join/post blocked; leave-as-only-admin → transfer/delete; role caps; duplicate community name allowed (warn); empty required fields blocked; role changed mid-session → refresh state; large member list lazy-loaded; analyst edit attempt → view-only; reported entity already removed → hide. All resolve to contextual-authorization checks, role-cap guarded transactions, and the reports/analytics pipelines.

**Events emitted:** `community.created`, `member.joined`, `member.left`, `member.banned`, `community.post_created`, `report.filed`. Consumed by: notifications, analytics rollups, activity log, search indexer.

---

## 13. Module — Events

**Responsibilities:** Event discovery (Discover / My Events) with rich filtering, RSVP/withdraw with capacity control, event lifecycle states, creation/edit/cancel (by creator/admin, often inside a community). Events are also a `post_type` so they appear as feed/community/company cards.

### 13.1 Data model

```
events
  id · creator_id · community_id (nullable) · company_id (nullable)
  title · description (<=1000) · poster_media_id
  start_at · end_at · timezone · venue · meeting_url · language
  category (enum) · event_type (enum) · price_type (enum: free|paid)
  capacity (nullable) · attendee_count (denorm)
  status (enum: draft|upcoming|live|full|past|cancelled)
  created_at · deleted_at

event_speakers   (event_id, name, company, designation, intro<=100)
event_guidelines (event_id, ordinal, text<=100)
event_tags       (event_id, tag)  -- max 10

event_attendees
  event_id · user_id · state (enum: attending|withdrawn) · created_at
  PRIMARY KEY (event_id, user_id)

event_saves      (event_id, user_id)
```

### 13.2 Capacity & RSVP integrity

RSVP must be **race-safe**: an event near capacity can receive concurrent attends. Implement attend as a guarded transaction — `SELECT … FOR UPDATE` the event row (or a conditional `UPDATE … WHERE attendee_count < capacity`) then insert the attendee. This makes "Event is full" correct under concurrency. Withdraw decrements and frees a slot (README: count drops in DB + frontend). `UNIQUE (event_id, user_id)` prevents double-RSVP.

### 13.3 Lifecycle states

`upcoming → live → past` are **time-derived** (computed from `start_at`/`end_at` at read, plus a sweeper that materializes `live`/`past` for filtering); `full` is capacity-derived; `cancelled` is an explicit creator action (notifies attendees); `draft` is creator-only. Discover shows upcoming/live only (past excluded); My Events shows the user's `attending` events. The decoded design's relation-based RSVP and capacity-before-RSVP rules are honored.

### 13.4 Filtering (README has two filter planes)

- **Filter 1 (bottom sheet):** Category, Event Type, Price, Community — combinable; no-match → "No Events found…" + recommendations.
- **Filter 2 (always-visible chips):** All / Live / Upcoming / Past / Saved — stack on Filter 1.
- Section groupings (Mega Events, Cohort, AMA, Workshops, Career) are server-tagged buckets with "View all."

### 13.5 APIs

- `GET /api/v1/events?scope=discover|mine&filters…&cursor=`
- `GET /api/v1/events/{id}` — full detail (header, key info, attendees, about, details, guests, guidelines).
- `POST /api/v1/events` (creator/community-permission) · `PATCH` (edit; notify attendees on major change) · `POST /api/v1/events/{id}/cancel`.
- `POST /api/v1/events/{id}/rsvp` (capacity-guarded) · `DELETE` (withdraw, confirm) · `POST /api/v1/events/{id}/save` (toggle).
- Calendar export (`.ics` download), share link.

### 13.6 Edge cases (mapped)

Full → RSVP disabled; RSVP/withdraw on past blocked; deleted event removed from lists; double-withdraw ignored; create-in-past / end<start / capacity≤0 validation; missing speaker hides section; invalid meeting URL; poster ≤10MB; timezone shown in user's local; cancel notifies attendees; recurring events unsupported (V1). All map to capacity-guarded txns, time/validation checks, §4.2, and notifications.

**Events emitted:** `event.created`, `event.rsvp`, `event.withdrawn`, `event.updated`, `event.cancelled`. Consumed by: notifications (RSVP/reminder/update/new-event), activity log, community/company analytics, search.

---

## 14. Module — Jobs (the "Work" bottom-nav surface)

**Responsibilities:** Personalized job discovery, job preferences, save/apply, the job-seeker side of applications, hiring signals, and job/company reporting. The *recruiter* side (create job, manage applicants, interviews) lives in the **Company** module (§15) since it is company-scoped.

### 14.1 Data model

```
jobs
  id · company_id · role_title · employment_type (enum)
  work_mode (enum: remote|hybrid|onsite) · location(s)
  salary_min · salary_max · salary_currency · salary_period
  visa_sponsorship (bool) · description (<=10000, rich/HTML)
  urgency (enum: none|hiring_urgently) · hiring_contact_id (fk user)
  status (enum: draft|active|closed) · posted_at · deleted_at
  INDEX (status, posted_at DESC)

job_skills_required  (job_id, skill)   -- max 20
job_locations        (job_id, location) -- max 5

job_saves            (job_id, user_id)
job_applications
  id · job_id · applicant_id · resume_media_id (nullable; else profile)
  cover_letter (nullable)
  status (enum: applied|under_review|shortlisted|interview|offered|rejected)
  match_score · skill_match_score · portfolio_relevance_score
  applied_at · UNIQUE (job_id, applicant_id)   -- prevents duplicate apply

job_preferences        -- per user (the Work-tab preferences)
  user_id (pk) · role · location · salary_min · salary_max
  skills (jsonb) · markets (jsonb) · job_types (jsonb) · experience
  company_size · investment_stage
  only_remote (bool) · only_responsive (bool)
```

### 14.2 Personalized job feed

Filtered by the user's `job_preferences` (role, location, salary, skills, market) blended with recency; toggle filters (`only_remote`, `only_responsive`) apply strict filters — *responsiveness* maps to a recruiter-activity score derived from how fast the company's hiring contacts act on applications. Hiring signals (Recruiter Active / Hiring Urgently / Screening Started) are computed dynamically from job + recruiter activity. Salary `min>max` is blocked at preference save and at job create.

### 14.3 Apply & the ATS scoring hook

`UNIQUE (job_id, applicant_id)` + Idempotency-Key kill duplicate applies. On apply, the module emits `application.submitted`; a **background matching worker** (decoded design) scores the applicant's profile (skills/roles/portfolio) against the job and writes `match_score`, `skill_match_score`, `portfolio_relevance_score` — used to rank applicants in the recruiter dashboard (§15). Apply can use the profile (no résumé) or an uploaded résumé (≤10MB, PDF/DOC/DOCX via §4.2). Recruiter is notified.

### 14.4 APIs

- `GET /api/v1/jobs?cursor=` (preference-filtered) · `GET /api/v1/jobs/{id}`.
- `PUT /api/v1/jobs/preferences` (validates salary range).
- `POST /api/v1/jobs/{id}/save` (toggle) · `POST /api/v1/jobs/{id}/apply`.
- `GET /api/v1/jobs/saved` · `GET /api/v1/jobs/applied` (informational, no re-apply).
- `POST /api/v1/jobs/{id}/report`.

### 14.5 Edge cases (mapped)

No-match empty state; apply-to-closed blocked; duplicate apply prevented; salary min>max / negative blocked; job from deleted company hidden; recruiter-inactive-30d warning; apply-without-résumé allowed; offline → save-and-retry; status-update push; salary-not-disclosed display; debounced save/apply; expired job (>90d) warning; skill/location caps. Map to validation, ATS worker, §4.2, §4.7, notifications.

**Events emitted:** `application.submitted`, `job.saved`, `application.status_changed` (from §15). Consumed by: notifications, ATS scorer, activity log.

---

## 15. Module — Company

**Responsibilities:** Company creation and profile (Overview / People / Jobs / About tabs), follow, the **company admin panel** with the **job panel** (create job, applicants, applicant detail, interviews, share). Companies own their jobs (§14 is the seeker view of the same `jobs` data).

### 15.1 Data model

```
companies
  id · name · description (<=100 bio) · logo_media_id · banner_media_id
  industry(tags) · size (enum) · company_type (enum)
  website_url · investment_stage (enum) · follower_count (denorm)
  is_verified (bool; V2) · created_by · deleted_at

company_locations   (company_id, location)
company_social_links(company_id, platform, url)
company_benefits    (company_id, benefit)
company_culture_media (company_id, media_id)

company_members
  company_id · user_id · role (enum: admin|moderator|member)
  title · PRIMARY KEY (company_id, user_id)

company_follows     (company_id, user_id)

interviews
  id · application_id · scheduled_at · mode · location_or_link
  status (enum: scheduled|completed|cancelled) · notes
```

### 15.2 Authorization (recruitment data isolation — decoded design)

Every job-write and applicant-view checks `company_members` for an Admin/Moderator role on that company; otherwise `403` (decoded design's recruitment permission rule). This is the contextual-role check from §4.1, applied to the company scope. Job-seekers never reach applicant data; recruiters never edit jobs of other companies.

### 15.3 Company profile tabs

| Tab | Content |
|---|---|
| **Overview** | Highlights, Posts, Blogs, associated Communities, upcoming Events — each a "view all" horizontal rail backed by the relevant module filtered to `company_id` |
| **People** | "People you may know" (your connections at the company; V2 gates full list behind Hatch Pro) + Team Members (founders/employees/contributors) with connect actions |
| **Jobs** | The company's `active` jobs (seeker view = §14) |
| **About** | Description, tags, location, size, follower count, socials, investment stage, culture media, benefits |

Follow toggles `company_follows` and increments the denormalized counter; followers receive new-job/new-post updates via notifications.

### 15.4 Company admin panel → job panel

The recruiter workflow:
- **Create Job** — form (§14 fields) → `draft` or `active`; published jobs enter the seeker feed.
- **Job Detail (admin view)** — metrics + applicant access.
- **Applicants** — list ranked by ATS `match_score` (§14.3); filter by status.
- **Applicant Detail** — profile/résumé/cover/answers; **update status** through the pipeline (Applied → Under Review → Shortlisted → Interview → Offered → Rejected); each transition emits `application.status_changed` → applicant notified.
- **Interviews** — schedule/track interviews tied to an application.
- **Share Job** — as post / to communities / external link.

### 15.5 APIs

- `POST /api/v1/companies` (creator → admin) · `GET /api/v1/companies/{id}` · `PATCH` (admin).
- `POST /api/v1/companies/{id}/follow` (toggle).
- `GET /api/v1/companies/{id}/people|jobs|overview|about`.
- `POST /api/v1/companies/{id}/jobs` (admin) — create job.
- `GET /api/v1/companies/{id}/jobs/{jobId}/applicants` (admin, ranked).
- `PATCH /api/v1/applications/{id}/status` (admin) — pipeline transition.
- `POST /api/v1/applications/{id}/interviews` (admin) — schedule interview.

### 15.6 Edge cases (mapped)

Open creation V1 / verified-badge V2; duplicate company name allowed; company with no jobs/employees empty states; delete job with applications → notify + close; edit job after applications → allow + notify; unauthorized job edit → `403`; follower count refresh; report company. Map to contextual authz, notifications, and lifecycle rules.

**Events emitted:** `company.created`, `company.followed`, `job.published`, `application.status_changed`, `interview.scheduled`. Consumed by: notifications, ATS, search, activity log, company analytics.

---

## 16. Consolidated API surface (overview)

Grouped by module; all under `/api/v1`. Mutating routes carry `Idempotency-Key`; all reads are cursor-paginated where lists are returned.

| Area | Representative endpoints |
|---|---|
| Auth | `POST /auth/google`, `POST /auth/refresh`, `POST /auth/logout`, `GET/DELETE /auth/sessions[/:id]` |
| Media | `POST /media/presign`, `POST /media/:id/complete` |
| Onboarding | `PUT /onboarding/profile-base`, `POST /onboarding/{role,interests,communities,complete}` |
| Profile | `GET /profiles/:username`, `GET /profiles/:username/timeline-activities`, `PATCH /profiles/me`, CRUD `/experiences`,`/educations`,`/skills`,`/social-links` |
| Connections | `POST /connections`, `PATCH /connections/:id` (accept/withdraw), `DELETE /connections/:id`, `POST /users/:id/block` |
| Notifications | `GET /notifications`, `PUT /notifications/mark-read` |
| Content | `POST /posts`,`/blogs`,`/portfolios`; `GET /feed/home`; `POST /posts/:id/{react,comments,repost,save,report,mute-author}`; `PATCH/DELETE /posts/:id` |
| Search | `GET /search?q=&type=`, `GET/DELETE /search/recent` |
| Messaging | `GET/POST /conversations`, `GET/POST /conversations/:id/messages`, `GET /messages/sync`, `POST /messages/:id/forward`, `DELETE /messages/:id`, `PATCH /conversations/:id/participants/me` |
| Communities | `POST/GET/PATCH /communities[/:id]`, `POST /communities/:id/{join,leave,invite}`, `GET /communities/:id/{members,analytics}`, moderator `…/reports` |
| Events | `GET /events`, `GET /events/:id`, `POST/PATCH /events[/:id]`, `POST /events/:id/{rsvp,save,cancel}`, `DELETE /events/:id/rsvp` |
| Jobs | `GET /jobs[/:id]`, `PUT /jobs/preferences`, `POST /jobs/:id/{save,apply,report}`, `GET /jobs/{saved,applied}` |
| Company | `POST/GET/PATCH /companies[/:id]`, `POST /companies/:id/follow`, `GET /companies/:id/{people,jobs,overview,about}`, `POST /companies/:id/jobs`, `GET …/applicants`, `PATCH /applications/:id/status`, `POST /applications/:id/interviews` |

---

## 17. Domain-event catalog

Events are the integration backbone (notifications, search, activity log, analytics, ATS, feed cache). Canonical envelope:

```json
{ "event_id": "uuid", "type": "post.published", "occurred_at": "…",
  "actor_id": "…", "entity_type": "post", "entity_id": "…", "payload": { … } }
```

| Producer | Events | Primary consumers |
|---|---|---|
| Identity | `user.created`, `user.logged_in`, `session.revoked` | analytics |
| Onboarding | `onboarding.completed`, `user.topics_set`, `community.joined` | feed personalization, activity log |
| Profile | `connection.requested/accepted/removed`, `user.blocked`, `profile.updated` | notifications, activity log, search |
| Content | `post.published/liked/commented/reposted/reported/deleted`, `mention.created` | notifications, feed cache, search, activity log |
| Messaging | `message.sent`, `conversation.created` | notifications (push), activity log |
| Communities | `community.created`, `member.joined/left/banned`, `community.post_created`, `report.filed` | notifications, analytics, search, activity log |
| Events | `event.created/rsvp/withdrawn/updated/cancelled` | notifications, analytics, activity log, search |
| Jobs | `application.submitted`, `job.saved` | ATS scorer, notifications |
| Company | `company.created/followed`, `job.published`, `application.status_changed`, `interview.scheduled` | notifications, ATS, search, analytics |

**Transport (committed):** a producer enqueues one `domain-event` job on **BullMQ**; a **dispatcher** worker re-enqueues it into each interested consumer's queue (fan-out — see §3.1, item 1). Delivery is at-least-once; every handler is idempotent on `event_id`. (Redis Streams or Kafka/SQS+SNS remain the scale-out swap if true broker-level pub/sub is later needed — the envelope and consumer contracts do not change.)

---

## 18. Deployment topology

```
                    ┌─────────────┐
   Mobile / Web ───►│  CDN / Edge │──► static + media (object store)
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │ Load balancer│
                    └──────┬──────┘
            ┌─────────────┼──────────────┐
            ▼             ▼              ▼
   ┌──────────────┐ ┌──────────────┐ ┌──────────────────┐
   │  API nodes   │ │  WS nodes    │ │  Worker pool      │
   │ (stateless)  │ │ (stateless,  │ │ (notif fan-out,   │
   │              │ │ Redis pubsub)│ │ ATS, scheduler,   │
   │              │ │              │ │ media post-proc,  │
   │              │ │              │ │ analytics rollup, │
   │              │ │              │ │ search indexer)   │
   └──────┬───────┘ └──────┬───────┘ └────────┬──────────┘
          │                │                  │
          └────────┬───────┴─────────┬────────┘
                   ▼                 ▼
            ┌─────────────┐   ┌─────────────┐
            │ PostgreSQL  │   │   Redis     │
            │ (+ replicas)│   │ cache/pubsub│
            └─────────────┘   │ streams     │
                   │          └─────────────┘
                   ▼
            ┌─────────────┐   ┌─────────────┐
            │ Object store│   │ Search (PG  │
            │  + CDN      │   │ FTS → OS)   │
            └─────────────┘   └─────────────┘
                   │
                   ▼
            FCM / APNs (push), Email provider (V2 OTP), Payment processor (V2)
```

All compute tiers are stateless and horizontally scalable; state lives in Postgres/Redis/object store. WS nodes scale on connection count; API nodes on request rate; workers on queue depth.

---

## 19. Phased implementation roadmap

Adopts the decoded design's three-phase matrix, sequenced so each phase ships a usable product slice and each cross-cutting subsystem is built exactly once, just-in-time.

### Phase 0 — Foundations (pre-product)
Repo + modular-monolith skeleton, Postgres + migrations, Redis, object storage + presign, event bus, CI/CD, observability, and the **request-lifecycle middleware** (auth, rate-limit, idempotency). *No user-facing feature ships, but everything after depends on this.*

### Phase 1 — Core Infrastructure (README Phase 1)
- **Identity & Auth** (Google OIDC, sessions, lifecycle gateway).
- **Media pipeline.**
- **Onboarding** (resumable wizard, role profiles, interests).
- **Profile & Connections** (tabs, edit, graph, blocking, core Settings).
- **Notification subsystem** (fan-out worker, aggregation, counters) + **Notifications feed**.
- **Real-time gateway** scaffolding (auth, presence) — needed before messaging.

*Milestone:* a user can sign in, onboard, build a profile, connect, and receive notifications.

### Phase 2 — Social Engagement (README Phase 2)
- **Content & Feed** (post types, Markdown blog editor, block portfolio editor, reactions, threaded comments, reposts, drafts, scheduling, feed ranking, search).
- **Messaging** (DM → group → community chat over the WS gateway).
- **Communities** (spaces, membership/invites, posting/visibility, the Admin/Moderator/Analyst panels + analytics rollups).

*Milestone:* the network is alive — people post, talk, and gather in communities.

### Phase 3 — Enterprise & Operations (README Phase 3)
- **Events** (discovery, RSVP/capacity, lifecycle, community/company events).
- **Jobs** (discovery, preferences, save/apply, ATS scoring worker).
- **Company** (profiles, follow, admin/job panels, applicants, interviews).

*Milestone:* the marketplace + operations layer — hiring, company presence, events at scale.

### V2 backlog (seams already cut)
Apple + email-OTP auth · short_video/product/podcast post types · multi-role onboarding · multi-community posting · company verified badge · Hatch-Pro gating · Billing/payments · OpenSearch swap · richer feed ranking.

---

## 20. Non-functional, security & observability appendix

**Security.**
- All transport TLS; first-party JWT (short access + rotating refresh); refresh-token denylist on logout/revoke.
- Authorization is two-layered (global lifecycle role + contextual resource role); every company/community/group/conversation action checks the contextual role.
- Media: type allow-list + size caps + server-side re-validation + virus scan on `complete`; presigned URLs short-lived and scoped.
- Abuse: per-route rate limits, idempotency keys, debounce, the shared report/moderation pipeline.
- Privacy: connection-scoped post visibility; hideable online status; account export + 30-day-grace deletion; never put PII in URLs/query strings.
- Payments (V2): delegate to a PCI-compliant processor; never store raw card data.

**Scaling & reliability.**
- Cursor pagination everywhere; denormalized counters with reconciliation jobs.
- Redis for unread counters/presence/feed cache to avoid `COUNT(*)`/heavy joins.
- Capacity-guarded transactions for RSVP and role caps (correct under concurrency).
- At-least-once event processing with idempotent, `event_id`-keyed handlers.
- WS reliability via server `message_id` + client `last_processed_id` + `sync` backfill + `client_nonce` dedupe.
- Hot-table strategy: partition `messages` and `notifications` by time as they grow; read replicas for feed/profile reads.

**Observability.**
- Structured logs + distributed traces spanning API → event bus → worker (trace a like through to its notification).
- Metrics: request latency per route class, queue depth/lag per consumer group, WS connection count, fan-out amplification, cache hit rates, counter-drift reconciliation deltas.
- Alerting on queue lag (notifications/ATS), WS disconnect storms, auth failure spikes, media-pipeline failure rate.

**Open decisions flagged for product (not yet specified):**
1. Verification-badge criteria ("to be ideated").
2. Billing/Hatch-Pro entitlements and processor choice.
3. "Most active day / peak hours" formula (community analytics).
4. Feed ranking weights (recency vs affinity vs topic).
5. Recruiter "responsiveness score" definition.

---

*End of architecture specification (Parts I & II).*
