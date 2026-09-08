# Hatch — Backend Development Plan

> **Companion to:** `Hatch_Architecture.md`. That document defines _what_ the system is (modules, schemas, APIs, events, subsystems). **This** document defines _how to build it_ — the engineering sequence, concrete backend workstreams, what gets wired up in each stage, the tests that prove it, and the gate that must pass before the next stage starts.
> **Sequencing model:** stages, not time. Each stage depends only on stages before it. No durations, sprints, or dates.
> **Bias:** backend. Client/mobile work appears only as the _contract the backend must publish_ for that stage.
> **Cross-references** like "(arch §10)" point to sections of the architecture document.

---

## 0. How this plan is structured

Each stage is written as:

- **Goal** — the milestone the stage delivers.
- **Depends on** — the prior stages/capabilities required (this is the spine of the plan's accuracy).
- **Backend workstreams** — concrete, buildable tasks, grouped into tracks where parallelizable.
- **Events wired** — which domain events (arch §17) start being produced/consumed.
- **Tests** — what must be proven (the stage isn't "done" because code exists; it's done when these pass).
- **Exit gate** — the demonstrable condition that unlocks the next stage.

After the stages come the **cross-cutting playbooks** that apply to _every_ stage: testing strategy, CI/CD, migration discipline, API governance, security hardening, observability, and the sequencing-rationale/risk register.

---

## 1. Engineering principles (ways of working)

These are non-negotiable across all stages.

| Principle                                                    | Rule                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Contract-first**                                           | The OpenAPI spec is the source of truth for every endpoint. Server validation and mobile client types are generated from it. No endpoint ships without its spec entry.                                                                                                                       |
| **Module ownership**                                         | Each module owns its tables (arch §5). Cross-module data access goes through the owning module's service interface — never a foreign `JOIN` reaching into another module's tables. CI lints for boundary violations.                                                                         |
| **Side effects are async**                                   | The request path is _authenticate → authorize → validate → transact → emit event → respond_. Notifications, search indexing, counters, ATS scoring, feed cache, push — all happen off the request via the event bus. Synchronous writes to another module's tables are a code-review reject. |
| **Idempotency everywhere**                                   | Every mutating endpoint accepts an `Idempotency-Key`; every event handler is idempotent on `event_id`. Retries and duplicate taps never double-write.                                                                                                                                        |
| **Forward-only migrations**                                  | Versioned, reviewed, expand/contract for zero-downtime (see §C4). Never destructive in a single deploy.                                                                                                                                                                                      |
| **Trunk stays releasable**                                   | Short-lived branches, feature flags hide incomplete/V2 work. `main` is always deployable.                                                                                                                                                                                                    |
| **Definition of Done includes tests + spec + observability** | A task is done when: code + migration + OpenAPI entry + unit/integration tests + the trace/metric instrumentation are all present.                                                                                                                                                           |

---

## 2. Committed backend stack & repository layout

The stack is **locked** (matches arch §3). Tasks below assume it. The constraints in §2.1 are mandatory — they change how Stage 0 and Stage 1 are built.

| Concern                     | Committed choice                                | Note                                                                                                                                                                                                                                                                   |
| --------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App framework               | **NestJS (TypeScript)**                         | module/DI/guard/interceptor model maps 1:1 to the modular monolith + request-lifecycle middleware.                                                                                                                                                                     |
| API style                   | **REST + OpenAPI** (contract-first)             | Express+tRPC rejected for MVP (tRPC adds nothing for a mobile/Flutter client).                                                                                                                                                                                         |
| ORM / migrations            | **Prisma**                                      | Source of truth for schema/migrations + ordinary CRUD. Raw SQL for locking + FTS + partitioning (§2.1.3).                                                                                                                                                              |
| Validation                  | **Zod via `nestjs-zod`**                        | One schema → runtime validation + DTO types + OpenAPI (§2.1.5).                                                                                                                                                                                                        |
| DB                          | **PostgreSQL**                                  | Host: **RDS/Aurora** default · **Neon** (PR branching) · **Supabase** OK as Postgres-only (§2.1.6).                                                                                                                                                                    |
| Queue / async               | **BullMQ** (Redis-backed)                       | notifications dispatch, fan-out, email/push, ATS, media-postproc, **delayed jobs** (scheduled posts, reminders). **Not a pub/sub bus — use a dispatcher (§2.1.1).**                                                                                                    |
| Cache / ephemeral / pub-sub | **Redis 7**                                     | rate-limit, idempotency, presence, unread counters, feed cache, WS pub/sub. **Separate instance from the BullMQ Redis (§2.1.2).**                                                                                                                                      |
| Object storage              | **AWS S3 + CloudFront**                         | S3 = origin, CloudFront = delivery. MinIO locally.                                                                                                                                                                                                                     |
| Realtime                    | **WebSocket (Socket.IO)**                       | Stateless nodes; Redis pub/sub fabric. Go realtime tier is a valid later extraction (arch §2.2).                                                                                                                                                                       |
| Auth                        | **Passport.js + JWT**                           | JWT strategy validates our first-party tokens; Google = ID-token verification (§2.1.4). **Implementation deviation:** Stage 1 shipped with **Clerk** (`@clerk/backend` + svix webhooks) instead of first-party Passport/JWT — see the note under §2.1.4 and Track 1.1. |
| Push                        | **FCM + APNs**                                  |                                                                                                                                                                                                                                                                        |
| Search                      | **Postgres FTS + `pg_trgm`** → OpenSearch later | Indexer is event-driven; swap is isolated.                                                                                                                                                                                                                             |
| Workers                     | **BullMQ consumers**                            | dispatcher, notifications, ATS, scheduler, indexer, media-postproc, analytics.                                                                                                                                                                                         |

**Monorepo layout** (boundaries enforced by tooling):

```
apps/
  api/                      # NestJS HTTP monolith
    src/modules/
      identity/  onboarding/  profile/  connections/  content/
      messaging/ communities/ events/   jobs/        company/
      notifications/ media/   search/
        └─ each module: controller · service · repository(owns tables)
                        · zod schemas(validation+OpenAPI) · events(publishers) · guards(authz)
  realtime/                 # WS gateway (Node/Socket.IO; Go-extractable)
  workers/                  # BullMQ consumers (dispatcher + per-domain handlers)
packages/
  domain/                   # shared domain types + canonical event envelope (arch §17)
  db/                       # Prisma schema + migrations + transaction helpers
  contracts/                # OpenAPI (generated from Zod) + generated client types
  config/                   # 12-factor env loading + secrets access
  queue/                    # BullMQ setup: queues, dispatcher, delayed-job helpers
  redis/                    # cache/presence/idempotency/pub-sub helpers (the LRU Redis)
infra/
  terraform/                # IaC per environment
  docker/                   # Dockerfiles + local docker-compose
  deploy/                   # k8s/ECS manifests, pipeline definitions
```

**Environments:** `local` (docker-compose: postgres, **two redis** [cache + queue], minio, mailhog) → `staging` → `prod`. Identical IaC, env-specific config from a secrets manager.

### 2.1 Mandatory stack constraints (read before Stage 0)

Full rationale is in **arch §3.1**; the build-affecting summary:

1. **BullMQ ≠ event bus.** The domain-event model is publish-once / many-consumers; BullMQ is point-to-point. Build a **dispatcher**: producers enqueue one `domain-event` job → a dispatcher worker re-enqueues into each consumer queue. Use **BullMQ delayed jobs** for scheduled-post promotion and event reminders (replaces polling sweepers).
2. **Two Redis instances.** BullMQ Redis = `noeviction` (LRU eviction silently drops jobs). Cache/presence/counter/rate-limit Redis = LRU `maxmemory`. Incompatible on one instance — provision both from Stage 0.
3. **Prisma + raw SQL split.** Prisma owns schema/migrations/CRUD; `$queryRaw`/`$executeRaw` + raw migration SQL own the **capacity/role-cap locks** (`FOR UPDATE`, advisory locks), **FTS** (`tsvector`/`pg_trgm`), and **partitioning**.
4. **Mobile Google auth = ID-token verification.** Verify the client's Google ID token against JWKS (`google-auth-library`); _not_ `passport-google-oauth20`'s web redirect. Passport **JWT strategy** validates our own access tokens; **refresh rotation + reuse-detection + denylist is custom Redis code**.
   > **Implementation deviation (as-built, Stage 1):** the team adopted **Clerk** for auth instead of this first-party Passport/JWT design. Clerk owns sign-in, session issuance, and refresh; our backend verifies Clerk-issued sessions via `ClerkAuthGuard` and mirrors user state from Clerk webhooks (`user.created`/`user.updated`/`user.deleted`) verified with svix HMAC signatures. Session listing/revocation is delegated to Clerk (`GET/DELETE /auth/sessions[/:id]`) rather than the custom Redis-backed rotation/denylist described above. This is a real, shipped deviation — not a TODO — and it removes the need for the custom refresh-rotation/reuse-detection/denylist code this section describes. Track 1.1 and the C5 checklist below still describe the original design for reference; treat the Clerk approach as authoritative for what's actually running.
5. **Zod single source via `nestjs-zod`.** One Zod schema per request/response → `ZodValidationPipe` (runtime) + OpenAPI (generated). Don't mix with class-validator.
6. **DB-host rules.** With pooling (Supabase Supavisor / Neon): Prisma needs `DATABASE_URL` → transaction pooler (Supabase `:6543` + `?pgbouncer=true`) **and** `directUrl` → direct (`:5432`) for `prisma migrate`. **Supabase: do not enable RLS** (only NestJS touches Postgres; authz is in guards). **All hosts: migrations via Prisma only** — never a dashboard editor. RDS/Aurora keeps DB in-VPC with S3 (default); Neon adds PR-branch previews.

---

# Stages

> Maps to the architecture's phases: **Stage 0–1** build the spine; **Stage 2** = social graph (arch Phase 1); **Stages 3–5** = arch Phase 2; **Stages 6–8** = arch Phase 3; **Stage 9** = Work Section social layer (post-architecture product spec, added 2026-07-11 — not in `Hatch_Architecture.md`); **Stage 10** = hardening; **Stage 11** = V2 seams.
>
> **Renumbering note (2026-07-11):** the Work Section — Social & Engagement Layer (Vouch system, ranked work feed, creator analytics, intent tags, community sharing) arrived as a product spec (`Implementation_stage_7_hatch.txt` §17 + the `hatch_work_compressed.pdf` Work-tab mockups) after this plan was written. It was deliberately **not** folded into Stage 7 (different bounded context, no hard dependency either way — decision recorded in `implementation_plan_stage7.md` Appendix C #17) and is inserted here as **Stage 9**; the former Stage 9 (Hardening) and Stage 10 (V2) shift to **10** and **11**. Since features must precede hardening, Stage 9 may be sequenced either before or after Stage 8 if product priorities flip — neither depends on the other.

---

## Stage 0 — Foundation & Scaffolding

**Goal:** A deployable, observable, _empty_ application: the full request-lifecycle spine, all infra primitives provisioned, CI/CD green, local dev reproducible. **No product feature ships** — but everything after this depends on it.

**Depends on:** nothing.

**Backend workstreams**

- **Repo & tooling.** Monorepo (pnpm + Turbo/Nx), lint/format, pre-commit hooks, conventional commits, codeowners, boundary-lint rule (module isolation).
- **Infrastructure as code.** Provision per-env: network/VPC, managed Postgres (RDS/Aurora default; Neon/Supabase per §2.1.6), **two Redis instances** (`noeviction` for BullMQ + LRU for cache), **S3 bucket + CloudFront**, secrets manager, container registry. Reproducible from `infra/terraform`.
- **App skeleton.** NestJS app; `/health` (liveness) + `/ready` (DB + both Redis reachable); 12-factor config loader; structured JSON logger; standardized error model (RFC-7807 problem+json); global `/api/v1` prefix; `nestjs-zod` wired as the global `ZodValidationPipe` + OpenAPI generator.
  > **As-built gap:** `/ready` currently checks Postgres + the **cache** Redis only — the BullMQ (queue) Redis isn't wired into the Terminus check yet, so a queue-Redis outage won't fail readiness. Add the queue-Redis indicator before relying on `/ready` as the exit-gate proof below.
- **DB layer (Prisma).** Prisma schema + migrate wired with **`DATABASE_URL` (pooled) + `directUrl` (direct)** per §2.1.6; connection pool; transaction helper; a `$queryRaw` convention for the locking/FTS paths (§2.1.3). Baseline migration enabling extensions (`citext`, `pg_trgm`, `pgcrypto`/uuid-v7).
- **Cache Redis helpers.** Sliding-window rate-limiter, idempotency store (`Idempotency-Key` → cached response), pub/sub wrapper — on the **LRU** Redis.
- **Queue + event bus (BullMQ).** `packages/queue`: BullMQ setup on the **`noeviction`** Redis; the **dispatcher** pattern (one `domain-event` job → re-enqueue per consumer queue, §2.1.1); canonical event envelope (arch §17); idempotent-handler base (dedupe on `event_id`); delayed-job helper for scheduled posts/reminders.
- **Object storage primitive.** S3 client + bucket policy + presign helper + CloudFront origin config (the Media _module_ is Stage 1; the primitive lives in `packages/`).
- **Request-lifecycle middleware** (the spine every call passes through, arch §2.3): auth guard _primitive_ (verifies a JWT and injects a principal — issuance arrives Stage 1; here it validates a test token), rate-limit interceptor, idempotency interceptor, request-id + OpenTelemetry trace propagation, validation pipe.
- **CI/CD.** PR pipeline: lint → typecheck → unit → integration (testcontainers) → migration dry-run → container build. Merge to `main` → auto-deploy staging. Manual gate → prod. Migrations run as an ordered pipeline step.
- **Observability skeleton.** OTel SDK init with trace propagation across HTTP → queue → worker; metrics endpoint; log shipping.
- **Local dev & test harness.** docker-compose stack (postgres, **two redis**, minio, mailhog); seed-script harness; unit (Jest), integration (testcontainers for PG + Redis), contract-test scaffold, factory/fixtures library.

**Events wired:** a sample event published and consumed by a sample worker (proof of bus + idempotency).

> **As-built risk:** the Stage-0 `SampleWorker` and Stage-1's real `NotificationFanOutWorker` both ended up bound to the same `QUEUES.NOTIFICATIONS` queue. Two `@Processor()` classes on one BullMQ queue are **competing consumers** — each job goes to exactly one nondeterministically, silently starving whichever worker doesn't win. Retire or repoint `SampleWorker` to a dedicated queue once its proof-of-bus purpose is served; don't leave it sharing a queue with a production consumer. (Tracked as blocker P7 in `Hatch_Stage2_Implementation_Plan.md` §0 — close it before Stage 2 sign-off.)

**Tests**

- A canary endpoint passes through auth(primitive) + rate-limit + idempotency + tracing.
- CI runs migrations against an ephemeral DB and passes integration tests.
- Sample event → worker, with a **redelivery test** proving the handler is idempotent.

**Exit gate:** `/health` and `/ready` green in staging; canary request shows a full distributed trace (HTTP→span); event redelivery test passes; `terraform apply` reproduces an environment from scratch.

---

## Stage 1 — Identity, Media & the Cross-Cutting Spine

**Goal:** A user can authenticate (Google), receive a first-party session, and manage devices; the media pipeline works end-to-end; the notification fan-out worker + per-category counters exist and the notifications feed reads; the WebSocket gateway authenticates and tracks presence (no chat yet). This is the heaviest infra stage — it stands up four shared subsystems (arch §4.1–§4.4).

**Depends on:** Stage 0.

**Backend workstreams** (parallelizable tracks)

**Track 1.1 — Identity & Auth (arch §4.1, §6; constraints §2.1.4)**

> **As-built note:** this track shipped on **Clerk**, not the Passport/JWT design below (see the §2.1.4 deviation callout). `ClerkAuthGuard` verifies Clerk sessions; `user_active_sessions`/refresh-rotation/denylist were not built since Clerk owns that lifecycle; user records sync via verified Clerk webhooks. The onboarding-gateway guard and lifecycle states (below) were built as designed and are unaffected. Read the rest of this track as the original intent, useful if Clerk is ever swapped out, not as a description of current code.

- Migrations: `users` (identity subset), `identities`, `user_active_sessions`.
- **Google ID-token verification** (mobile flow): client sends the Google ID token from the native SDK → verify against Google JWKS via `google-auth-library.verifyIdToken` (issuer/audience/signature; never trust client claims). _Not_ `passport-google-oauth20`'s web-redirect flow — optionally wrap verification in a custom Passport strategy.
- Create-or-login transaction keyed on `(provider, provider_sub)`; routing-decision payload (`onboarding` | `home`).
- First-party session: access JWT (15 min) + **rotating** refresh token (hashed at rest). **Passport JWT strategy** validates the access token; **rotation + reuse-detection + denylist is custom Redis code** (reuse → revoke the token family; logout → delete session row + denylist jti until expiry). Session list + per-device revoke.
- Account-lifecycle states + the **onboarding gateway guard**: gated-route registry; `pending_onboarding` hitting a gated route → `403` + redirect payload. `pending_deletion` → login blocked.
- Replace the Stage-0 auth primitive with the real principal loader.

**Track 1.2 — Media pipeline (arch §4.2)**

- Migration: `media_assets`.
- `POST /media/presign` (kind → size cap + type allow-list → presigned PUT); `POST /media/:id/complete` (server re-validates content-type + size, marks `ready`, emits `media.uploaded`).
- Media-post-processing worker: virus-scan hook, thumbnail/transcode stub, dimension extraction; failure → `status=failed`.
- Default-avatar catalog endpoint (fixed CDN URLs for the onboarding picker).

**Track 1.3 — Notification subsystem (arch §4.3)**

- Migrations: `notifications`, `user_notification_settings`.
- Fan-out worker consuming a generic notification-trigger event: preference filtering → **time-windowed aggregation** (collapse N actors into one row) → write → Redis per-category unread counters → enqueue push.
- Read API: `GET /notifications` (category + date-preset + cursor); `PUT /notifications/mark-read` (batch, decrements counters).
- Push-enqueue integration (FCM/APNs) — exercised now with synthetic events; real producers arrive in later stages.

**Track 1.4 — Real-time gateway scaffold (arch §4.4)**

- WS auth handshake (access JWT); presence registration (`presence:{user_id}`, Redis TTL); cross-node pub/sub fabric; heartbeat → `last_active_at`; `show_online_status` flag respected.
- Live notification-push channel (connects 1.3 → 1.4 so the fan-out worker can push badge events).
- **No chat messages yet** — transport only.

**Events wired:** `user.created`, `user.logged_in`, `session.revoked`, `media.uploaded`; notification worker consumes synthetic triggers and pushes via WS.

**Tests**

- Token verification against a mocked JWKS; create-vs-login idempotent on `(provider, sub)`.
- Refresh rotation; reuse-detection revokes the family; logout denylists jti.
- Lifecycle gating: `pending_onboarding` blocked from gated routes; `pending_deletion` blocked from login; concurrent multi-device sessions allowed.
- Media: size-cap + type allow-list enforced; **`complete` rejects spoofed content-type/size**; presign expiry.
- Notifications: aggregation collapses actors; preference-off suppresses; counters increment/reset; date presets filter; idempotent on `event_id`.
- WS: handshake auth; presence TTL expiry → offline; cross-node delivery via pub/sub; hidden-online-status respected.

**Exit gate:** Google sign-in → session → `/me`; gated user redirected to onboarding. Avatar uploaded via presign→PUT→complete returns a CDN URL. Synthetic events fan out (with aggregation) into the feed; unread counts correct; WS pushes the badge. **Auth security checklist signed off** (verification, rotation, denylist).

---

## Stage 2 — Onboarding, Profile & Connections (Social-graph foundation)

**Goal:** Full resumable onboarding; complete profile read/edit (4 tabs, experience/education/skills/socials); the connection graph + blocking; the activity-log projection; core Settings. Completes the architecture's **Phase 1**.

**Depends on:** Stage 1 (auth/session/gateway, media, notifications).

> **Dependency note (important for accuracy):** onboarding's "Join Communities" step writes to `community_members`, but the full Communities module is Stage 5. To keep onboarding shippable, this stage introduces **Communities-core only**: the `communities` + `community_members` tables, a seeded set of recommended communities (topic/role-based), and _list-recommended_ + _join_ endpoints. Community **creation, roles, panels, and analytics are deferred to Stage 5.** This is the cleanest way to satisfy the spec's "no skip on Join Communities" without pulling the whole module forward.

**Backend workstreams**

**Track 2.1 — Onboarding (arch §7)**

- Migrations: `role_profiles` (discriminated, with promoted queryable columns), `user_topics`; **Communities-core** (`communities`, `community_members`) + recommended-community seed.
- Step endpoints (each advances `users.onboarding_step` _in the same transaction_ and is resume-safe): `PUT /onboarding/profile-base`, `POST /onboarding/role`, `POST /onboarding/interests` (≥3 unless skipped; bulk insert `ON CONFLICT DO NOTHING`), `POST /onboarding/communities` (join seeded recs), `POST /onboarding/complete` (flip `is_onboarding_complete`).
- Per-role server-side validation against the spec's option lists; the Student→Home vs other-roles→Join-Communities branch encoded in the state machine.

**Track 2.2 — Profile (arch §8)**

- Migrations: profile fields on `users`, `user_experiences`, `user_educations`, `user_skills`, `user_social_links`, `activity_log`.
- Profile read (assemble the 4 tabs); edit endpoints with all field caps + date validations; social-link uniqueness constraint (a social identity can't link to two users).
- **Activity-log projection worker**: consumes domain events → appends `activity_log` rows. Producers available now: `connection.*`, `community.joined`, onboarding. _The projection grows as later modules come online_ — wiring new producers is part of each later stage's DoD.
- `GET /profiles/:username/timeline-activities`.

**Track 2.3 — Connections (arch §8.3)**

- Migration: `user_connections` with `CHECK (user_id <> connection_id)` + normalized-pair unique index.
- request / accept / withdraw / remove / block / unblock; bidirectional lookup; denormalized connection count.
- "+ disappears after request" state derived from connection state.

**Track 2.4 — Settings core (arch §8.4)**

- Reuse Identity for Security (linked account, sessions list/revoke).
- Data & Legal: account-export job (enqueue + produce export artifact); **delete-account request** → set `pending_deletion` + schedule 30-day purge job.
- Notification-settings CRUD (from 1.3). **Billing flagged V2** (display-only stub).

**Events wired:** `onboarding.*`, `user.topics_set`, `community.joined`, `connection.requested/accepted/removed`, `user.blocked`, `profile.updated`, `experience.added` → notifications + activity log.

**Tests**

- Onboarding resumes correctly from each step with data preserved; per-role validation; ≥3-interest gate; idempotent community join; completion flips the flag.
- Profile field caps; exp/edu date validation; social-link uniqueness; activity projection correctness.
- Connections: self-connect blocked (constraint), duplicate request blocked (constraint), state transitions, bidirectional lookup; blocking recorded (message enforcement lands Stage 4).
- Delete-account request sets `pending_deletion` and blocks subsequent login; export job enqueues.

> **As-built gaps (Stage 2, found during readiness review for Stage 3 — not yet fixed):**
>
> 1. **`avatarMediaId` is accepted but silently ignored.** `profileBaseSchema` (`src/modules/onboarding/schemas/onboarding.schema.ts`) allows the client to send either `avatarUrl` or `avatarMediaId`, but `OnboardingService.updateProfileBase` only reads `data.avatarUrl` — the `avatarMediaId` → `mediaAsset.cdnUrl` resolution described in Track 2.1 was never wired up. `MediaService.generatePresignedUrl` already populates `cdnUrl` at upload time, so the fix is a lookup by id.
> 2. **No way to change the avatar after onboarding.** `updateProfileSchema` / `ProfileService.updateProfile` (Track 2.2) have no `avatarUrl`/`avatarMediaId` field at all. Combined with #1, an avatar can currently only be set once, during onboarding, and only via a raw `avatarUrl` string (e.g. a catalog avatar) — never via an uploaded photo, and never editable later via Settings/Edit Profile.
> 3. **Seed data is partial.** `prisma/seed.ts` only seeds the 10 recommended communities called for in this stage's dependency note. The **topic catalog** and **avatar catalog** listed in §C4's seed-data bullet do not exist yet.
>
> None of these block the Stage 2 exit gate below (profile pics still work via a raw `avatarUrl`), but they should be closed before or during Stage 3 rather than assumed fixed.

**Exit gate:** a user onboards fully (including joining a seeded community), builds and edits a complete profile, connects with and blocks other users, receives notifications for connection events, and sees the Activities tab populate.

---

## Stage 3 — Content & Feed

**Goal:** All MVP post types, both editors, reactions, threaded comments, reposts, saves, shares, drafts, scheduling, reporting/muting, the home feed (cursor + visibility + denormalized counters), and search v1. (Architecture **Phase 2** begins.)

**Depends on:** Stage 2 (authors/profiles/connections for visibility; Communities-core for `community_id` on posts), Stage 1 (media, notifications).

**Backend workstreams**

**Track 3.1 — Posts core (arch §10.1)**

- Migrations: `posts` (polymorphic), `post_media`, `post_tags`, `reactions`, `comments`, `comment_reactions`, `post_saves`, `reposts`.
- Create `text`/`media` (visibility everyone/connections; optional `community_id`; tags ≤10).
- Reaction upsert (`UNIQUE (post_id, user_id)` → change/remove); comment add/reply with **depth ≤3** check; comment ≤1000 chars; comment likes.
- **Counter-update workers**: `post.liked/commented/reposted` → denormalized counters on `posts`; **a periodic reconciliation job** corrects drift.
- Edit window (**4h**, then blocked); soft-delete + soft-cascade comments.
- Report (→ shared `reports` table) and mute-author (→ feed-filter list).

**Track 3.2 — Editors (arch §10.2)** — _two architecturally different editors_

- **Blog = Markdown:** `blogs` table (`content_md TEXT` + `cover_media_id`); store raw Markdown (no JSON blocks); preview is client-side.
- **Portfolio = block-based:** `portfolios`, `portfolio_blocks`, `projects`, `portfolio_contributors`; block create/save uses the **atomic clear + batch-insert-by-`ordinal`** rewrite (deterministic under races); embeds (github/figma/youtube).

**Track 3.3 — Feed (arch §4.6)**

- `GET /feed/home` cursor pagination (never offset); visibility filter (everyone vs connections-of-author + author); suspended-author exclusion; MVP ranking blend (recency + affinity + topic) behind a `rank()` function (**weights flagged TBD**).
- Feed-cache update on `post.published`; drafts/scheduled excluded; scheduled→published promotion via a **BullMQ delayed job** enqueued at publish time for `scheduled_for` (§2.1.1) — not a polling sweeper.

**Track 3.4 — Search v1 (arch §4.5)**

- Postgres FTS (`tsvector` + GIN) for posts/articles; `pg_trgm` for people/communities — implemented as **raw SQL via Prisma `$queryRaw`** (§2.1.3), not the Prisma query builder. **Search indexer** (BullMQ consumer) maintains projections from `*.created/updated/deleted`; recent searches (capped + clear-all); empty/no-result states.

**Events wired:** `post.published/liked/commented/reposted/reported/deleted`, `comment.added`, `mention.created` → notifications, feed cache, search indexer, activity log.

**Tests**

- One-reaction-per-user constraint + change/remove; depth>3 rejected; comment cap; **counters via worker match actuals (reconciliation test)**; edit-after-4h blocked; soft-cascade; idempotent create.
- Blog stores raw Markdown; portfolio block save is atomic + correctly ordered (**race test**); contributor chips.
- Connections-only post invisible to non-connections; cursor stable under concurrent insert; scheduled post appears at time (simulated clock); cached feed + sync banner.
- Search index projects on create/update/delete; cross-type search; recent-search cap + clear.

**Exit gate:** users create every MVP post type, react/comment/repost/save/share, see a personalized feed with correct visibility, save drafts and schedule posts, and search across types; counters are accurate; reports are recorded.

---

## Stage 4 — Messaging & Real-time

**Goal:** 1:1 DMs, group chats (≤100), and community chats over the WS gateway, with all content types, read receipts, pin/mute, delete semantics, reconnect backfill, and push for offline recipients. (arch §11.)

**Depends on:** Stage 1 (WS gateway, presence, push), Stage 2 (**blocking** must be enforced; participants from membership), Stage 3 is independent but typically built after.

**Backend workstreams**

- Migrations: `conversations`, `conversation_participants`, `messages`.
- DM start (block self + blocked-pair enforcement using Stage-2 blocks); group create (creator → admin, ≤100); community chat participants derived from `community_members`.
- **WS message flow:** `NEW_MESSAGE_SUBMIT` → validate → persist (assign server `message_id`) → fan out via Redis pub/sub to participant channels → update **Redis unread-counter hash** → enqueue push for offline participants. `client_nonce` dedupes retries.
- Reply / forward; **delete-for-everyone within 1h** else delete-for-self; read receipts (`last_read_message_id` → Sent/Delivered/Read; "Read by N"); read-receipt disable → "Delivered" only.
- Permissions (group admin actions; community moderation); pin ≤5; mute; per-conversation notif-level (all/mentions).
- REST surface: inbox (pinned first, recent-sorted), history (`before` cursor, oldest-at-top), send (fallback path), **`GET /messages/sync?since_id=`** (reconnect backfill), participant-prefs.
- Send rate-limit; link-preview generation; typing indicator (ephemeral pub/sub, hidden for offline).

**Events wired:** `message.sent`, `conversation.created` → notifications (new-message push if enabled) + activity log (community discussions started).

**Tests**

- Blocked users can't message in either direction; empty/whitespace-only blocked; `client_nonce` dedupe.
- Delete-window logic (everyone ≤1h vs self after); read-receipt counts; pin cap; mute badges-without-alert.
- **Reconnect `sync` backfills gaps with no duplicates**; group auto-deletes when empty; leaving a community removes its chat access.
- Cross-WS-node delivery; offline recipient receives push + backfill on reconnect.

**Exit gate:** two clients exchange messages in real time across WS nodes; an offline recipient gets a push and a clean backfill on reconnect; group and community chats enforce their permissions.

> **Status — ✅ implemented & verified (2026-07-08).** All backend workstreams and the exit-gate criteria are automated in CI: lint + typecheck clean, 314 unit + 56 integration tests green, `nest build` succeeds. Cross-WS-node delivery is proven by a two-app Redis-adapter integration test (`test/integration/realtime.test.ts`); offline push + reconnect `sync` backfill, blocked-pair enforcement, delete windows, read receipts, pin cap, group/community permissions, and `client_nonce` + `Idempotency-Key` dedupe all have automated coverage. See `implementation_plan_stage4.md` §WS8 for the coverage map.
>
> **Not automated (manual + procurement-gated, tracked in `implementation_plan_stage4.md` Appendix C):** the WS8.4 manual multi-device checklist — real Clerk tokens across two live devices, CDN image render for `chat_image`, and **live push via the `fcm` driver**. The pipeline is proven end-to-end on the `log` driver; flipping `PUSH_DRIVER=fcm` needs a Firebase project + service-account JSON (procurement — see `Hatch_Tech_Stack_and_Procurement.md`). APNs rides through FCM. Until then these three checks stay manual and are **not** exit-gate blockers.

---

_(Stages 5–10 and the cross-cutting playbooks continue below.)_

## Stage 5 — Communities (full module)

**Goal:** The full Communities module built on top of Stage-2 Communities-core: creation, invites, the **Admin / Moderator / Analyst panel trio**, role caps, posting/visibility access control, moderation, and analytics rollups. (arch §12.) Completes architecture **Phase 2**.

**Depends on:** Stage 2 (Communities-core, memberships), Stage 3 (community posts use `posts.community_id`), Stage 4 (**invites are sent via Hatch messaging**).

**Backend workstreams**

- Extend Communities-core: migrations for full `communities` fields, `community_tags`, `community_guidelines`, `community_invites` (`community_members` roles already exist).
- **Create community** (creator → admin; optional role assignment + invites at creation; the save-roles/discard-changes UX is client-side, backend supports an atomic role-set save). Enforce `posting_access` + `visibility` on community-post create (ties to Stage 3). Private-community join = request → approval.
- **Role caps**, DB-enforced under concurrency via a guarded transaction + advisory lock: ≤5 admins, ≤15 moderators, ≤25 analysts; **≥1 admin always** (block removing the last admin; admin must transfer/demote before leaving).
- **Panel trio** (role-gated; Admin ⊃ Moderator ⊃ Analyst):
  - _Admin panel_ — community CRUD, posting/visibility, roles, members/invites, guidelines, feature toggles (events/discussions + their access).
  - _Moderator panel_ — reported posts/comments/users: remove or dismiss, over the shared `reports` table (arch §4.7).
  - _Analyst panel_ — read-only analytics from **pre-aggregated** rows.
- **Analytics rollup worker:** daily `community_analytics_daily` snapshots projected from the event stream (`post.published`, `post.liked`, `member.joined`, `event.rsvp`, …). Time-filter reads (7/30/90/All). _Most-active-day / peak-hours formula flagged TBD_ → implement as hour-bucketed counts pending product sign-off.
- Invites via messaging (Stage 4) + notifications.

**Events wired:** `community.created`, `member.joined/left/banned`, `community.post_created`, `report.filed` → notifications, analytics rollups, activity log, search.

**Tests**

- Role caps enforced under concurrent assignment; can't remove the last admin; leave-as-only-admin handoff.
- Posting access denies unauthorized post; private-join approval path; banned-user join/post blocked.
- Moderator remove/dismiss; analyst is view-only; **analytics rollup matches raw-event aggregation**.

**Exit gate:** communities are fully operational including moderation and analytics; the Stage-2 onboarding "Join Communities" step is now backed by the full module.

> **Status — ✅ implemented & verified (2026-07-09).** All backend workstreams and the exit-gate criteria are covered: lint (0 errors) + typecheck clean, 320 unit + 70 integration tests green, `nest build` succeeds, migration applies on fresh testcontainers with the Stage-3 FTS guard intact. Role caps are proven under concurrency by an advisory-lock race test (`test/integration/communities.test.ts`); private request→approval, invites-via-messaging (DM + notification), moderator remove/dismiss over the shared `reports` table, ban-revokes-chat, the analytics rollup, and the onboarding-delegation + drift fix all have automated coverage. See `implementation_plan_stage5.md` §WS10 for the full status. Community **events** (`events_enabled`/`event_access` columns land now; the tab is an empty stub) await the Stage-6 Events module; the "most active day / peak hours" formula ships as `hour_buckets_v0` pending product sign-off (D3 #3).

---

## Stage 6 — Events

**Goal:** Event discovery (Discover / My Events), the two filter planes, RSVP/withdraw with capacity integrity, lifecycle states, create/edit/cancel (standalone, community, and company events), calendar export, and reporting. (arch §13.) Architecture **Phase 3** begins.

**Depends on:** Stage 3 (events surface as `post_type=event` cards), Stage 5 (community events) — company events also consume this in Stage 8.

**Backend workstreams**

- Migrations: `events`, `event_speakers`, `event_guidelines`, `event_tags`, `event_attendees`, `event_saves`.
- **Capacity-safe RSVP:** guarded transaction — `SELECT … FOR UPDATE` the event row (or conditional `UPDATE … WHERE attendee_count < capacity`) then insert attendee; `UNIQUE (event_id, user_id)` prevents double-RSVP. Withdraw decrements and frees the slot.
- **Lifecycle:** `upcoming/live/past` time-derived (computed at read + a sweeper that materializes `live`/`past` for filtering); `full` capacity-derived; `cancelled` explicit (notify attendees); `draft` creator-only.
- **Filtering — two planes:** Filter-1 bottom sheet (Category / Event Type / Price / Community, combinable) + Filter-2 chips (All / Live / Upcoming / Past / Saved), stackable; no-match → recommendations. Section buckets (Mega/Cohort/AMA/Workshops/Career) are server-tagged with "view all".
- Create / edit (notify attendees on major change) / cancel; `.ics` export; share link; report (→ `reports`).
- Render all times in the user's local timezone (stored UTC).

**Events wired:** `event.created/rsvp/withdrawn/updated/cancelled` → notifications (rsvp/reminder/update/new-event), analytics, activity log, search.

**Tests**

- **Capacity race: no overbooking under concurrent RSVP**; double-RSVP blocked; withdraw frees a slot; past-event RSVP/withdraw blocked.
- Lifecycle transitions; filter-plane combinations; cancel notifies attendees; timezone rendering.

**Exit gate:** full event lifecycle works standalone and inside communities/companies; capacity stays correct under concurrent load.

---

## Stage 7 — Jobs & ATS

**Goal:** Job discovery, preferences, save/apply, the seeker-side application pipeline, the ATS scoring worker, and hiring signals. The jobs/applications tables and the ATS worker live here; the _recruiter_ surface that operates on them is Stage 8. (arch §14.)

**Depends on:** Stage 2 (applicant profiles for matching), Stage 3 (portfolios feed `portfolio_relevance_score`), Stage 1 (résumé upload via media). Companies exist minimally as a foreign key now; full company module is Stage 8.

> **Dependency note:** jobs belong to companies. Introduce a **minimal `companies` row** (id + name + ownership) here if Stage 8 hasn't landed, OR sequence Stage 8 immediately after and let Stage 7 create job rows against company stubs. Either way, the `jobs`/`job_applications` schema + ATS worker are owned by this stage.

**Backend workstreams**

- Migrations: `jobs`, `job_skills_required`, `job_locations`, `job_saves`, `job_applications`, `job_preferences`.
- **Preference-filtered feed** (role/location/salary/skills/market + `only_remote`/`only_responsive` strict filters); hiring signals (Recruiter Active / Hiring Urgently / Screening Started) computed from job + recruiter activity; salary `min>max` blocked at preference-save and job-create.
- **Apply:** `UNIQUE (job_id, applicant_id)` + Idempotency-Key kill duplicate applies; résumé upload (≤10MB via media) or use-profile; recruiter notified; emit `application.submitted`.
- **ATS scoring worker:** consumes `application.submitted`, scores profile vs job → `match_score`, `skill_match_score`, `portfolio_relevance_score` (deterministic given inputs; **scoring weights flagged for review**); used for ranking in Stage 8.
- Saved/applied lists (applied is informational, no re-apply); report job.

**Events wired:** `application.submitted`, `job.saved` → ATS scorer, notifications, activity log.

**Tests**

- Duplicate apply blocked; salary validation; preference filtering; **ATS scores written and deterministic** for fixed inputs; résumé caps; responsiveness filter behavior.

**Exit gate:** a seeker discovers (preference-filtered), saves, and applies once; every application is scored and stored ready for recruiter ranking.

---

## Stage 8 — Company & Recruiter Panel

**Goal:** Company creation and profile (Overview / People / Jobs / About), follow, and the **company admin panel + job panel** (create job, applicants ranked by ATS, applicant detail, status pipeline, interviews, share). (arch §15.) Completes architecture **Phase 3**.

**Depends on:** Stage 7 (`jobs`/`job_applications`/ATS), Stage 3 (overview rails + share-as-post), Stage 6 (company events), Stage 5 (associated communities).

**Backend workstreams**

- Migrations: `companies` (full), `company_locations`, `company_social_links`, `company_benefits`, `company_culture_media`, `company_members`, `company_follows`, `interviews`.
- **Contextual authorization (recruitment isolation, arch §15.2):** every job-write and applicant-view checks `company_members` for an Admin/Moderator role on _that_ company → else `403`. Job-seekers never reach applicant data; recruiters never touch another company's jobs.
- **Profile tabs:** Overview (rails pulling posts/blogs/communities/events filtered by `company_id`); People (connections-at-company + team members, with connect actions; **V1 shows the full list**, Hatch-Pro gating is V2); Jobs (the company's `active` jobs = seeker view from Stage 7); About.
- **Follow** toggle + denormalized counter + follower notifications (new-job/new-post).
- **Job panel:** create job (`draft`/`active`) → enters the seeker feed (Stage 7); applicants list **ranked by `match_score`**; applicant detail (profile/résumé/cover/answers); **status pipeline transitions** (Applied → Under Review → Shortlisted → Interview → Offered → Rejected) → `application.status_changed` → applicant notified; interviews schedule/track; share job (as post / to communities / external link).

**Events wired:** `company.created/followed`, `job.published`, `application.status_changed`, `interview.scheduled` → notifications, ATS, search, company analytics, activity log.

**Tests**

- Unauthorized job edit / applicant view → `403`; status-pipeline transitions emit notifications; applicants ranked by ATS; follow toggle + counter; share-as-post creates a post.

**Exit gate:** end-to-end hiring loop — company created → job posted → seeker applies (Stage 7) → recruiter reviews/ranks/advances → applicant notified → interview scheduled.

---

## Stage 9 — Work Section (Social & Engagement Layer)

**Goal:** Turn the existing portfolio/work surface into an engagement loop: peers **vouch** for specific skills a work demonstrates, an engagement-**ranked work feed** replaces pure recency, creators get an **analytics dashboard**, every work carries **intent tags** ("What do you want next?"), and works can be **shared to communities**. (Source: the Work Section product spec — `Implementation_stage_7_hatch.txt` §17 + `hatch_work_compressed.pdf` mockups; **not** in `Hatch_Architecture.md`.)

**Depends on:** Stage 3 (portfolios/works + feed conventions), Stage 5 (communities + memberships), Stage 2 (profiles/skills), Stage 1 (notifications). Feeds back into Jobs later: vouch-weighted skill confidence is the ATS scoring-v2 seam (`implementation_plan_stage7.md` Appendix C #17); "Open to opportunities" intent tags are a Stage-8 recruiter sourcing signal.

**Backend workstreams**

- Migrations: `vouches` (voucher + work + skill unique, cached weight), per-skill vouch summaries (materialized view or counter table), `work_intents`, `community_shares`, engagement-event tables (`work_views`, `work_link_clicks`), analytics rollups (extend the existing daily-stats pattern).
- **Vouch system:** single-tap vouch → pick skill(s) the work demonstrates (+optional 140-char note); one vouch per (voucher, work, skill); withdraw; **no downvouches**. V1 weight = 1; **weighted reputation** (voucher's verified standing in that skill) + anti-abuse (rate limits, reciprocity/coordination detection, decay) are the flagged v2 — weights isolated like `ATS_WEIGHTS`.
- **Per-skill micro-references** on profiles ("UI/UX — vouched by 12 peers · 1 senior") — the recruiter-facing trust line.
- **Ranked work feed:** Discover/Following/My-Communities scopes with sort modes (Recommended / Newest / Most Vouched); engagement-event capture (view, click, dwell, vouch, comment, share) feeding the ranking; diversification caps; cold-start = top work in joined communities + declared skills.
- **Intent tags:** the "What do you want next?" upload step (showcasing / collaborators / opportunities / feedback / beta testers / investors / hiring) with free-text detail ("Looking for: Backend Dev"), status open→filled, rendered on every work card.
- **Community sharing:** share work to N communities at publish (suggested by skill/industry overlap); per-community feed placement + community-scoped stats.
- **Creator analytics:** per-work views/unique/recruiter-views/link-clicks/vouches/comments + profile aggregates and trending skill; nightly rollups; recruiter-identification + peer benchmarks are the **premium seam** (flag, V2 billing).
- Notifications: vouch received, recruiter viewed (aggregated), work trending — the existing fan-out/aggregation machinery.

**Events wired:** `work.vouched` / `work.vouch_withdrawn`, `work.viewed` (sampled/batched), `work.shared_to_community`, `work.intent_set` → vouch summaries, analytics rollups, notifications, activity log.

**Tests**

- Vouch uniqueness + withdraw idempotency; summary/counter reconciliation; ranking determinism for fixed engagement fixtures; intent-tag lifecycle; community-share visibility respects membership; analytics rollup correctness; vouch rate-limit.

**Exit gate:** a viewer vouches a specific skill on a work and it appears in the creator's per-skill micro-references; the work feed ranks by engagement with recency fallback; a creator sees their analytics; a work carries an intent tag + community shares end-to-end.

> **Open product items (before/at this stage's plan):** vouch weight formula + decay, quiet-vouch privacy, co-contributor vouch handling, coordination-detection aggressiveness, premium analytics gating — the spec's §17.10 list. The work _verification/Work-Score engines_ implied by the mockups' "Verified · score 87" badge are a separate AI initiative, not this stage.

---

## Stage 10 — Hardening, Scale & Launch Readiness

**Goal:** Make the system production-grade. **No new features** — only robustness, scale, security, and operability.

**Depends on:** all feature stages (0–9).

**Backend workstreams**

- **Load & performance testing** against the NFR targets (arch §1.3): feed/profile p95 < 300 ms, in-app message < 1 s, fan-out non-blocking, 50k concurrent WS connections. Profile and fix hotspots.
- **Database scale:** time-partition the hot tables (`messages`, `notifications`); validate indexes against real query plans; add read replicas for feed/profile reads; schedule the **counter-drift reconciliation jobs** (reactions/comments/reposts, follower/connection/member/attendee counts).
- **Caching under load:** feed cache, unread counters, presence; add **cache-stampede protection** (request coalescing / jittered TTLs).
- **Queue / event bus at scale (BullMQ):** queue-depth + job-latency dashboards + worker autoscaling on depth; **dead-letter handling (failed-job retention) + replay tooling**; chaos test at-least-once + idempotent handlers under duplicate/redelivery/out-of-order.
- **Security audit** against the §C5 checklist: authorization on every contextual action, rate-limit + idempotency coverage, media re-validation + scan, no PII in URLs, refresh rotation + denylist, secrets rotation, dependency scanning, and a penetration test of the auth flow and permission boundaries; review the report/moderation pipeline.
- **Observability/SRE:** define SLOs + error budgets + alerts (latency, queue lag, WS disconnect storms, auth-failure spikes, media-failure rate); write **runbooks** for common incidents; verify end-to-end distributed-trace coverage (HTTP → stream → worker).
- **DR & backups:** automated Postgres backups + PITR with a **tested restore drill**; object-store versioning; environment reproducible from IaC; rollback playbook; **zero-downtime migration drill** (expand/contract, §C4).
- **Data retention:** the 30-day account-purge job, notification pruning, hardened export pipeline.

**Exit gate:** load tests meet the NFRs; the security checklist is signed off; a DR restore drill succeeds; SLO dashboards + alerts are live; a zero-downtime deploy with a schema change is demonstrated.

---

## Stage 11 — V2 Enablement (seams already cut)

**Goal:** Light up deferred features _additively_ — the architecture pre-cut every seam, so none of these require re-architecting. Each item ships behind a feature flag.

**Depends on:** Stage 10 (a hardened platform).

**Backend workstreams (each independent and additive)**

- **Auth providers:** add `apple` and `email` (OTP) to the `identities` abstraction. OTP delivery reuses the notification/email worker; reuse the strict rate-limit (5 attempts / 15 min) + 5-minute expiry contract (arch §4.7). No downstream change — sessions are already first-party.
- **Post types:** `short_video` (transcode pipeline in media post-processing), `product`, `podcast` (audio); unhide in UI.
- **Onboarding/content:** multi-role onboarding (schema already supports many `role_profiles`); multi-community posting.
- **Company:** verified badge (website + moderator verification flow); Hatch-Pro gating (People tab, etc.).
- **Billing/payments:** integrate a **PCI-compliant processor** (hosted checkout — never store raw card data) + an entitlements service; surface plan/invoices in Settings.
- **Search:** swap Postgres FTS → OpenSearch — **only the indexer changes**; the event contract and query API are stable.
- **Feed ranking:** train a richer model on the accumulated event stream; replace the MVP `rank()` weights.
- **Work Section v2 (Stage 9 seams):** weighted vouch reputation + coordination-detection tuning; premium creator analytics (recruiter identification, peer benchmarks) behind billing; vouch-weighted skill confidence into ATS scoring v2.

**Exit gate:** each V2 capability ships behind a flag without modifying upstream module contracts.

---

# Cross-cutting playbooks

> These apply to **every** stage. They are the difference between "the code runs" and "the system is robust."

## C1. Testing strategy (the pyramid)

| Layer                  | Scope                                                                                      | Runs                                  |
| ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------- |
| **Unit**               | Domain logic, validators, authorization rules, the `rank()`/ATS scoring functions          | Every PR; fast                        |
| **Integration**        | Repository + service + migrations against real Postgres + Redis (testcontainers)           | Every PR                              |
| **Contract**           | OpenAPI-driven provider tests; generated client types keep the mobile app in lockstep      | Every PR                              |
| **Event**              | Idempotency (redelivery), aggregation, out-of-order handling, DLQ                          | Every PR (for touched handlers)       |
| **End-to-end**         | Critical journeys: sign-in → onboard → post → connect; the hiring loop; the messaging loop | Pre-merge to `main` / nightly         |
| **Load / performance** | k6 or Gatling against the NFR targets                                                      | Stage 10 + before major releases      |
| **Security**           | Authorization-boundary, rate-limit, injection, auth-flow                                   | Stage 10 + on auth/permission changes |

**CI gates on every PR:** lint → typecheck → unit → integration → contract → event tests → migration dry-run; coverage threshold enforced on the domain layer (where the invariants live). A red gate blocks merge.

## C2. CI/CD & environments

- **Trunk-based**, short-lived branches, conventional commits.
- **PR pipeline:** the C1 gates + container build.
- **Promotion:** merge to `main` → auto-deploy `staging`; manual approval gate → `prod`.
- **Migrations** run as an ordered pipeline step using the **expand/contract** pattern for zero downtime (§C4).
- **Deploys:** rolling or blue-green; health/readiness gating; automated rollback on failed readiness.
- **Feature flags** hide incomplete or V2 work so `main` is always releasable (e.g., V2 post types stay flagged off).
- **Config & secrets** per environment from a secrets manager; nothing sensitive in the repo or images.

## C3. API governance

- **OpenAPI is the source of truth.** Generate server validation stubs _and_ mobile client types from it; drift fails CI.
- **Versioning** under `/api/v1`; **additive-only** changes within a version; documented deprecation policy before removal.
- **Standards on every endpoint:** RFC-7807 problem+json errors; `Idempotency-Key` on all mutations; cursor pagination for lists; the standard auth header; consistent resource naming.

## C4. Migration & data discipline

- **Prisma owns all schema.** Migrations flow through `prisma migrate` in CI **only** — never a host dashboard editor (Supabase) or a second migration tool, or you get drift (§2.1.6). `prisma migrate` uses the **`directUrl`** (direct connection), while the app runtime uses the **pooled** `DATABASE_URL`.
- **Forward-only, versioned, reviewed.** No down-migrations relied upon in production.
- **Expand/contract** for zero-downtime schema change: (1) add nullable column / new table; (2) backfill via a job; (3) switch reads/writes; (4) drop the old column in a _later_ deploy. Never add-and-drop in one release.
- **Raw-SQL migrations** for the paths Prisma's schema language can't express: FTS columns/indexes (`tsvector`, GIN, `pg_trgm`), table partitioning, and any advisory-lock setup (§2.1.3) — authored as raw SQL inside Prisma migration files.
- **Every denormalized counter has a reconciliation job** (scheduled in Stage 10) to correct drift.
- **Seed data** for local/staging: the topic catalog, the avatar catalog, recommended communities, and a demo company + jobs + applicants for exercising the hiring loop.
- **Backups:** automated + PITR; restore drills are part of Stage 10's gate.

## C5. Security hardening checklist (verified at Stage 1 for auth, fully at Stage 10)

- [ ] Google ID tokens verified against JWKS (issuer/audience/signature); client claims never trusted. _(N/A as-built — Clerk owns Google sign-in verification; confirm Clerk's own token-verification posture instead.)_
- [ ] Access JWT short-lived; refresh tokens rotate; **reuse detection** revokes the family; logout/revoke denylists the jti. _(N/A as-built — Clerk owns session issuance/rotation/revocation; verify Clerk webhook HMAC signatures (svix) are checked instead, and that `/auth/sessions` revoke calls actually invalidate the Clerk session.)_
- [ ] **Contextual authorization on every company/community/group/conversation action** — never the global role.
- [ ] Rate limits on auth/OTP/messaging/reaction endpoints; idempotency keys on all mutations.
- [ ] Media: type allow-list + size cap + **server-side re-validation on `complete`** + virus scan; presigned URLs short-lived and scoped.
- [ ] Connection-scoped post visibility enforced at query time; online status hideable.
- [ ] No PII in URLs or query strings; export + 30-day-grace deletion implemented.
- [ ] Dependency scanning in CI; secrets rotation; pen-test of auth + permission boundaries (Stage 10).
- [ ] Report/moderation pipeline reviewed; suspended-author content hidden across feeds.
- [ ] Payments (V2) delegated to a PCI-compliant processor; no raw card data stored.

## C6. Observability & SRE

- **Structured logs** with `request_id` + `trace_id` on every line.
- **Distributed traces** spanning HTTP → event bus → worker (trace a "like" through to the notification it produces).
- **Metrics:** RED (rate/errors/duration) per route class; USE (utilization/saturation/errors) for resources; per-consumer-group lag; WS connection count; fan-out amplification ratio; cache hit rates; counter-drift deltas.
- **SLOs + error budgets** with alerts: read latency, message latency, queue lag, WS disconnect storms, auth-failure spikes, media-pipeline failure rate.
- **Runbooks** for the common incidents; **DLQ + replay** for stuck events.

---

# Sequencing rationale & risk register

## D1. Why this order (the dependency spine)

```
Stage 0  Foundation ─────────────────────────────────────────────┐
Stage 1  Identity · Media · Notif · WS (the spine) ───────────────┤ every later stage depends on these
Stage 2  Onboarding · Profile · Connections (+communities-core)   │  ← social graph; needed by content/messaging/communities
Stage 3  Content & Feed ──────────► needs authors+connections+media
Stage 4  Messaging ──────────────► needs blocking(2) + WS(1) + push(1)
Stage 5  Communities (full) ─────► needs communities-core(2) + posts(3) + invites via messaging(4)
Stage 6  Events ─────────────────► surfaces as post cards(3); hosted in communities(5)/company(8)
Stage 7  Jobs & ATS ─────────────► needs profiles(2) + portfolios(3) + résumé media(1)
Stage 8  Company & recruiter ────► operates on jobs/ATS(7); rails from content(3)/events(6)/communities(5)
Stage 9  Work Section ───────────► vouches/feed/analytics on works(3) + communities(5) + profiles(2); independent of 7/8 (swappable in order)
Stage 10 Hardening ──────────────► after all features exist
Stage 11 V2 ─────────────────────► additive, on a hardened base
```

Each arrow is a hard dependency, not a preference. The two non-obvious ones — _Communities-core pulled into Stage 2_ (so onboarding's non-skippable Join step works) and _Jobs before the Company recruiter panel_ (so the ATS data the panel ranks already exists) — are called out at their stages.

## D2. Top risks & mitigations

| Risk                                                     | Mitigation (and where it's built)                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Notification write amplification** on viral content    | Time-windowed aggregation + async fan-out (Stage 1, arch §4.3)                                                                                               |
| **WebSocket scale** (connection count, not request rate) | Stateless WS nodes + Redis pub/sub fabric + presence TTL (Stage 1)                                                                                           |
| **RSVP / role-cap races**                                | Guarded transactions (`FOR UPDATE` / advisory locks) (Stages 5, 6)                                                                                           |
| **Counter drift** under high write volume                | Denormalized counters updated by workers **+ reconciliation jobs** (Stages 3, 10)                                                                            |
| **Migration downtime**                                   | Forward-only + expand/contract pattern (§C4)                                                                                                                 |
| **Auth compromise**                                      | Token verification + refresh rotation + reuse detection + denylist + Stage-10 pen-test (Stage 1, §C5)                                                        |
| **Vouch gaming / reputation fraud**                      | One-vouch-per-skill unique constraint, rate limits, no downvouches (Stage 9); weighted reputation + reciprocity/coordination detection flagged v2 (Stage 11) |
| **ATS correctness/fairness**                             | Deterministic scoring, weights flagged for explicit review, recruiter sees the breakdown (Stage 7)                                                           |
| **Cross-module coupling creep**                          | Module-ownership boundary lint + "side effects via events" rule (§1, CI)                                                                                     |
| **Event loss / poison messages**                         | At-least-once + idempotent handlers + DLQ + replay (Stages 0, 10)                                                                                            |

## D3. Open product decisions to resolve before the dependent stage

These are unspecified in the source and must be decided (they don't block earlier stages):

1. **Verification-badge criteria** — before Stage 8 (company) / profile badges.
2. **Hatch-Pro entitlements + payment processor** — before Stage 11 billing (and Stage 9's premium-analytics gating).
3. **"Most active day / peak hours" formula** — before Stage 5 analytics sign-off.
4. **Feed-ranking weights** — tunable from Stage 3; finalized with data by Stage 11.
5. **Recruiter "responsiveness score" definition** — before the Stage 7 `only_responsive` filter is trusted.
6. **Vouch weight formula, decay, quiet-vouch privacy & coordination-detection aggressiveness** — before Stage 9's trust weighting is trusted (spec §17.10 list; V1 ships weight=1).

---

_End of backend development plan. Pairs with `Hatch_Architecture.md` (system design) — this document is the build sequence; that one is the blueprint._
