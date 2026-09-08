# Hatch API — Complete Testing Guide

This guide covers how to set up, run, and understand every test in the Hatch backend, starting from a fresh clone.

---

## Quick Start (TL;DR)

Run this from a fresh clone to install, start infra, migrate the DB, start the backend, and run all tests:

```bash
npm install
cp .env.example .env
npx prisma generate
docker compose -f infra/docker/docker-compose.yml up -d
npx prisma migrate deploy
npm run dev &                # starts backend on http://localhost:3000 (background)
npm run lint && npm run typecheck && npm test && npm run test:integration
```

If the backend is already running and infra containers are already up (check with `docker ps`), just run:

```bash
npm test && npm run test:integration
```

See sections below for details, individual test commands, and troubleshooting.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Initial Setup](#2-initial-setup)
3. [Infrastructure (Docker)](#3-infrastructure-docker)
4. [Database Setup](#4-database-setup)
5. [Running All Tests](#5-running-all-tests)
6. [Unit Tests — Deep Dive](#6-unit-tests--deep-dive)
7. [Integration Tests — Deep Dive](#7-integration-tests--deep-dive)
8. [API Endpoint Reference](#8-api-endpoint-reference)
9. [Test Utilities & Factories](#9-test-utilities--factories)
10. [Manual API Testing (cURL)](#10-manual-api-testing-curl)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Prerequisites

| Tool    | Version | Why                                        |
| ------- | ------- | ------------------------------------------ |
| Node.js | 22+     | Runtime (matches Dockerfile.api)           |
| npm     | 10+     | Package manager                            |
| Docker  | 24+     | Postgres, Redis, MinIO, Mailhog containers |
| Git     | 2.40+   | Version control                            |

Make sure Docker Desktop is **running** before proceeding — integration tests spin up their own containers via Testcontainers, and the dev server needs the docker-compose services.

---

## 2. Initial Setup

### 2.1 Install dependencies

```bash
npm install
```

This installs all backend dependencies defined in `package.json` (NestJS, Prisma, Jest, Testcontainers, etc.).

### 2.2 Environment variables

```bash
cp .env.example .env
```

The `.env.example` ships with working defaults for local Docker services:

| Variable                | Default Value                                                     | Purpose                     |
| ----------------------- | ----------------------------------------------------------------- | --------------------------- |
| `NODE_ENV`              | `development`                                                     | Runtime mode                |
| `PORT`                  | `3000`                                                            | API server port             |
| `DATABASE_URL`          | `postgresql://hatch:hatch_dev@localhost:5433/hatch?schema=public` | Pooled DB connection        |
| `DIRECT_DATABASE_URL`   | `postgresql://hatch:hatch_dev@localhost:5433/hatch?schema=public` | Direct DB (migrations)      |
| `REDIS_CACHE_URL`       | `redis://localhost:6379`                                          | Cache Redis (LRU)           |
| `REDIS_QUEUE_URL`       | `redis://localhost:6380`                                          | Queue Redis (noeviction)    |
| `S3_BUCKET`             | `hatch-uploads`                                                   | MinIO bucket                |
| `S3_REGION`             | `ap-south-1`                                                      | S3 region                   |
| `S3_ENDPOINT`           | `http://localhost:9000`                                           | MinIO endpoint              |
| `S3_ACCESS_KEY_ID`      | `minioadmin`                                                      | MinIO access key            |
| `S3_SECRET_ACCESS_KEY`  | `minioadmin`                                                      | MinIO secret key            |
| `CLERK_SECRET_KEY`      | `sk_test_...`                                                     | Clerk auth secret           |
| `CLERK_PUBLISHABLE_KEY` | `pk_test_...`                                                     | Clerk publishable key       |
| `CLERK_WEBHOOK_SECRET`  | `whsec_...`                                                       | Svix webhook signing secret |
| `CLERK_JWT_KEY`         | _(empty)_                                                         | Clerk JWT verification key  |

**Note:** You must fill in real Clerk keys (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SECRET`) if you plan to test auth manually against the live Clerk service. For automated tests, Clerk is mocked — see [Test Utilities](#9-test-utilities--factories).

### 2.3 Generate Prisma client

```bash
npx prisma generate
```

This generates the typed Prisma client into `node_modules/.prisma/client` based on `prisma/schema.prisma`.

---

## 3. Infrastructure (Docker)

### 3.1 Start all services

```bash
docker compose -f infra/docker/docker-compose.yml up -d
```

This starts five containers:

| Service       | Image                | Host Port | Purpose                             |
| ------------- | -------------------- | --------- | ----------------------------------- |
| `postgres`    | `postgres:16-alpine` | 5433      | PostgreSQL database                 |
| `redis-cache` | `redis:7-alpine`     | 6379      | Cache Redis (allkeys-lru, 256mb)    |
| `redis-queue` | `redis:7-alpine`     | 6380      | Queue Redis (noeviction, 256mb)     |
| `minio`       | MinIO                | 9000/9001 | S3-compatible storage (API/Console) |
| `mailhog`     | Mailhog              | 1025/8025 | Email capture (SMTP/Web UI)         |

### 3.2 Verify containers are running

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

All five should show `Up` status.

### 3.3 Stop services (when done)

```bash
docker compose -f infra/docker/docker-compose.yml down
```

Add `-v` to also remove persistent volumes (wipes database data).

---

## 4. Database Setup

### 4.1 Run migrations

```bash
npx prisma migrate dev
```

This applies all migrations in `prisma/migrations/` to your local Postgres. The schema is defined in `prisma/schema.prisma`.

If you only need to deploy existing migrations (no new schema changes):

```bash
npx prisma migrate deploy
```

### 4.2 Seed data (optional)

```bash
npm run prisma:seed
```

Runs `prisma/seed.ts` to populate reference data.

### 4.3 Reset database (nuclear option)

```bash
npx prisma migrate reset
```

Drops the database, re-applies all migrations, and re-runs the seed.

---

## 5. Running All Tests

### 5.1 Lint & typecheck (no Docker needed)

```bash
npm run lint          # ESLint across src/ and test/
npm run typecheck     # tsc --noEmit
```

### 5.2 Unit tests (no Docker needed)

```bash
npm test
```

- Runs all `*.spec.ts` files
- Uses mocked dependencies (no real database/Redis)
- ~165 tests across 15 files
- Typically completes in 10-20 seconds

Run a single unit test file:

```bash
npx jest src/modules/profile/profile.service.spec.ts
```

Run tests matching a pattern:

```bash
npx jest --testPathPattern=connections
```

### 5.3 Integration tests (Docker required)

```bash
npm run test:integration
```

- Runs all `*.test.ts` files in `test/integration/`
- Spins up ephemeral Postgres + 2 Redis containers via Testcontainers (separate from docker-compose)
- 16 tests across 10 files
- Timeout: 60 seconds per test
- Typically completes in 60-120 seconds

Run a single integration test:

```bash
npm run test:integration -- test/integration/canary.test.ts
```

### 5.4 Run everything in sequence

```bash
npm run lint && npm run typecheck && npm test && npm run test:integration
```

This mirrors the CI pipeline defined in `.github/workflows/pr.yml`.

---

## 6. Unit Tests — Deep Dive

Unit tests use mocked dependencies — no Docker, no database, no network. They verify business logic in isolation.

### 6.1 Schema Validation Tests

These test Zod schemas that validate incoming request bodies.

| File                                                        | Tests | What's Validated                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/onboarding/schemas/onboarding.schema.spec.ts`  | 26    | profileBase (name length, avatar UUID), role (discriminated union: student/founder/professional/freelancer with field-specific rules), interests (min 3 topics, skip mode), communities (UUID array)  |
| `src/modules/profile/schemas/profile.schema.spec.ts`        | 18    | updateProfile (optional fields, length limits), experience (required jobTitle, date validation, employment/work-mode enums), education (date validation), skill (length), socialLink (platform + URL) |
| `src/modules/connections/schemas/connection.schema.spec.ts` | 9     | createConnection (UUID), updateConnection (accept/decline/withdraw enum), listConnections (state filter, cursor UUID)                                                                                 |
| `src/modules/settings/schemas/settings.schema.spec.ts`      | 5     | notificationSettings (boolean fields), interests (non-empty topics)                                                                                                                                   |

### 6.2 Controller Tests

Thin delegation tests — verify each controller method calls the correct service method with the correct arguments.

| File                                                     | Tests | Endpoints Covered                                                                                 |
| -------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------- |
| `src/modules/onboarding/onboarding.controller.spec.ts`   | 5     | PUT profile-base, POST role, POST interests, POST communities, POST complete                      |
| `src/modules/profile/profile.controller.spec.ts`         | 11    | GET profile, GET timeline, PATCH me, POST/DELETE experiences, educations, skills, social-links    |
| `src/modules/connections/connections.controller.spec.ts` | 6     | POST connections, PATCH/DELETE connections/:id, GET connections, POST/DELETE users/:id/block      |
| `src/modules/settings/settings.controller.spec.ts`       | 9     | GET/PUT notification settings, PUT/DELETE interests, POST export, POST delete, POST delete/cancel |

### 6.3 Service Tests

Business logic tests — the most important layer. Test error handling, event emission, capacity limits, and state transitions.

| File                                                  | Tests | Key Scenarios                                                                                                                                                                                       |
| ----------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/onboarding/onboarding.service.spec.ts`   | 16    | Username generation, step advancement, role-specific column promotion (founder→companyName, professional→careerGoals, etc.), student vs non-student routing, event emission on complete             |
| `src/modules/profile/profile.service.spec.ts`         | 18    | Connection state resolution (none/accepted), pagination with nextCursor, capacity limits (50 experiences, 20 educations, 50 skills, 10 social links), P2002 conflict handling, scoped deletes       |
| `src/modules/connections/connections.service.spec.ts` | 24    | Self-connect prevention, duplicate conflict, accept/decline/withdraw authorization rules, connection count increment/decrement, block/unblock lifecycle, list filtering with blocked-user exclusion |
| `src/modules/settings/settings.service.spec.ts`       | 9     | Default settings creation, upsert, bulk interest insert, account deletion/cancellation lifecycle                                                                                                    |

### 6.4 Worker Tests

| File                                              | Tests | What's Tested                                                                                               |
| ------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------- |
| `src/modules/profile/activity-log.worker.spec.ts` | 9     | Event type → display string mapping for 7 event types, skip events without actor_id, ignore unhandled types |

---

## 7. Integration Tests — Deep Dive

Integration tests boot a real NestJS app with real Postgres and Redis (via Testcontainers), but mock Clerk authentication.

### 7.1 How Integration Tests Work

Each test file:

1. **beforeAll**: Starts Testcontainers (Postgres + 2 Redis), runs `prisma db push`, creates a NestJS app with overridden `ClerkService`
2. **beforeEach**: Cleans DB state (deletes all users, etc.) and inserts fresh test fixtures
3. **Tests**: Uses `supertest` to make HTTP requests and assert responses + DB state
4. **afterAll**: Closes the NestJS app and stops containers

Auth mocking: `ClerkService` is replaced with `createMockClerkService(clerkUserId)` which returns a valid mock principal for any `Bearer mock-clerk-token` header.

### 7.2 Test Files

| #   | File                                                | Tests | What's Tested                                                                             |
| --- | --------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------- |
| 1   | `test/integration/migration.test.ts`                | 1     | Schema applies cleanly to a fresh database                                                |
| 2   | `test/integration/health.test.ts`                   | 2     | `GET /api/v1/health` → 200 + `{ status: 'ok' }`; `GET /api/v1/ready` → 200                |
| 3   | `test/integration/webhook.test.ts`                  | 2     | Clerk webhook with valid Svix signature creates user; invalid signature → 400             |
| 4   | `test/integration/canary.test.ts`                   | 3     | Authed POST → 200 with idempotency dedup; invalid body → 422; no auth → 401               |
| 5   | `test/integration/event-bus.test.ts`                | 1     | Domain event routes through BullMQ dispatcher to notification fan-out worker              |
| 6   | `test/integration/notification-idempotency.test.ts` | 1     | Redelivered events don't double-increment notification aggregateCount                     |
| 7   | `test/integration/onboarding.test.ts`               | 1     | Full 5-step onboarding flow: profile-base → role → interests → communities → complete     |
| 8   | `test/integration/connections.test.ts`              | 2     | Request+accept lifecycle; self-connection → 409; requester can't accept own request → 403 |
| 9   | `test/integration/profile.test.ts`                  | 2     | Fetch profile by username; add+delete experience with DB verification                     |
| 10  | `test/integration/settings.test.ts`                 | 1     | Update notification settings; request deletion → cancel deletion lifecycle                |

### 7.3 Running Specific Suites

```bash
# Just the health check
npm run test:integration -- test/integration/health.test.ts

# Just the onboarding flow
npm run test:integration -- test/integration/onboarding.test.ts

# Multiple specific files
npm run test:integration -- test/integration/connections.test.ts test/integration/profile.test.ts
```

---

## 8. API Endpoint Reference

All routes are prefixed with `/api/v1`. Swagger docs available at `/api/docs` when the dev server is running.

### Health (no auth)

| Method | Path             | Description                                            |
| ------ | ---------------- | ------------------------------------------------------ |
| GET    | `/api/v1/health` | Liveness probe — returns `{ status: 'ok', timestamp }` |
| GET    | `/api/v1/ready`  | Readiness probe — checks Postgres + Redis health       |

### Identity / Auth

| Method | Path                               | Auth         | Description                             |
| ------ | ---------------------------------- | ------------ | --------------------------------------- |
| GET    | `/api/v1/auth/me`                  | Bearer token | Current user profile + routing decision |
| GET    | `/api/v1/auth/sessions`            | Bearer token | List active Clerk sessions              |
| DELETE | `/api/v1/auth/sessions/:sessionId` | Bearer token | Revoke a session                        |

### Webhooks (no auth — Svix signature verified)

| Method | Path                     | Description                                               |
| ------ | ------------------------ | --------------------------------------------------------- |
| POST   | `/api/v1/webhooks/clerk` | Clerk webhook receiver (user.created, user.updated, etc.) |

### Onboarding (auth required, skips onboarding check)

| Method | Path                              | Body                                       | Description                                                |
| ------ | --------------------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| PUT    | `/api/v1/onboarding/profile-base` | `{ firstName, lastName, avatarMediaId? }`  | Step 1: Set name                                           |
| POST   | `/api/v1/onboarding/role`         | `{ role, ...roleFields }`                  | Step 2: Set role (student/founder/professional/freelancer) |
| POST   | `/api/v1/onboarding/interests`    | `{ topics: string[] }` or `{ skip: true }` | Step 3: Pick interests (min 3)                             |
| POST   | `/api/v1/onboarding/communities`  | `{ communityIds: string[] }`               | Step 4: Join communities                                   |
| POST   | `/api/v1/onboarding/complete`     | _(empty)_                                  | Step 5: Finalize onboarding                                |

### Profile

| Method | Path                                             | Auth         | Description                                            |
| ------ | ------------------------------------------------ | ------------ | ------------------------------------------------------ |
| GET    | `/api/v1/profiles/:username`                     | Bearer token | View profile by username                               |
| GET    | `/api/v1/profiles/:username/timeline-activities` | Bearer token | Paginated activity timeline                            |
| PATCH  | `/api/v1/profiles/me`                            | Bearer token | Update own profile (headline, aboutMe, pronouns, etc.) |
| POST   | `/api/v1/profiles/me/experiences`                | Bearer token | Add work experience (max 50)                           |
| DELETE | `/api/v1/profiles/me/experiences/:id`            | Bearer token | Delete experience                                      |
| POST   | `/api/v1/profiles/me/educations`                 | Bearer token | Add education (max 20)                                 |
| DELETE | `/api/v1/profiles/me/educations/:id`             | Bearer token | Delete education                                       |
| POST   | `/api/v1/profiles/me/skills`                     | Bearer token | Add skill (max 50)                                     |
| DELETE | `/api/v1/profiles/me/skills/:skill`              | Bearer token | Delete skill                                           |
| POST   | `/api/v1/profiles/me/social-links`               | Bearer token | Add social link (max 10)                               |
| DELETE | `/api/v1/profiles/me/social-links/:platform`     | Bearer token | Delete social link                                     |

### Connections

| Method | Path                      | Auth         | Description                                   |
| ------ | ------------------------- | ------------ | --------------------------------------------- |
| POST   | `/api/v1/connections`     | Bearer token | Send connection request                       |
| PATCH  | `/api/v1/connections/:id` | Bearer token | Accept, decline, or withdraw request          |
| DELETE | `/api/v1/connections/:id` | Bearer token | Remove an accepted connection                 |
| GET    | `/api/v1/connections`     | Bearer token | List connections (filter by state, paginated) |
| POST   | `/api/v1/users/:id/block` | Bearer token | Block a user                                  |
| DELETE | `/api/v1/users/:id/block` | Bearer token | Unblock a user                                |

### Settings

| Method | Path                                     | Auth         | Description                     |
| ------ | ---------------------------------------- | ------------ | ------------------------------- |
| GET    | `/api/v1/settings/notifications`         | Bearer token | Get notification preferences    |
| PUT    | `/api/v1/settings/notifications`         | Bearer token | Update notification preferences |
| PUT    | `/api/v1/settings/interests`             | Bearer token | Update interest topics          |
| DELETE | `/api/v1/settings/interests/:topicName`  | Bearer token | Remove one interest             |
| POST   | `/api/v1/settings/account/export`        | Bearer token | Request data export             |
| POST   | `/api/v1/settings/account/delete`        | Bearer token | Request account deletion        |
| POST   | `/api/v1/settings/account/delete/cancel` | Bearer token | Cancel pending deletion         |

### Notifications

| Method | Path                                  | Auth         | Description                                                 |
| ------ | ------------------------------------- | ------------ | ----------------------------------------------------------- |
| GET    | `/api/v1/notifications`               | Bearer token | List notifications (filter by category, datePreset, cursor) |
| GET    | `/api/v1/notifications/unread-counts` | Bearer token | Get unread notification counts                              |
| PUT    | `/api/v1/notifications/mark-read`     | Bearer token | Mark notifications as read                                  |

### Media

| Method | Path                         | Auth         | Description                              |
| ------ | ---------------------------- | ------------ | ---------------------------------------- |
| POST   | `/api/v1/media/presign`      | Bearer token | Get presigned S3 upload URL              |
| POST   | `/api/v1/media/:id/complete` | Bearer token | Mark upload complete, trigger validation |

### Canary (test/debug)

| Method | Path             | Auth         | Description                        |
| ------ | ---------------- | ------------ | ---------------------------------- |
| POST   | `/api/v1/canary` | Bearer token | Emit a test event to the event bus |

**Total: 35 endpoints across 10 controllers.**

---

## 9. Test Utilities & Factories

### 9.1 Clerk Auth Mock — `test/factories/token.factory.ts`

Used by integration tests to bypass real Clerk authentication.

```typescript
import { createMockClerkService } from '../factories/token.factory';

// In test setup:
const clerkUserId = createMockClerkUserId(); // returns "clerk_test_<uuidv7>"
const mockClerk = createMockClerkService(clerkUserId);

// Override in NestJS test module:
moduleBuilder.overrideProvider(ClerkService).useValue(mockClerk);

// In test requests — use this exact header:
await request(app.getHttpServer())
  .get('/api/v1/profiles/someone')
  .set('Authorization', 'Bearer mock-clerk-token')
  .expect(200);
```

### 9.2 Prisma Mock — `test/factories/prisma-mock.factory.ts`

Used by unit tests to mock database operations.

```typescript
import { createMockPrismaService } from '../factories/prisma-mock.factory';

const prisma = createMockPrismaService();

// Every model has jest.fn() stubs:
prisma.user.findUnique.mockResolvedValue({ id: '...', ... });
prisma.userConnection.create.mockResolvedValue({ ... });

// $transaction executes its callback with the same mock:
prisma.$transaction.mockImplementation((cb) => cb(prisma));
```

### 9.3 Event Dispatcher Mock — `test/factories/event-dispatcher-mock.factory.ts`

Used by unit tests to verify domain events are emitted.

```typescript
import { createMockEventDispatcher } from '../factories/event-dispatcher-mock.factory';

const dispatcher = createMockEventDispatcher();

// After calling a service method:
expect(dispatcher.emit).toHaveBeenCalledWith(
  expect.objectContaining({ type: 'connection.accepted' }),
);
```

### 9.4 Testcontainers Setup — `test/setup/test-containers.ts`

Manages ephemeral Docker containers for integration tests. Each test suite gets:

- Fresh `postgres:16-alpine` (database: `hatch_test`)
- Two `redis:7-alpine` instances (cache with LRU, queue with noeviction)
- Auto-applied Prisma schema via `prisma db push`
- Environment variables set automatically (`DATABASE_URL`, `REDIS_CACHE_URL`, `REDIS_QUEUE_URL`)

---

## 10. Manual API Testing (cURL)

Start the dev server first:

```bash
npm run dev    # starts on http://localhost:3000
```

### Health check (no auth needed)

```bash
curl http://localhost:3000/api/v1/health
# → {"status":"ok","timestamp":"2026-07-06T..."}

curl http://localhost:3000/api/v1/ready
# → {"status":"ok","info":{"prisma":{"status":"up"},"redis":{"status":"up"}},...}
```

### Swagger docs

Open in browser: `http://localhost:3000/api/docs`

### Authenticated requests

All non-public endpoints require a valid Clerk JWT token in the `Authorization` header:

```bash
curl -H "Authorization: Bearer <your-clerk-jwt>" \
     http://localhost:3000/api/v1/auth/me
```

To get a JWT:

1. Sign in via the Expo frontend (Google OAuth through Clerk)
2. Extract the session token from the client
3. Use it in the `Authorization: Bearer <token>` header

### Example: Full onboarding flow

```bash
TOKEN="Bearer <your-clerk-jwt>"

# Step 1: Profile base
curl -X PUT http://localhost:3000/api/v1/onboarding/profile-base \
  -H "Authorization: $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Jane","lastName":"Doe"}'

# Step 2: Role
curl -X POST http://localhost:3000/api/v1/onboarding/role \
  -H "Authorization: $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"role":"professional","jobTitle":"Engineer","companyName":"Acme","careerGoals":["leadership"]}'

# Step 3: Interests
curl -X POST http://localhost:3000/api/v1/onboarding/interests \
  -H "Authorization: $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"topics":["ai","web3","design"]}'

# Step 4: Communities
curl -X POST http://localhost:3000/api/v1/onboarding/communities \
  -H "Authorization: $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"communityIds":[]}'

# Step 5: Complete
curl -X POST http://localhost:3000/api/v1/onboarding/complete \
  -H "Authorization: $TOKEN"
```

### Example: Connection flow

```bash
# Send request (targetUserId is the other user's ID)
curl -X POST http://localhost:3000/api/v1/connections \
  -H "Authorization: $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"targetUserId":"<uuid>"}'

# Accept (as the recipient)
curl -X PATCH http://localhost:3000/api/v1/connections/<connection-id> \
  -H "Authorization: $RECIPIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"accept"}'

# List connections
curl http://localhost:3000/api/v1/connections \
  -H "Authorization: $TOKEN"
```

---

## 11. Troubleshooting

### "Can't reach database server at localhost:5433"

Docker containers aren't running. Start them:

```bash
docker compose -f infra/docker/docker-compose.yml up -d
```

### Prisma advisory lock timeout (P1002)

A previous Prisma process crashed and left a lock. Connect to Postgres and kill stale sessions:

```bash
docker exec docker-postgres-1 psql -U hatch -d hatch -c \
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='hatch' AND pid != pg_backend_pid();"
```

Then retry your migration command.

### EPERM: operation not permitted (Prisma generate on Windows/OneDrive)

OneDrive or another process is locking the Prisma engine DLL. Fix:

1. Find the locking process:
   ```powershell
   Get-Process | Where-Object { $_.Modules.FileName -match "query_engine" } | Select-Object Id, ProcessName
   ```
2. Kill it:
   ```powershell
   Stop-Process -Id <pid> -Force
   ```
3. Retry:
   ```bash
   npx prisma generate
   ```

### Integration tests hang or timeout

- Ensure Docker Desktop is running
- Check for stale node processes:
  ```powershell
  Get-Process node | Where-Object { $_.CommandLine -match "jest" } | Stop-Process -Force
  ```
- Increase timeout if containers are slow to start (configured in `jest.integration.config.ts`, default 60s)

### Port already in use (3000)

Another server instance is running. Find and kill it:

```powershell
Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess | Stop-Process -Force
```

### Tests pass locally but fail in CI

The CI pipeline (`.github/workflows/pr.yml`) runs in order: lint → typecheck → unit tests → integration tests → prisma migrate deploy → docker build. Make sure all steps pass locally:

```bash
npm run lint && npm run typecheck && npm test && npm run test:integration
```
