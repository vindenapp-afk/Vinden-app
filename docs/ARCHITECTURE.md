# System architecture

Deeper design documents: [HLD](architecture/HLD.md) (topology, scalability, reliability, security, deployment) · [LLD](architecture/LLD.md) (request pipeline, events, consumers, realtime, data conventions) · [dev stack runbook](deployment/dev-stack.md) (run the whole system locally, fault drills).

This describes the current working implementation, not a deployed production topology. Product context: [PROJECT](PROJECT.md); commands: [DEVELOPMENT](DEVELOPMENT.md); unresolved risks: [QUALITY](QUALITY.md).

## System map

```mermaid
flowchart LR
  Web[React browser client] -->|HTTP /api/v1| API[NestJS API]
  Mobile[Expo client] -->|HTTP /api/v1| API
  Web <-->|Socket.IO| API
  Mobile <-->|Socket.IO| API
  API --> SQL[(PostgreSQL / pgvector)]
  API --> Cache[(Cache Redis)]
  API --> Queue[(Queue Redis / BullMQ)]
  SQL -->|Outbox relay| Worker[NestJS workers]
  Queue --> Worker
  Worker --> SQL
  Worker --> AI[Private FastAPI sidecar]
  AI --> Providers[Configured AI / evidence providers]
  API -->|Presign and metadata| Storage[MinIO / S3]
  Web -->|Direct upload| Storage
  Mobile -->|Direct upload| Storage
  Worker --> Delivery[SMTP / push providers]
```

The NestJS backend is a modular monolith, not a fleet of independently deployed domain services. `PROCESS_ROLE=api`, `worker`, or `all` selects runtime responsibilities. Local development defaults to `all`; infrastructure source supports separate API/worker scaling. The SQL outbox is relayed into queues; it does not make all domain effects exactly-once.

## Clients and shared code

| Layer | Source | Responsibilities |
|---|---|---|
| Browser routes/screens | `frontend/src/App.jsx`, `frontend/src/features/` | React Router, lazy screens, Radix UI and responsive browser shell |
| Expo routes/screens | `mobile/app/`, `mobile/src/features/` | Expo Router, native lifecycle, permissions and platform-specific screens |
| Auth state | Each client's `src/state/AuthProvider` | Session bootstrap/refresh, route decision, expiry/offline handling and account isolation |
| Shared networking | `packages/api/src/client.ts` | Bearer tokens, cancellation/deadlines, operation keys and upload requests |
| Shared data hooks | `packages/api/src/*.hooks.ts` | TanStack Query keys, pagination, response mapping and mutation invalidation |
| Native UI | `design-system/src/`, `mobile/src/components/` | Token-based primitives, native components and exported SVG paths |
| Browser UI | `frontend/src/components/` | Web-specific components; generated subset of the same reference SVG paths |

The fetch client injects token access rather than owning credential storage. Web stores its token in localStorage; native uses SecureStore. Session scopes abort stale requests and prevent responses from a former account updating current state. TanStack Query caches are cleared/scoped on account transitions. API deadlines default to 30 seconds and uploads to 120 seconds. Do not infer that every UI mutation safely retries: operation journals and endpoint semantics must be checked first.

Fonts use bundled Inter fallbacks. Licensed Graphik assets are not supplied. Exact design alignment cannot be inferred from font family aliases, token checks, or successful compilation.

## Backend modules and request flow

`backend/src/app.module.ts` composes configuration, DB, cache, storage, queue, auth and telemetry with these domain modules:

| Domain | Main responsibility |
|---|---|
| Identity / onboarding / profile / connections / settings | Accounts, sessions, onboarding, profile and social graph, preferences and lifecycle |
| Content / feed / search / works / verification | Publishing, engagement, retrieval, work evidence and verification |
| Communities / events | Membership/roles/moderation, community activity, hosting and capacity |
| Jobs / company | Opportunities, applications, résumé parsing, recruiting and interviews |
| Messaging / realtime / notifications | Conversation access, message persistence, sockets, delivery and unread state |
| Media / health / canary | Upload lifecycle, operational probes and diagnostics |

Global HTTP flow: request ID/redacted logger → auth guard → onboarding guard → rate limit/idempotency/metrics interceptors → Zod validation/controller → service/Prisma → response/error filter. Domain services must perform object-level ownership, membership and role checks; a valid session alone is not authorization. Cross-module imports use public barrels. DTO schemas and controller decorators, not old stage documents, define the implemented API contract.

## Authentication and authorization

Local HS256 JWTs are signed/verified through Web Crypto and linked to SQL `UserSession` records. Current issuance/verification enforces session lifecycle, revocation and expiry. Email signup uses OTP; reset invalidates existing sessions. Google ID-token exchange is optional and verifies against configured audience/JWKS. There is no current Clerk SDK dependency or required Clerk account; `ClerkService`, `clerkId` and related guard names are retained legacy identifiers. They do not establish an active Clerk integration.

Public registration/login/reset routes bypass session checks. `/auth/me` is allowed during onboarding and returns the server's route decision. Other domain access depends on onboarding and per-resource rules. Local load-test bypass is explicitly gated; configuration refuses it in production. Web localStorage tokens remain exposed to successful same-origin XSS, so rendered content and dependency security matter.

## Data model and persistence

The authoritative schema is [Prisma](../backend/prisma/schema.prisma) plus [SQL migrations](../backend/prisma/migrations/). IDs are generally UUIDv7; timestamps and soft deletion are used widely. Consult actual model relations rather than assuming every foreign key cascades.

| Data family | Examples / role |
|---|---|
| Account/social | Users, sessions, role/profile records, preferences, connections/blocks |
| Content/evidence | Posts/blogs/portfolios, media, reactions/comments/saves/reposts, works/vouches, verification results/skills |
| Groups/activities | Communities/members/invites/moderation, events/attendees/waitlists |
| Recruiting | Companies/roles, jobs/preferences, applications/résumés, interviews |
| Communications | Conversations/participants/messages/read state, notifications/devices |
| Operational | Domain outbox, idempotency records, consumer receipts, dead-letter records, search/vector projections |

PostgreSQL/pgvector supports job vectors; Pinecone Inference provides embeddings when configured, **not** the authoritative vector index. Search projections are asynchronous. Search post results now authorize against live visibility/publication/deletion state to prevent a stale index exposing newly private content. Other projection ordering and domain access require their own checks.

## Writes and background processing

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant D as PostgreSQL
  participant Q as BullMQ
  participant W as Consumer
  C->>A: Authorized mutation + operation key
  A->>D: Validate and persist
  Note over A,D: Covered paths record operation/outbox in transaction
  D-->>A: Commit
  A-->>C: Result
  A->>Q: Relay pending outbox event
  Q->>W: Deliver / retry
  W->>D: Effect + receipt where implemented
  Note over W,D: Receipt coverage varies by consumer
```

HTTP operation keys are scoped to identity and request semantics, with durable SQL records on protected paths. Cache Redis is separate from queue Redis; queue persistence uses AOF/noeviction locally. Losing queue Redis can still lose delivered/scheduled jobs: delivered outbox rows are not automatically reconstructed as a complete queue backup.

Counters, activity logs and community analytics use transactional SQL consumer receipts. ATS deterministic scoring and search indexing bypass premature Redis claims and can rerun. Résumé parsing commits guarded result transitions with its follow-up outbox event. Some notification/push/export/verification consumers still use a Redis marker before completing the effect; a process death can suppress unfinished work. There is no universal exactly-once claim. Historical receipt rollout and journal retention remain operational decisions.

## APIs and external services

All application HTTP routes use `/api/v1`. Swagger is generated from the running application at `/api/docs`; schemas/controllers and `packages/api` show bodies and pagination. Core route families include `/auth`, `/onboarding`, `/profiles`, `/connections`, `/settings`, `/media`, `/posts`, `/feed`, `/search`, `/communities`, `/events`, `/works`, `/jobs`, company recruiting and messaging/notifications. Verify exact paths in their controllers—this list is an orientation, not an endpoint catalog.

Health: `GET /api/v1/health`; readiness: `GET /api/v1/ready`. Session list/revocation and logout use the identity controller. Media uses **POST** `/media/presign` followed by direct storage upload and **POST** `/media/:id/complete`. Metrics use a separate private port (default 9464), not the public API path.

The private FastAPI service checks `X-Service-Token`, is stateless/DB-less, and exposes résumé/verification/embedding functionality. Provider settings are in [its config](../backend/ai-service/app/config.py). Optional Groq, Google metadata and Pinecone credentials live server-side. Missing embedding configuration degrades matching to lexical behavior. Verification extraction/scoring behavior is defined by [backend verification libraries](../backend/src/lib/verification/) and sidecar adapters, not speculative research plans. External calls can repeat after crashes and incur provider charges.

## Runtime, telemetry and tradeoffs

Local Compose runs PostgreSQL/pgvector, Redis cache/queue, MinIO/bucket setup, MailHog and the AI sidecar; the API and both clients are separate host processes. The optional observability profile supplies Prometheus, Alertmanager, Tempo and Grafana. Pino logs redact sensitive headers; OpenTelemetry/Sentry are configuration-dependent.

Terraform under `infra/terraform/` describes AWS ECS, private service discovery, cache/queue Redis, storage/CDN and external Postgres configuration. It requires immutable image digests in reviewed environments. This is infrastructure source, **not evidence that production is provisioned or safe**. Nested package workflows are inert at the repository root; current CI lives in [the root workflow](../.github/workflows/ci.yml). Build-image dependencies use the backend-specific lockfile, while workspace development uses the root lockfile.

Key tradeoffs: modular monolith reduces deployment coordination; asynchronous effects improve request latency but complicate recovery; shared hooks reduce client drift without eliminating UI divergence; direct storage uploads reduce API bandwidth but require reachable signed hosts and correct CORS. Decision history: [DECISIONS](DECISIONS.md).
