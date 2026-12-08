# Backend architecture: current state and target

Scope: `services/api/src` (NestJS API + workers). The facts below are generated from the code by
`services/api/scripts/architecture/module-graph.mjs` into [generated/module-map.md](generated/module-map.md),
which a unit test keeps current. [HLD](HLD.md) covers the system; [LLD](LLD.md) covers mechanisms
(request pipeline, auth, events, queues, caching). This document is about **structure**: what may
depend on what, who owns which data, and the cleanup that gets the code there.

## 1. Target structure

```
src/
  main.ts, app.module.ts          bootstrap and the module graph only
  common/                         HTTP edge: guards, interceptors, filters, decorators, middleware
  lib/                            cross-cutting INFRASTRUCTURE only (no business rules)
    auth config db domain events http link-preview mail metrics notifications push queue redis storage
  modules/<feature>/              one bounded area each
    <feature>.module.ts           Nest wiring; `exports` = the module's public services
    index.ts                      the barrel: the ONLY file other modules import
    *.controller.ts               HTTP only: parse (zod DTO), call one service method, shape the response
    *.service.ts                  business rules, authorisation of resources, transactions
    schemas/*.schema.ts           zod request/response schemas (shared via the barrel when needed)
    *.worker.ts                   this module's queue consumers (role-gated with workerProviders)
    *.spec.ts                     unit tests next to the code
  workers/                        workers that orchestrate several modules (dispatcher, scheduler, exports)
```

### Rules

| # | Rule | Why |
|---|---|---|
| R1 | A module imports another module **only through its barrel** (`../content`, never `../content/content.service`). | The barrel is the contract; internals can change without breaking callers. |
| R2 | **No cycles** between modules, at Nest level or source level. | Cycles force `forwardRef`, hide initialisation-order bugs and block extraction. |
| R3 | `lib/` holds **infrastructure only**. Business rules live in the module that owns them; logic shared by several modules lives in the lowest module that owns the concept and is exported through its barrel. | Today half of `lib/` is domain code that every module reaches into, so ownership is unclear. |
| R4 | **Each Prisma model has one owning module** that writes it. Other modules read through the owner's service, or react to its domain events. Reads of `user` for display are allowed everywhere. | Invariants (counters, visibility, soft delete) are enforced in one place. |
| R5 | Controllers contain **no business logic and no Prisma**: validate, call one service method, return. | Logic becomes testable without HTTP, and reusable by workers. |
| R6 | Services throw **domain errors** (`DomainException` with a stable `code`); the global filter maps them to HTTP. New code must not throw Nest `HttpException`s from services. | Services stop depending on HTTP; error codes become part of the API contract. |
| R7 | Every module has unit tests for its services; a module with 0 specs is a finding. | |
| R8 | Workers live in the module that owns the work; `src/workers/` only for cross-module orchestration. | One place to look for a feature's async behaviour. |

## 2. Current state (16 Oct 2026, `development` @ ed1398d)

21 modules, ~207 routes, 80 Prisma models / 57 enums, 28 migrations, 85 spec files
(1,155 unit tests, all passing), lint: 0 errors, 554 warnings (all `no-explicit-any`).

### Dependency graph
See the Mermaid graph in [generated/module-map.md](generated/module-map.md). Solid arrows are
barrel imports (R1 compliant); dashed arrows are violations.

### Findings, ranked

| # | Severity | Finding | Rule | Where | Effort |
|---|---|---|---|---|---|
| F1 | High | **Domain logic in `lib/`**: 12 folders (`community`, `company-access`, `connections`, `content`, `matching`, `privacy`, `reports`, `verification`, `work`, `work-card`, `work-feed`, `ats`) used across 2-6 modules each. `content` alone imports 7 of them. **Partly addressed (9 Dec 2026)**: shared business rules now live in `src/domain/`, separate from the plumbing in `src/infra/`; moving each folder into its owning module is still open. | R3 | `src/domain/*` | M per folder |
| F2 | High | **Shared writes to Prisma models**: 28 models are touched by more than one module (`mediaAsset` by 9, `user` by 12, `post` by 4, `portfolio` by 4). Ownership is implicit. | R4 | module-map "Prisma models used by more than one module" | L (incremental) |
| F3 | Medium | **Cycle** `messaging → realtime → messaging` (source level). **Fixed**: `RealtimeEmitter` moved to `infra/realtime`. | R2 | `modules/realtime` imports messaging schemas; messaging deep-imports `realtime-emitter.service` | S |
| F4 | Medium | **Fixed** (schemas exported via barrels; ESLint now enforces R1 with rules that actually match). **Deep imports** bypassing barrels: `realtime/realtime-emitter.service` (identity, messaging, settings), `feed/schemas/feed.schema` (communities), `jobs/schemas/job.schema` (company), `messaging/schemas/message.schema` (realtime). | R1 | see module-map | S |
| F5 | Medium | **Services throw HTTP exceptions**: 326 `throw new` in modules, 317 of them Nest HTTP exceptions (89 NotFound, 78 BadRequest, 53 Forbidden, 43 Unprocessable, 41 Conflict); only 9 `DomainException`. Error codes are not stable for clients. | R6 | all modules | L (incremental, per module) |
| F6 | Medium | **Account deletion reaches into 7 other modules' tables** (`identity.service.ts` deletes saves, vouches, searches, topics, devices, ...). | R4 | `modules/identity/identity.service.ts:~130` | M: per-module `onUserDeleted` handlers or FK cascades |
| F7 | Medium | **Untested modules**: feed, notifications, search, works (1,447 LoC, 15 routes), canary. | R7 | | M |
| F8 | Low | **Legacy Clerk**: `lib/clerk/` module and the `users.clerk_id` column, which now stores every login subject (`local_admin`, `google_<sub>`, email users). The name is wrong and one column can't hold several identities per user (needed for account linking). **Names removed** (`SessionTokenService`, `SessionAuthGuard`, field `authSubject`); the column keeps its name. | — | `lib/clerk`, 126 references in 27 files | M (migration) |
| F9 | Low | **Workers split** between `src/workers/` and modules. `scheduler.worker` → events and `match-index.worker` → jobs moved (importing their own module's barrel from `src/workers` caused a load-order cycle). | R8 | | S |
| F10 | Low | **`any` types**: 554 lint warnings. | — | | L (incremental) |
| F11 | Low | `domain/ats` is imported by no module (only `workers/ats-scoring`). It belongs with jobs. | R3 | `src/domain/ats` | S |

Controllers are already thin (largest: `company.controller.ts`, 338 lines, mostly decorators and
DTO wiring), and only `health.controller.ts` uses Prisma directly (a DB ping, acceptable). R5 is
essentially met.

## 3. Cleanup plan (order, each step a small PR with tests, behaviour unchanged)

| Step | Change | Closes |
|---|---|---|
| 1 | Auth identities: `auth_identities` table (provider, subject) replaces the overloaded `clerk_id`, backfilled by migration; delete `lib/clerk`. Enables Google account linking. | F8 |
| 2 | Export `RealtimeEmitter`, the feed/jobs/message schemas through barrels; break the messaging↔realtime cycle by moving the shared message DTO into messaging's barrel and having realtime depend one way. | F3, F4 |
| 3 | Single-owner folders move into their module: **done** for `matching`→jobs and `work-feed`→works; `ats`→jobs follows when `ats-scoring.worker` moves into jobs (today `infra/queue` registers it). **Shared** domain helpers (`community`, `company-access`, `connections`, `content`, `privacy`, `reports`, `verification`, `work`, `work-card`) are used by modules that import each other (works → content, content → work-card), so moving them into one module creates cycles. **Decision needed**: a `src/domain/` layer for pure shared domain logic (no Nest modules, no queues), keeping `lib/` for infrastructure. ESLint boundary rule: done. | F1, F11 |
| 4 | Tests for feed, notifications, search, works. | F7 |
| 5 | Model ownership table (below) enforced by review; move cross-module writes behind owner services or events, starting with `mediaAsset` and `post`. | F2 |
| 6 | Account deletion via per-module handlers on a `user.deleted` domain event. | F6 |
| 7 | Domain error codes per module (`<module>.<reason>`), mapped by the global filter; the HTTP status of every route stays the same. | F5 |
| 8 | Move module-specific workers next to their module. | F9 |

### Model ownership (target)
| Owner | Models |
|---|---|
| identity | user, userSession, auth identities, userDevice |
| settings | userPrivacySettings, userNotificationSettings, userTopic |
| profile | userExperience, userSkill, role profiles |
| connections | userConnection, blocks |
| content | post, comment, postMedia, postSave, portfolio, portfolioContributor, reactions |
| works | workVouch, workSkill, work analytics |
| media | mediaAsset (others attach by id through MediaService) |
| communities | community, communityMember, invites, moderation |
| events | event, eventSave, attendees |
| jobs | job, jobApplication, jobSave, jobHide, résumés, preferences |
| company | company, members, interviews |
| messaging | conversation, message, participants |
| notifications | notification |
| search | userRecentSearch, search projections |
