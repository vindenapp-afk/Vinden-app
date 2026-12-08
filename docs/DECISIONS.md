# Significant decisions

Use this file for choices with lasting product or technical consequences. Record context, decision, reasoning, alternatives and consequences; do not add an entry for every small fix. Original ADRs and earlier plans are in git history (`git show docs-archive-2026-10-12:docs/reference/HISTORY.md`). The status below reflects the current implementation.

## D1 — One monorepo with two clients and shared packages

**Status:** implemented; expands historical ADRs 0001/0003/0005/0007.

**Context:** API, browser, native UI and an earlier nested Expo app had divergent histories and dependency/layout conventions.

**Decision:** keep root npm workspaces for `services/api`, `apps/web`, `apps/mobile` and `packages/api-client` (folders renamed from `backend`, `frontend`, `mobile`, `packages/api` on 9 Dec 2026) (the `design-system` workspace was removed on 7 Nov 2026; its used subset moved to `apps/mobile/src/ui`); platform infrastructure lives at `infra/`. Browser is Vite/React; the current root-level Expo app is a new client, not the removed `backend/frontend` app.

**Reasoning/alternatives:** shared API hooks and compatible dependency resolution reduce duplicated networking and version drift. A single UI implementation was not selected; separate clients allow native and browser behavior. Separate repositories or vendored UI/API copies would add synchronization work.

**Consequences:** install from the root and preserve compatible React versions. Shared hooks do not eliminate screen parity work. Backend Docker builds still have a separate lockfile/context and need independent dependency checks. The old three-package description and “Expo removed” overview are superseded.

## D2 — NestJS modular monolith and role-selectable workers

**Status:** implemented; historical ADR 0002 retained.

**Context:** many related social/recruiting domains share authorization and transaction boundaries; asynchronous work needs independent throughput.

**Decision:** keep domain modules and public barrels in one NestJS codebase, with `api`, `worker` and `all` process roles. Use a private FastAPI sidecar for AI extraction/provider integration.

**Reasoning/alternatives:** maintain transaction consistency and avoid premature microservice coordination. Separate services per domain were not required by observed production load, which remains unknown.

**Consequences:** boundaries and shared DB schema require discipline. API/worker artifacts can be identical while runtime roles differ. Sidecar failures are external-effect/retry concerns, not solved by modularity.

## D3 — Local JWT authentication with SQL-backed sessions

**Status:** implemented; supersedes ADR 0004's deferred web auth and ADR 0008's initial stateless/single-admin phase.

**Context:** Clerk-dependent setup and unauthenticated placeholder screens prevented usable local end-to-end flows; stateless tokens could not support reliable revocation.

**Decision:** use local HS256 JWTs plus SQL sessions, email/password OTP signup/reset and optional Google exchange. Keep token access behind the auth/API seam; use localStorage on web and SecureStore natively.

**Reasoning/alternatives:** self-contained local operation and explicit revocation avoid mandatory third-party auth setup. Pure stateless tokens were insufficient for logout/reset/session controls; retaining Clerk as required runtime auth was rejected.

**Update (12 Oct 2026):** sessions last `SESSION_TTL_DAYS` (default 7, was a fixed 30) and **slide**: a request in the last quarter of the lifetime returns a fresh token in `X-Session-Token` and extends the server session, re-signing the *same* session id so logout, session list and socket eviction keep working. Renewal is HTTP-only (only a response can deliver the token), guarded against shortening, revoked and concurrent renewals, and the header is exposed to browsers and redacted from logs. Live sockets are disconnected on logout, revoke and deletion.

**Consequences:** the Clerk-era names were removed on 17 Oct 2026 (`SessionTokenService`, `SessionAuthGuard`, Prisma field `authSubject`); only the database column keeps its old name, `users.clerk_id`. The application owns OTP abuse protection, session security and credential recovery. Browser storage has XSS exposure; the sliding renewal is the token rotation.

## D4 — Separate cache/queue Redis, durable SQL journals and effect-specific recovery

**Status:** implemented; verified by SIGKILL, queue-loss and outage drills (12 Oct 2026).

**Context:** evictable Redis operation/processed markers and commit/enqueue gaps could lose writes or repeat effects after restart.

**Decision:** separate cache Redis from noeviction/AOF queue Redis; use SQL operation/outbox records for covered mutations and transactional receipts where source effects can share a DB transaction. Deterministic projections/scoring can safely rerun; external effects need individual delivery/reconciliation designs.

**Reasoning/alternatives:** moving every marker after the effect allows duplicates; keeping a marker before it allows crash loss. A global Redis-only or blanket exactly-once claim is insufficient.

**Update (12 Oct 2026):** every base-class consumer now uses a renewed lease plus a post-effect completion marker (a dead worker's event is re-driven after lease expiry; at-least-once, so push/export can rarely repeat). `work.submitted` writes its row and outbox record in one transaction. Delivered outbox rows are kept 7 days, then swept. **Queue loss is recoverable:** `services/api/scripts/replay-outbox.ts --since <t> --apply` resets delivery for the window; deterministic job ids and replay-safe consumers make it idempotent (verified: flush the queue, effects lost, replay, recovered; a second replay creates no duplicates).

**Consequences:** at-least-once means each new consumer must document its replay story (SQL receipt, guarded write or lease). Provider calls may repeat after crashes. ElastiCache has no AOF, so queue durability on AWS relies on the replay tool plus failover notifications (D9).

## D5 — Evidence-grounded work verification

**Status:** implemented pipeline; fairness/provider/device acceptance open.

**Context:** work-based professional identity needs evidence stronger than unverified résumé claims, without presenting model output as guaranteed truth.

**Decision:** separate source/ownership/activity extraction from deterministic confidence/work-score calculations in backend verification libraries; skill estimates may use model output. Keep provider credentials in the sidecar. Store embedding vectors in PostgreSQL; use external inference only for configured embeddings.

**Reasoning/alternatives:** deterministic final formulas are inspectable and provider extraction can be tested independently. A model-only final score or a claimed deployed knowledge graph would overstate the actual implementation.

**Consequences:** adapter signals vary, providers can fail, and exact algorithms must be read from code. Research into additional platforms is not evidence of shipped support. Scores require product/fairness acceptance and honest UX wording.

## D6 — Reference fidelity with platform-appropriate layouts

**Status:** implemented partially; user-directed desktop change on 5 October 2026.

**Context:** mobile reference exports guided the UI, but a fixed phone frame made the browser uncomfortable on desktop and independent icon substitutions drifted.

**Decision:** use shared exported SVG paths/local assets, a light Expo reference theme, and a fluid desktop browser shell. Preserve mobile-native behavior and readable web content widths. Use Inter while licensed Graphik assets are unavailable.

**Reasoning/alternatives:** copying a 393-point phone frame onto desktop was rejected by the user. Invented logo/icon replacements do not preserve reference fidelity. A complete new desktop visual system is not claimed.

**Consequences:** both clients need screen/state comparisons; the browser responsive change intentionally supersedes earlier phone-frame guidance. Asset correctness and token verification are not a full design pass.

## D7 — A small maintained document set, evidence in one audit file, history in git

**Status:** refactored 5 October 2026; consolidated again 12 October 2026.

**Context:** 143 documentation files scattered setup, product, architecture, stage plans and audits with contradictory current claims; the later audit then produced a further pile of interim reports, plans and handoff notes.

**Decision:** maintain `README`, [PRD](PRD.md), [DEVELOPMENT](DEVELOPMENT.md), [QUALITY](QUALITY.md), this file, [HLD](architecture/HLD.md), [LLD](architecture/LLD.md), [AUDIT-2026-10](audit/AUDIT-2026-10.md). Completed plans, handoff notes, generated inventories and the 2.6 MB history dump were removed once their content was verified as merged or finished; they remain in git (`git tag docs-archive-2026-10-12`). Component specs/registry, agent instructions and licence/dependency files stay because tools consume them.

**Reasoning/alternatives:** a document that describes finished work reads as a to-do. Generated JSON inventories go stale at the next commit and are reproducible from `scripts/`.

**Consequences:** new status belongs in QUALITY or the audit file, not in a new file. `node scripts/docs/check-links.cjs` validates internal links and anchors.

## D8 — Profile privacy audiences are enforced where the profile is read

**Status:** implemented 12 October 2026.

**Context:** `postsVisibility` / `communityVisibility` were stored and returned but enforced nowhere: a saved restriction the API ignored.

**Decision:** `domain/privacy/audience.ts`. `postsVisibility` (`everyone` | `communities` | `connections`) gates a user's posts on their profile, the same posts in search and their activity timeline; `communities` means an accepted connection **or** a shared *active* community. `communityVisibility` (adds `no_one`) hides `community.*` activity. Restricted viewers get an empty page, not an error; the owner always sees everything; a blocked viewer gets 404.

**Reasoning/alternatives:** applying the rule inside the shared post-visibility predicate would also cover feeds, direct reads and engagement, but changes delivery and ranking everywhere; it is a one-line follow-up if wanted. `contactVisibility` has no surface (email/phone are never returned to other users).

**Consequences:** a user restricted to "connections" can still appear in discovery feeds, and a public post can be opened by id. The Privacy screen says so.

## D9 — AWS topology and deployment path

**Status:** staging applied and released through the pipeline (16 Oct 2026); production written, validated and not applied (it shares the staging account under `hatch-prod-*` names).

**Decision:** CloudFront serves the SPA from private S3 and routes `/api/*` and `/socket.io/*` to the ALB (same-origin, no CORS); ECS Fargate runs `api`, `worker`, `ai` and a one-shot `migrate`; RDS PostgreSQL 16 (pooled-by-Prisma + direct URLs; Neon was replaced to keep everything in AWS), two ElastiCache groups, S3 + CloudFront for media. AWS CodeBuild + CodePipeline (`modules/cicd`; GitHub Actions was dropped on 16 Oct 2026) runs CI on pull requests and, on pushes to `main` (staging) or `v*` tags (production), CI → manual approval → build/push `:<sha>` images, migrate, roll with the circuit breaker, then sync the web bundle. Workers autoscale on backlog per task (CloudWatch EMF) and CPU; alarms feed one SNS topic. Queue durability: ElastiCache + failover notifications + outbox replay now; MemoryDB only if failovers prove costly (it is cluster-mode only and needs a BullMQ cluster connection and hash-tagged prefix first). *(Archived 25 Oct 2026: the Terraform lives under the git tag `aws-infra-archive-2026-10-25` and nothing is deployed.)*

**Reasoning/alternatives:** one image for api/worker/migrate keeps deploys atomic. RDS/Aurora and a dedicated vector store were not chosen at this scale; the two-URL DB pattern keeps a later switch code-free.

**Consequences:** the AWS code was later removed from the tree (git tag `aws-infra-archive-2026-10-25`); the project is back in development with no deployment.

## D10 — Module boundaries and data ownership in the backend

**Status:** decided 17 Oct 2026; cleanup in progress (see [ARCHITECTURE.md](architecture/ARCHITECTURE.md)).

**Decision:** feature modules depend on each other only through their barrels, without cycles; `lib/` holds infrastructure only; every Prisma model has one owning module that writes it; services throw domain errors with stable codes that the global filter maps to the same HTTP statuses as today. The module map is generated from the code and checked in CI.

**Reasoning/alternatives:** a repository layer over Prisma was considered and rejected (it duplicates Prisma's typed client without adding a boundary); enforcing ownership per module gives the boundary without the indirection. Splitting into separate services was rejected at this scale.

**Consequences:** domain folders move out of `lib/` one PR at a time; cross-module writes move behind owner services or domain events; behaviour and the API stay unchanged.

## D11 — Login identities and Google account linking

**Status:** decided 17 Oct 2026; implemented (see [Google sign-in runbook](google-oauth.md)).

**Decision:** every login method is a row in `identities` (provider + provider subject); a migration backfilled existing email and Google accounts. Google sign-in resolves by identity first, then links to an existing account only when that account's email is **verified** and equal to the Google email; a suspended or deactivated owner blocks the sign-in. Email sign-up refuses an address a verified account already owns. Session tokens keep using `users.clerk_id` as subject, so no session is invalidated. `GOOGLE_CLIENT_ID` takes one or more client ids (web, Android, iOS) without a new configuration key.

**Reasoning/alternatives:** linking on unverified addresses would let anyone pre-register another person's email and capture their account when they first use Google, so it is refused. Merging two existing accounts automatically was rejected (data ownership and privacy settings conflict); it stays a support action.

**Consequences:** one person, one account across providers; adding Apple later is another provider value, not another column.

## Open decisions

Low priority; none blocks a staging deploy.

| Decision | Options | Recommendation |
|---|---|---|
| Private-community preview | hide description and exclude from search unless invited · hide entirely · leave as is | hide description, exclude from search for non-members |
| Tap targets under 44 px | invisible hit-area padding · keep Figma sizes · enlarge visuals | hit-area padding (no visual change; WCAG 2.2 AA already passes) |
| Ranking / verification caches | cache ranked work feed per viewer for 45 s · cache verification by content hash · defer | defer until a production-size load test shows pressure |
| Privacy audience on feeds | apply `postsVisibility` inside `postVisibilityPredicate` · keep profile-only | decide with product; one-line change that alters discovery |

## Historical choices now superseded

| Earlier claim | Current interpretation |
|---|---|
| Three-package monorepo | Five workspaces, including mobile and shared API |
| Removed nested Expo means no mobile client | Root `apps/mobile/` is the current Expo app |
| Web auth deferred / Clerk required | Real email/OTP/reset and optional Google with local JWT/SQL sessions |
| Stateless single-admin JWTs with no session controls | SQL-backed sessions and revocation are implemented |
| Nested CI/deploy workflows run from repository root | All workflows now live in the root `.github/` (`ci`, `cd`, `design-system`); the nested copies were removed |
| Browser must appear in a phone frame | User requested responsive desktop layout; current shell is fluid |
| Written AWS/DR plans imply deployed capacity/backups | Infrastructure source and planned drills are not deployment evidence; a local backup-restore drill passed; staging is applied (15 Oct 2026) but undrilled, and production is unapplied |
| Stateless 30-day tokens | 7-day sliding sessions (D3) |
| Privacy visibility settings exist | Enforced on profile, timeline and search (D8) |
