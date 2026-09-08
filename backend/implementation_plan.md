# Hatch — Stage 0: Foundation & Scaffolding — Vibe-Codable Implementation Plan

> **Source documents:** [Hatch_Architecture.md](file:///wsl.localhost/Arch/home/denji/work/init-hatch/Hatch_Architecture.md), [Hatch_Development_Plan.md](file:///wsl.localhost/Arch/home/denji/work/init-hatch/Hatch_Development_Plan.md), [Hatch_Tech_Stack_and_Procurement.md](file:///wsl.localhost/Arch/home/denji/work/init-hatch/Hatch_Tech_Stack_and_Procurement.md)
>
> **Goal:** A deployable, observable, *empty* application — the full request-lifecycle spine, all infra primitives provisioned, CI/CD green, local dev reproducible. **No product feature ships** — but every later stage depends on this.

---

## Resolved Decisions

| Decision | Choice |
|---|---|
| **Project structure** | **Single folder** — no monorepo. Backend (NestJS) + frontend in the same `hatch-app/` repo. No Turborepo, no pnpm workspaces. |
| **DB host (staging/prod)** | **Neon** — serverless Postgres with branch-per-PR support. Local dev uses docker-compose Postgres. |
| **Cloud compute** | **AWS ECS on Fargate** — Mumbai `ap-south-1` |
| **IaC tool** | **Terraform** |
| **Repo name** | `hatch-app` — frontend and backend coexist |
| **OTel backend** | **stdout (dev) + Sentry (staging/prod)** |
| **UUID generation** | **`uuidv7` npm package** (app-side generation) |

---

## Project Structure (no monorepo)

Since backend and frontend live in the same project folder, the structure is a **single NestJS app** with shared library code organized under `src/lib/`:

```
hatch-app/
├── src/                          # NestJS backend
│   ├── main.ts                   # entry point
│   ├── tracing.ts                # OTel SDK init (imported first)
│   ├── app.module.ts             # root module
│   │
│   ├── modules/                  # domain modules (one dir per bounded context)
│   │   ├── health/
│   │   ├── canary/               # Stage 0 proof-of-lifecycle
│   │   ├── identity/             # Stage 1
│   │   ├── onboarding/           # Stage 2
│   │   ├── profile/              # Stage 2
│   │   ├── connections/          # Stage 2
│   │   ├── content/              # Stage 3
│   │   ├── messaging/            # Stage 4
│   │   ├── communities/          # Stage 5
│   │   ├── events/               # Stage 6
│   │   ├── jobs/                 # Stage 7
│   │   ├── company/              # Stage 8
│   │   ├── notifications/        # Stage 1
│   │   ├── media/                # Stage 1
│   │   └── search/               # Stage 3
│   │
│   ├── common/                   # cross-cutting concerns (guards, interceptors, filters, decorators)
│   │   ├── guards/
│   │   │   └── auth.guard.ts
│   │   ├── interceptors/
│   │   │   ├── rate-limit.interceptor.ts
│   │   │   └── idempotency.interceptor.ts
│   │   ├── filters/
│   │   │   └── http-exception.filter.ts
│   │   ├── decorators/
│   │   │   ├── public.decorator.ts
│   │   │   └── current-user.decorator.ts
│   │   ├── middleware/
│   │   │   └── request-id.middleware.ts
│   │   └── exceptions/
│   │       └── domain.exception.ts
│   │
│   ├── lib/                      # shared libraries (replaces packages/* from monorepo)
│   │   ├── config/               # 12-factor config loader
│   │   │   ├── config.module.ts
│   │   │   ├── config.service.ts
│   │   │   └── config.schema.ts
│   │   ├── db/                   # Prisma service + transaction helpers
│   │   │   ├── db.module.ts
│   │   │   ├── prisma.service.ts
│   │   │   ├── transaction.helper.ts
│   │   │   └── raw-query.helper.ts
│   │   ├── redis/                # Cache Redis (LRU) helpers
│   │   │   ├── redis.module.ts
│   │   │   ├── redis.provider.ts
│   │   │   ├── rate-limiter.ts
│   │   │   ├── idempotency.store.ts
│   │   │   └── pubsub.ts
│   │   ├── queue/                # BullMQ + dispatcher
│   │   │   ├── queue.module.ts
│   │   │   ├── queues.ts
│   │   │   ├── event-dispatcher.service.ts
│   │   │   ├── dispatcher.worker.ts
│   │   │   ├── idempotent-handler.ts
│   │   │   └── delayed-job.helper.ts
│   │   ├── domain/               # shared domain types + event envelope
│   │   │   ├── events/
│   │   │   │   ├── event-envelope.ts
│   │   │   │   └── event-factory.ts
│   │   │   └── index.ts
│   │   └── storage/              # S3 + presign + CDN URL
│   │       ├── storage.module.ts
│   │       ├── storage.service.ts
│   │       └── index.ts
│   │
│   └── workers/                  # BullMQ consumer workers (run in same process or separate)
│       ├── dispatcher.worker.ts
│       └── sample.worker.ts
│
├── prisma/                       # Prisma schema + migrations
│   ├── schema.prisma
│   ├── seed.ts
│   └── migrations/
│
├── test/                         # test infrastructure
│   ├── setup/
│   │   └── test-containers.ts
│   ├── factories/
│   │   ├── user.factory.ts
│   │   └── token.factory.ts
│   └── integration/
│       ├── canary.test.ts
│       ├── health.test.ts
│       ├── event-bus.test.ts
│       └── migration.test.ts
│
├── frontend/                     # React Native / Flutter (out of Stage 0 scope)
│   └── .gitkeep
│
├── infra/
│   ├── docker/
│   │   ├── docker-compose.yml
│   │   ├── docker-compose.test.yml
│   │   ├── Dockerfile.api
│   │   └── Dockerfile.workers
│   ├── terraform/
│   │   ├── environments/
│   │   │   ├── staging/
│   │   │   └── production/
│   │   └── modules/
│   │       ├── vpc/
│   │       ├── neon/              # Neon DB provisioning
│   │       ├── elasticache/
│   │       ├── s3/
│   │       ├── ecr/
│   │       ├── ecs/
│   │       └── secrets-manager/
│   └── deploy/
│
├── scripts/
│   └── dev.sh
│
├── .github/
│   ├── workflows/
│   │   ├── pr.yml
│   │   └── deploy.yml
│   └── CODEOWNERS
│
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── nest-cli.json
├── jest.config.ts
├── eslint.config.mjs
├── .prettierrc
├── .editorconfig
├── .nvmrc
├── .env.example
├── .env.development
├── .gitignore
└── commitlint.config.js
```

---

## Proposed Changes — Task-by-Task Breakdown

Workstreams 1–3 are **sequential**. Workstreams 4–7 can be **parallelized** once WS3 is done.

```
WS1: Repo & Tooling ──► WS2: App Skeleton ──► WS3: DB Layer (Prisma)
                                                    │
                                    ┌───────────────┼───────────────┬───────────────┐
                                    ▼               ▼               ▼               ▼
                              WS4: Cache      WS5: Queue       WS6: Object     WS7: Request
                              Redis           + Event Bus      Storage          Lifecycle +
                              Helpers                                           Observability
                                    │               │               │               │
                                    └───────────────┴───────────────┴───────────────┘
                                                    │
                                                    ▼
                                        WS8: CI/CD + Local Dev + Tests
```

---

## WS1 — Repo & Tooling

> Sets up the project, tooling, and conventions. Everything else builds on this.

---

### WS1.1 — Initialize the project

**What:** Create the `hatch-app` project as a standard npm project (no monorepo tooling).

**How:**
1. `npm init -y` at the project root.
2. Set `package.json` fields:
   ```json
   {
     "name": "hatch-app",
     "version": "0.0.1",
     "private": true,
     "scripts": {
       "build": "nest build",
       "dev": "nest start --watch",
       "start": "node dist/main.js",
       "start:debug": "nest start --debug --watch",
       "lint": "eslint \"{src,test}/**/*.ts\"",
       "lint:fix": "eslint \"{src,test}/**/*.ts\" --fix",
       "format": "prettier --write \"src/**/*.ts\" \"test/**/*.ts\"",
       "test": "jest",
       "test:integration": "jest --config jest.integration.config.ts",
       "typecheck": "tsc --noEmit",
       "prisma:migrate": "npx prisma migrate dev",
       "prisma:deploy": "npx prisma migrate deploy",
       "prisma:generate": "npx prisma generate",
       "prisma:seed": "ts-node prisma/seed.ts"
     }
   }
   ```
3. Create `tsconfig.json`:
   ```json
   {
     "compilerOptions": {
       "module": "commonjs",
       "declaration": true,
       "removeComments": true,
       "emitDecoratorMetadata": true,
       "experimentalDecorators": true,
       "allowSyntheticDefaultImports": true,
       "target": "ES2022",
       "sourceMap": true,
       "outDir": "./dist",
       "rootDir": "./",
       "baseUrl": "./",
       "incremental": true,
       "skipLibCheck": true,
       "strict": true,
       "strictNullChecks": true,
       "noImplicitAny": true,
       "forceConsistentCasingInFileNames": true,
       "noFallthroughCasesInSwitch": true,
       "resolveJsonModule": true,
       "esModuleInterop": true,
       "paths": {
         "@modules/*": ["src/modules/*"],
         "@common/*": ["src/common/*"],
         "@lib/*": ["src/lib/*"],
         "@workers/*": ["src/workers/*"]
       }
     },
     "include": ["src/**/*", "test/**/*", "prisma/**/*"],
     "exclude": ["node_modules", "dist"]
   }
   ```
4. Create `tsconfig.build.json`:
   ```json
   {
     "extends": "./tsconfig.json",
     "exclude": ["node_modules", "test", "dist", "**/*spec.ts"]
   }
   ```
5. Create `nest-cli.json`:
   ```json
   {
     "$schema": "https://json.schemastore.org/nest-cli",
     "collection": "@nestjs/schematics",
     "sourceRoot": "src",
     "compilerOptions": {
       "deleteOutDir": true
     }
   }
   ```
6. Create the full directory skeleton with `.gitkeep` files.

**Files created:**
- `[NEW] package.json`
- `[NEW] tsconfig.json`
- `[NEW] tsconfig.build.json`
- `[NEW] nest-cli.json`
- All skeleton directories with `.gitkeep`

**Done when:** `npm install` succeeds; the directory structure exists.

---

### WS1.2 — Linting, formatting & pre-commit hooks

**What:** ESLint (flat config) + Prettier + Husky + lint-staged + commitlint (conventional commits).

**How:**
1. Install:
   ```bash
   npm i -D eslint @eslint/js typescript-eslint prettier eslint-config-prettier
   npm i -D husky lint-staged @commitlint/cli @commitlint/config-conventional
   ```
2. Create `eslint.config.mjs` (flat config):
   ```js
   import eslint from '@eslint/js';
   import tseslint from 'typescript-eslint';
   import prettierConfig from 'eslint-config-prettier';

   export default tseslint.config(
     eslint.configs.recommended,
     ...tseslint.configs.recommended,
     prettierConfig,
     {
       rules: {
         '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
         '@typescript-eslint/explicit-function-return-type': 'off',
         '@typescript-eslint/no-explicit-any': 'warn',
       },
     },
     { ignores: ['dist/', 'node_modules/', 'frontend/', 'infra/'] },
   );
   ```
3. Create `.prettierrc`:
   ```json
   {
     "singleQuote": true,
     "trailingComma": "all",
     "semi": true,
     "printWidth": 100,
     "tabWidth": 2
   }
   ```
4. `npx husky init` → configure:
   - `.husky/pre-commit` → `npx lint-staged`
   - `.husky/commit-msg` → `npx commitlint --edit $1`
5. Add to `package.json`:
   ```json
   "lint-staged": {
     "*.{ts,tsx}": ["eslint --fix", "prettier --write"],
     "*.{json,md,yaml,yml}": ["prettier --write"]
   }
   ```
6. Create `commitlint.config.js`:
   ```js
   module.exports = { extends: ['@commitlint/config-conventional'] };
   ```

**Files created:**
- `[NEW] eslint.config.mjs`
- `[NEW] .prettierrc`
- `[NEW] commitlint.config.js`
- `[NEW] .husky/pre-commit`
- `[NEW] .husky/commit-msg`

**Done when:** A commit with a bad message is rejected; a TS file with bad formatting is auto-fixed on commit.

---

### WS1.3 — Module boundary lint rule

**What:** Enforce that modules don't import each other's internals. Each module under `src/modules/` should only access another module through its barrel `index.ts` export.

**How:**
1. `npm i -D eslint-plugin-import eslint-import-resolver-typescript`
2. Add to `eslint.config.mjs` a rule using `no-restricted-imports` pattern:
   ```js
   {
     files: ['src/modules/**/*.ts'],
     rules: {
       'no-restricted-imports': ['error', {
         patterns: [
           {
             group: ['../*/!(index)', '../../modules/*/!(index)'],
             message: 'Cross-module imports must go through the module barrel (index.ts).',
           },
         ],
       }],
     },
   }
   ```

> [!NOTE]
> With no monorepo, boundary enforcement is simpler — it's just an ESLint rule rather than workspace-level isolation. The discipline is: modules export via `index.ts`, consumers import from `@modules/<name>`.

**Done when:** `npm run lint` fails if `identity/*.ts` imports from `profile/service.ts` directly (bypassing the barrel).

---

### WS1.4 — CODEOWNERS, .gitignore, .editorconfig, .nvmrc, .env.example

**What:** Standard repo hygiene files.

**How:**
1. `.github/CODEOWNERS`:
   ```
   * @hatch-app/backend
   src/modules/identity/ @hatch-app/backend
   frontend/ @hatch-app/frontend
   infra/ @hatch-app/infra
   ```
2. `.gitignore` — Node.js, dist, node_modules, .env*, prisma generated client, coverage, .turbo.
3. `.editorconfig` — indent 2 spaces, LF, UTF-8, trim trailing whitespace.
4. `.nvmrc` — `22` (Node LTS).
5. `.env.example` — skeleton of all env vars:
   ```env
   NODE_ENV=development
   PORT=3000

   # Database (Neon for staging/prod; local docker Postgres for dev)
   DATABASE_URL=postgresql://hatch:hatch_dev@localhost:5432/hatch?schema=public
   DIRECT_DATABASE_URL=postgresql://hatch:hatch_dev@localhost:5432/hatch?schema=public

   # Redis
   REDIS_CACHE_URL=redis://localhost:6379
   REDIS_QUEUE_URL=redis://localhost:6380

   # S3 / Object Storage
   S3_BUCKET=hatch-uploads
   S3_REGION=ap-south-1
   S3_ENDPOINT=http://localhost:9000
   S3_ACCESS_KEY_ID=minioadmin
   S3_SECRET_ACCESS_KEY=minioadmin
   CLOUDFRONT_DOMAIN=

   # Auth
   JWT_SECRET=change-me-to-a-random-string-at-least-32-chars
   JWT_EXPIRY=15m
   GOOGLE_CLIENT_ID=

   # Observability
   OTEL_SERVICE_NAME=hatch-api
   SENTRY_DSN=
   ```

**Files created:**
- `[NEW] .github/CODEOWNERS`
- `[NEW] .gitignore`
- `[NEW] .editorconfig`
- `[NEW] .nvmrc`
- `[NEW] .env.example`

---

## WS2 — App Skeleton (NestJS)

> The empty NestJS application with global pipes, error handling, config loader, and health endpoints.

**Depends on:** WS1.

---

### WS2.1 — Bootstrap the NestJS app

**What:** Install NestJS and create the entry point.

**How:**
1. Install core deps:
   ```bash
   npm i @nestjs/core @nestjs/common @nestjs/platform-express rxjs reflect-metadata
   npm i -D @nestjs/cli @nestjs/schematics @nestjs/testing @types/node @types/express typescript ts-node
   ```
2. Create `src/main.ts`:
   ```typescript
   import './tracing'; // OTel — must be first (WS7.4, placeholder for now)
   import { NestFactory } from '@nestjs/core';
   import { AppModule } from './app.module';
   import { Logger } from '@nestjs/common';

   async function bootstrap() {
     const app = await NestFactory.create(AppModule, { bufferLogs: true });
     app.setGlobalPrefix('api/v1');
     app.enableCors();

     const port = process.env.PORT || 3000;
     await app.listen(port);
     Logger.log(`🚀 Hatch API running on port ${port}`, 'Bootstrap');
   }
   bootstrap();
   ```
3. Create `src/app.module.ts` (importing `HealthModule` + `ConfigModule`).
4. Create placeholder `src/tracing.ts` (empty, filled in WS7.4).

**Files created:**
- `[NEW] src/main.ts`
- `[NEW] src/app.module.ts`
- `[NEW] src/tracing.ts` (placeholder)

**Done when:** `npm run dev` starts and NestJS boots on port 3000.

---

### WS2.2 — 12-factor config loader (`src/lib/config/`)

**What:** A config module that loads and validates env vars with Zod at boot — fails fast if anything is missing.

**How:**
1. `npm i @nestjs/config zod`
2. Create `src/lib/config/config.schema.ts`:
   ```typescript
   import { z } from 'zod';

   export const configSchema = z.object({
     NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
     PORT: z.coerce.number().default(3000),

     // DB — Neon (staging/prod) or local Postgres (dev)
     DATABASE_URL: z.string(),
     DIRECT_DATABASE_URL: z.string(),

     // Redis (two instances)
     REDIS_CACHE_URL: z.string(),
     REDIS_QUEUE_URL: z.string(),

     // S3 / Object Storage
     S3_BUCKET: z.string(),
     S3_REGION: z.string().default('ap-south-1'),
     S3_ENDPOINT: z.string().optional(),  // MinIO locally
     S3_ACCESS_KEY_ID: z.string(),
     S3_SECRET_ACCESS_KEY: z.string(),
     CLOUDFRONT_DOMAIN: z.string().optional(),

     // Auth
     JWT_SECRET: z.string().min(32),
     JWT_EXPIRY: z.string().default('15m'),
     GOOGLE_CLIENT_ID: z.string().optional(),  // Stage 1

     // Observability
     OTEL_SERVICE_NAME: z.string().default('hatch-api'),
     SENTRY_DSN: z.string().optional(),
   });

   export type AppConfig = z.infer<typeof configSchema>;
   ```
3. Create `src/lib/config/config.module.ts` — NestJS global module that validates env on boot.
4. Create `src/lib/config/config.service.ts` — injectable service wrapping the typed config.
5. Create `src/lib/config/index.ts` — barrel export.
6. Wire `HatchConfigModule.forRoot()` into `AppModule`.

**Files created:**
- `[NEW] src/lib/config/config.schema.ts`
- `[NEW] src/lib/config/config.module.ts`
- `[NEW] src/lib/config/config.service.ts`
- `[NEW] src/lib/config/index.ts`

**Done when:** App fails to start if `DATABASE_URL` is missing; succeeds with a valid `.env`.

---

### WS2.3 — Health & readiness endpoints

**What:** `GET /api/v1/health` (liveness) and `GET /api/v1/ready` (readiness: DB + both Redis reachable).

**How:**
1. `npm i @nestjs/terminus`
2. Create `src/modules/health/health.module.ts` + `health.controller.ts`:
   - `/health` → always `200 { status: 'ok', timestamp: '...' }` — no auth required.
   - `/ready` → checks Prisma `$queryRaw SELECT 1`, Cache Redis `PING`, Queue Redis `PING`. Returns `200` if all pass, `503` with failure detail otherwise.
3. Mark both endpoints `@Public()` (exempt from the auth guard in WS7.1).

**Files created:**
- `[NEW] src/modules/health/health.module.ts`
- `[NEW] src/modules/health/health.controller.ts`

**Done when:** `/api/v1/health` → 200; `/api/v1/ready` → 503 when Redis is down, 200 when all services up.

---

### WS2.4 — Structured JSON logger

**What:** Structured logging with `request_id` and `trace_id` on every log line.

**How:**
1. `npm i nestjs-pino pino pino-http pino-pretty`
2. Create `src/common/middleware/request-id.middleware.ts`:
   - Reads `x-request-id` header or generates a UUIDv7.
   - Stores it in `AsyncLocalStorage` context.
   - Adds `request_id` to the Pino logger context.
3. Wire `LoggerModule.forRoot()` in `AppModule`:
   - Dev: `pino-pretty` transport for human-readable output.
   - Non-dev: raw JSON with `level`, `time`, `msg`, `request_id`, `trace_id`, `module`.

**Files created:**
- `[NEW] src/common/middleware/request-id.middleware.ts`

---

### WS2.5 — Standardized error model (RFC 7807)

**What:** All error responses follow `application/problem+json` format.

**How:**
1. Create `src/common/filters/http-exception.filter.ts`:
   ```typescript
   // Every error response looks like:
   {
     type: 'https://api.hatch.app/errors/<error-code>',
     title: 'Human-readable title',
     status: 422,
     detail: 'Specific explanation',
     instance: '/api/v1/...',
     request_id: '...',
     errors: [...]  // Zod validation errors, if applicable
   }
   ```
2. Register as a global exception filter in `main.ts`.
3. Create `src/common/exceptions/domain.exception.ts` — a base class for business-rule violations (extends `HttpException` with a `type` code).

**Files created:**
- `[NEW] src/common/filters/http-exception.filter.ts`
- `[NEW] src/common/exceptions/domain.exception.ts`

---

### WS2.6 — Zod validation pipe + OpenAPI generation

**What:** Wire `nestjs-zod` as the global validation pipe and generate OpenAPI from Zod schemas.

**How:**
1. `npm i nestjs-zod @nestjs/swagger`
2. In `main.ts`:
   ```typescript
   import { patchNestJsSwagger } from 'nestjs-zod';
   patchNestJsSwagger();

   const config = new DocumentBuilder()
     .setTitle('Hatch API')
     .setDescription('Hatch professional networking platform API')
     .setVersion('1.0')
     .addBearerAuth()
     .build();
   const document = SwaggerModule.createDocument(app, config);
   SwaggerModule.setup('api/docs', app, document);
   ```
3. Set the global validation pipe: `app.useGlobalPipes(new ZodValidationPipe())`.

**Done when:** `GET /api/docs` serves Swagger UI; a POST with an invalid body returns 422 RFC 7807 error with Zod validation details.

---

## WS3 — DB Layer (Prisma) — `prisma/` + `src/lib/db/`

> Prisma with Neon dual-URL pattern, baseline migration, transaction helpers, raw-SQL conventions.

**Depends on:** WS2.

---

### WS3.1 — Initialize Prisma

**What:** Set up Prisma with the **dual-URL pattern** for Neon (arch §3.1 item 6).

**How:**
1. `npm i prisma @prisma/client`
2. `npx prisma init` → creates `prisma/schema.prisma`.
3. Edit `prisma/schema.prisma`:
   ```prisma
   generator client {
     provider = "prisma-client-js"
   }

   datasource db {
     provider  = "postgresql"
     url       = env("DATABASE_URL")        // Neon pooled (Supavisor-style) for runtime
     directUrl = env("DIRECT_DATABASE_URL")  // Neon direct for migrations
   }
   ```

> [!IMPORTANT]
> **Neon dual-URL setup:** `DATABASE_URL` points to Neon's **transaction-mode pooler** endpoint (the `-pooler` hostname). `DIRECT_DATABASE_URL` points to the **direct** endpoint. This prevents "prepared statement already exists" errors under load and ensures migrations work. Locally, both point to the same docker Postgres.

4. Create `src/lib/db/prisma.service.ts`:
   ```typescript
   import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
   import { PrismaClient } from '@prisma/client';

   @Injectable()
   export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
     async onModuleInit() { await this.$connect(); }
     async onModuleDestroy() { await this.$disconnect(); }
   }
   ```
5. Create `src/lib/db/db.module.ts` — a `@Global()` NestJS module exporting `PrismaService`.
6. Create `src/lib/db/index.ts` barrel export.
7. Wire `DbModule` into `AppModule`.

**Files created:**
- `[NEW] prisma/schema.prisma`
- `[NEW] src/lib/db/prisma.service.ts`
- `[NEW] src/lib/db/db.module.ts`
- `[NEW] src/lib/db/index.ts`

---

### WS3.2 — Baseline migration (extensions + conventions)

**What:** First migration enables Postgres extensions and establishes the UUID v7 + timestamp conventions.

**How:**
1. `npm i uuidv7` (for app-side UUID v7 generation).
2. Add a minimal model to `schema.prisma` to trigger the migration:
   ```prisma
   model User {
     id        String   @id @db.Uuid
     createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
     updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz()
     deletedAt DateTime? @map("deleted_at") @db.Timestamptz()

     @@map("users")
   }
   ```

> [!NOTE]
> No `@default(dbgenerated(...))` — UUIDs are generated **app-side** using the `uuidv7` package and passed to Prisma. This gives us time-sortable IDs without requiring a Postgres extension.

3. `npx prisma migrate dev --name init` → creates baseline migration SQL.
4. **Edit** the generated migration to prepend extensions:
   ```sql
   -- Enable required Postgres extensions
   CREATE EXTENSION IF NOT EXISTS "citext";
   CREATE EXTENSION IF NOT EXISTS "pg_trgm";
   CREATE EXTENSION IF NOT EXISTS "pgcrypto";
   ```
5. Create `src/lib/db/id.helper.ts`:
   ```typescript
   import { uuidv7 } from 'uuidv7';
   export function generateId(): string { return uuidv7(); }
   ```

**Done when:** `npx prisma migrate deploy` succeeds; extensions are enabled; `generateId()` produces valid UUID v7 strings.

---

### WS3.3 — Transaction helper & raw SQL convention

**What:** Helpers for transactional operations and raw SQL paths (locking, FTS).

**How:**
1. Create `src/lib/db/transaction.helper.ts`:
   ```typescript
   import { Prisma } from '@prisma/client';
   import { PrismaService } from './prisma.service';

   export async function withTransaction<T>(
     prisma: PrismaService,
     fn: (tx: Prisma.TransactionClient) => Promise<T>,
     options?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number },
   ): Promise<T> {
     return prisma.$transaction(fn, {
       isolationLevel: options?.isolationLevel ?? 'ReadCommitted',
       timeout: options?.timeout ?? 10_000,
     });
   }
   ```
2. Create `src/lib/db/raw-query.helper.ts`:
   ```typescript
   import { Prisma } from '@prisma/client';
   import { PrismaService } from './prisma.service';

   /** Typed wrapper for $queryRaw — used for FTS, locking, advisory locks */
   export async function rawQuery<T>(prisma: PrismaService, sql: Prisma.Sql): Promise<T[]> {
     return prisma.$queryRaw<T[]>(sql);
   }

   /** Typed wrapper for $executeRaw — used for mutations via raw SQL */
   export async function rawExecute(prisma: PrismaService, sql: Prisma.Sql): Promise<number> {
     return prisma.$executeRaw(sql);
   }
   ```

---

## WS4 — Cache Redis Helpers — `src/lib/redis/`

> LRU Redis client: rate limiter, idempotency store, pub/sub wrapper.

**Depends on:** WS2 (config for `REDIS_CACHE_URL`).

---

### WS4.1 — Redis client setup

**What:** ioredis client for the **cache** Redis (LRU eviction).

**How:**
1. `npm i ioredis`
2. Create `src/lib/redis/redis.module.ts`:
   - A `@Global()` module providing a named `CACHE_REDIS` injection token.
   - Connects to `REDIS_CACHE_URL`.
3. Create `src/lib/redis/redis.provider.ts`:
   ```typescript
   export const CACHE_REDIS = 'CACHE_REDIS';

   export const cacheRedisProvider = {
     provide: CACHE_REDIS,
     useFactory: (config: HatchConfigService) => {
       return new Redis(config.get('REDIS_CACHE_URL'), {
         maxRetriesPerRequest: null, // required for BullMQ compat if sharing ioredis
         lazyConnect: true,
       });
     },
     inject: [HatchConfigService],
   };
   ```

---

### WS4.2 — Sliding-window rate limiter

**What:** Redis sliding-window rate limiter using sorted sets.

**How:**
1. Create `src/lib/redis/rate-limiter.ts`:
   ```typescript
   @Injectable()
   export class SlidingWindowRateLimiter {
     constructor(@Inject(CACHE_REDIS) private redis: Redis) {}

     async check(key: string, limit: number, windowMs: number): Promise<{
       allowed: boolean;
       remaining: number;
       retryAfterMs?: number;
     }> {
       const now = Date.now();
       const windowStart = now - windowMs;
       const member = `${now}:${Math.random()}`; // unique member

       const pipeline = this.redis.pipeline();
       pipeline.zremrangebyscore(key, 0, windowStart);  // prune old entries
       pipeline.zadd(key, now, member);                  // add current
       pipeline.zcard(key);                              // count
       pipeline.expire(key, Math.ceil(windowMs / 1000)); // TTL

       const results = await pipeline.exec();
       const count = results![2][1] as number;

       if (count > limit) {
         // Remove the entry we just added
         await this.redis.zrem(key, member);
         const oldestInWindow = await this.redis.zrange(key, 0, 0, 'WITHSCORES');
         const retryAfterMs = oldestInWindow.length >= 2
           ? (Number(oldestInWindow[1]) + windowMs) - now
           : windowMs;
         return { allowed: false, remaining: 0, retryAfterMs };
       }

       return { allowed: true, remaining: limit - count };
     }
   }
   ```

---

### WS4.3 — Idempotency store

**What:** Stores and retrieves cached responses keyed by `Idempotency-Key` header values.

**How:**
1. Create `src/lib/redis/idempotency.store.ts`:
   ```typescript
   interface CachedResponse {
     status: number;
     body: unknown;
   }

   @Injectable()
   export class IdempotencyStore {
     constructor(@Inject(CACHE_REDIS) private redis: Redis) {}

     async get(key: string): Promise<CachedResponse | null> { ... }
     async set(key: string, response: CachedResponse, ttlSeconds = 86400): Promise<void> { ... }
     async lock(key: string, ttlMs = 10_000): Promise<boolean> { ... }  // SET NX
     async unlock(key: string): Promise<void> { ... }
   }
   ```

---

### WS4.4 — Pub/Sub wrapper

**What:** Thin pub/sub wrapper for WS gateway cross-node routing and live notifications.

**How:**
1. Create `src/lib/redis/pubsub.ts`:
   - Creates a **separate** ioredis connection for SUBSCRIBE (required by Redis — subscribing blocks the connection).
   - Exposes `publish(channel, message)`, `subscribe(channel, handler)`, `unsubscribe(channel)`.
   - JSON serialization/deserialization built in.

---

## WS5 — Queue + Event Bus (BullMQ) — `src/lib/queue/`

> BullMQ on the noeviction Redis, the dispatcher fan-out pattern, canonical event envelope.

**Depends on:** WS2 (config for `REDIS_QUEUE_URL`).

---

### WS5.1 — BullMQ setup + queue registry

**What:** BullMQ connected to the **noeviction** Redis, with a registry of all queue names.

**How:**
1. `npm i bullmq` (BullMQ uses ioredis internally; it'll use REDIS_QUEUE_URL).
2. `npm i @nestjs/bullmq` for NestJS integration.
3. Create `src/lib/queue/queues.ts`:
   ```typescript
   export const QUEUES = {
     DOMAIN_EVENTS: 'domain-events',
     NOTIFICATIONS: 'notifications',
     SEARCH_INDEXER: 'search-indexer',
     ACTIVITY_LOG: 'activity-log',
     ANALYTICS: 'analytics',
     MEDIA_POSTPROC: 'media-postprocessing',
     ATS: 'ats',
     SCHEDULER: 'scheduler',
   } as const;
   ```
4. Create `src/lib/queue/queue.module.ts` — registers BullMQ with `REDIS_QUEUE_URL`, creates all queues.

---

### WS5.2 — Canonical event envelope (`src/lib/domain/`)

**What:** The domain event envelope type shared by all producers and consumers (arch §17).

**How:**
1. Create `src/lib/domain/events/event-envelope.ts`:
   ```typescript
   export interface DomainEvent<T = unknown> {
     event_id: string;         // UUID v7
     type: DomainEventType;    // e.g. 'user.created'
     occurred_at: string;      // ISO 8601
     actor_id: string | null;  // null for system events
     entity_type: string;      // e.g. 'user', 'post'
     entity_id: string;
     payload: T;
   }
   ```
2. Create `src/lib/domain/events/event-factory.ts`:
   ```typescript
   import { generateId } from '@lib/db/id.helper';
   import { DomainEvent, DomainEventType } from './event-envelope';

   export function createDomainEvent<T>(
     type: DomainEventType,
     entityType: string, entityId: string,
     actorId: string | null, payload: T,
   ): DomainEvent<T> {
     return {
       event_id: generateId(),
       type,
       occurred_at: new Date().toISOString(),
       actor_id: actorId,
       entity_type: entityType,
       entity_id: entityId,
       payload,
     };
   }
   ```
3. Define `DomainEventType` union — the full catalog from arch §17, plus `'sample.test_event'` for Stage 0.

---

### WS5.3 — The Dispatcher pattern

**What:** Fan-out mechanism. Producer enqueues one `domain-event` job → dispatcher worker re-enqueues into each interested consumer's queue.

**How:**
1. Create `src/lib/queue/event-dispatcher.service.ts` — the producer-facing service:
   ```typescript
   @Injectable()
   export class EventDispatcher {
     constructor(@InjectQueue(QUEUES.DOMAIN_EVENTS) private queue: Queue) {}

     async emit(event: DomainEvent): Promise<void> {
       await this.queue.add(event.type, event, {
         jobId: event.event_id,
         removeOnComplete: { age: 3600 },
         removeOnFail: { age: 86400 },
       });
     }
   }
   ```
2. Create `src/workers/dispatcher.worker.ts` — the fan-out consumer:
   ```typescript
   @Processor(QUEUES.DOMAIN_EVENTS)
   export class DispatcherWorker extends WorkerHost {
     // Registry: event type → list of consumer queue names
     private registry = new Map<string, string[]>([
       ['sample.test_event', [QUEUES.NOTIFICATIONS]],
       // Grows as modules come online in later stages
     ]);

     async process(job: Job<DomainEvent>): Promise<void> {
       const consumers = this.registry.get(job.data.type) ?? [];
       for (const queueName of consumers) {
         await this.getQueue(queueName).add(job.data.type, job.data, {
           jobId: `${job.data.event_id}:${queueName}`,
         });
       }
     }
   }
   ```

---

### WS5.4 — Idempotent handler base

**What:** Base class for all consumer workers, providing `event_id`-based deduplication.

**How:**
1. Create `src/lib/queue/idempotent-handler.ts`:
   ```typescript
   export abstract class IdempotentEventHandler extends WorkerHost {
     constructor(@Inject(CACHE_REDIS) protected redis: Redis) { super(); }

     async process(job: Job<DomainEvent>): Promise<void> {
       const dedupeKey = `event:processed:${this.consumerName}:${job.data.event_id}`;
       const isNew = await this.redis.set(dedupeKey, '1', 'EX', 604800, 'NX'); // 7-day TTL
       if (isNew !== 'OK') return; // already processed

       try {
         await this.handle(job.data);
       } catch (err) {
         await this.redis.del(dedupeKey); // allow retry
         throw err;
       }
     }

     abstract get consumerName(): string;
     abstract handle(event: DomainEvent): Promise<void>;
   }
   ```

---

### WS5.5 — Delayed job helper

**What:** Utility for scheduling delayed jobs (scheduled posts, event reminders) via BullMQ's `delay`.

**How:**
1. Create `src/lib/queue/delayed-job.helper.ts`:
   ```typescript
   @Injectable()
   export class DelayedJobHelper {
     constructor(@InjectQueue(QUEUES.SCHEDULER) private queue: Queue) {}

     async scheduleAt(jobName: string, data: unknown, executeAt: Date, jobId?: string): Promise<void> {
       const delay = Math.max(0, executeAt.getTime() - Date.now());
       await this.queue.add(jobName, data, { delay, jobId: jobId ?? generateId() });
     }

     async cancel(jobId: string): Promise<void> {
       const job = await this.queue.getJob(jobId);
       if (job && (await job.isDelayed())) await job.remove();
     }
   }
   ```

---

### WS5.6 — Sample worker (proof of bus)

**What:** A sample worker consuming `sample.test_event`, proving the full pipeline.

**How:**
1. Create `src/workers/sample.worker.ts` extending `IdempotentEventHandler`:
   ```typescript
   @Processor(QUEUES.NOTIFICATIONS)
   export class SampleWorker extends IdempotentEventHandler {
     private readonly logger = new Logger(SampleWorker.name);
     get consumerName() { return 'sample-worker'; }

     async handle(event: DomainEvent): Promise<void> {
       this.logger.log(`Processed sample event: ${event.event_id}`);
     }
   }
   ```

**Done when:** Emitting `sample.test_event` → dispatcher fans out → sample worker logs it → re-delivery with same `event_id` is skipped.

---

## WS6 — Object Storage Primitive — `src/lib/storage/`

> S3 client + presign helper + CDN URL builder. The Media *module* is Stage 1; this is the primitive.

**Depends on:** WS2 (config for S3 vars).

---

### WS6.1 — S3 client & presign helper

**What:** Shared S3 utility that generates presigned PUT URLs and constructs CDN URLs.

**How:**
1. `npm i @aws-sdk/client-s3 @aws-sdk/s3-request-presigner`
2. Create `src/lib/storage/storage.service.ts`:
   ```typescript
   @Injectable()
   export class StorageService {
     private s3: S3Client;

     constructor(private config: HatchConfigService) {
       this.s3 = new S3Client({
         region: config.get('S3_REGION'),
         endpoint: config.get('S3_ENDPOINT'),
         credentials: {
           accessKeyId: config.get('S3_ACCESS_KEY_ID'),
           secretAccessKey: config.get('S3_SECRET_ACCESS_KEY'),
         },
         forcePathStyle: !!config.get('S3_ENDPOINT'), // required for MinIO
       });
     }

     async generatePresignedPutUrl(key: string, contentType: string, expiresInSec = 300): Promise<string> { ... }
     getCdnUrl(key: string): string { ... }
     async headObject(key: string): Promise<{ contentType: string; contentLength: number } | null> { ... }
     async deleteObject(key: string): Promise<void> { ... }
   }
   ```
3. Create `src/lib/storage/storage.module.ts` — `@Global()` module exporting `StorageService`.

---

## WS7 — Request Lifecycle Middleware + Observability

> Auth guard, rate-limit, idempotency, OTel trace propagation, canary endpoint.

**Depends on:** WS4 (Redis helpers), WS2 (NestJS app).

---

### WS7.1 — Auth guard primitive (test token)

**What:** A JWT guard that verifies tokens and injects a `principal`. Stage 0 uses a locally-signed test JWT; real Google auth arrives Stage 1.

**How:**
1. `npm i @nestjs/passport passport passport-jwt jsonwebtoken @types/passport-jwt @types/jsonwebtoken`
2. Create `src/common/guards/auth.guard.ts`:
   - Extracts Bearer token → verifies against `JWT_SECRET` → injects `req.user` as:
     ```typescript
     interface Principal { userId: string; email: string; accountStatus: string; }
     ```
   - Returns `401` if missing/invalid.
3. Create `src/common/decorators/public.decorator.ts` — `@Public()` marks routes exempt from auth.
4. Create `src/common/decorators/current-user.decorator.ts` — `@CurrentUser()` param decorator.
5. Register as global guard via `APP_GUARD` in `AppModule`.

---

### WS7.2 — Rate-limit interceptor

**What:** NestJS interceptor applying per-route-class rate limits via the WS4 sliding-window limiter.

**How:**
1. Create `src/common/interceptors/rate-limit.interceptor.ts`:
   - Reads route metadata for rate-limit class (or defaults to `'default'`).
   - Calls `SlidingWindowRateLimiter.check()`.
   - Sets `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` headers.
   - Throws `429` with RFC 7807 body if denied.
2. Create `src/common/decorators/rate-limit.decorator.ts`:
   ```typescript
   export const RateLimit = (routeClass: string) => SetMetadata('rate-limit-class', routeClass);
   ```
3. Default rate limits:
   ```typescript
   const RATE_LIMITS: Record<string, { limit: number; windowMs: number }> = {
     default: { limit: 100, windowMs: 60_000 },
     auth: { limit: 5, windowMs: 900_000 },
     messaging: { limit: 30, windowMs: 60_000 },
   };
   ```

---

### WS7.3 — Idempotency interceptor

**What:** Reads `Idempotency-Key` header on mutating requests, returns cached responses on duplicates.

**How:**
1. Create `src/common/interceptors/idempotency.interceptor.ts`:
   - Skips GET requests and requests without the header.
   - Checks `IdempotencyStore.get(key)` → if hit, return cached response.
   - Acquires lock → processes → caches result → releases lock.
   - Concurrent duplicate → `409 Conflict`.

---

### WS7.4 — OpenTelemetry SDK init

**What:** OTel SDK for tracing across HTTP → queue → worker. Exports to **stdout (dev)** and **Sentry (staging/prod)**.

**How:**
1. Install:
   ```bash
   npm i @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node
   npm i @opentelemetry/exporter-trace-otlp-http @opentelemetry/resources @opentelemetry/semantic-conventions
   npm i @sentry/node  # Sentry integration for staging/prod
   ```
2. Fill in the placeholder `src/tracing.ts`:
   ```typescript
   import { NodeSDK } from '@opentelemetry/sdk-node';
   import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
   import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';

   const sdk = new NodeSDK({
     serviceName: process.env.OTEL_SERVICE_NAME ?? 'hatch-api',
     traceExporter: new ConsoleSpanExporter(),  // stdout for dev; Sentry captures via its own SDK
     instrumentations: [getNodeAutoInstrumentations({
       '@opentelemetry/instrumentation-fs': { enabled: false },
     })],
   });
   sdk.start();
   ```
3. Sentry init (separate, in `main.ts`):
   ```typescript
   import * as Sentry from '@sentry/node';
   if (process.env.SENTRY_DSN) {
     Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1 });
   }
   ```

---

### WS7.5 — Canary endpoint (the Stage 0 proof)

**What:** `POST /api/v1/canary` exercises the full request lifecycle: auth → rate-limit → idempotency → Zod validation → emit event → tracing → respond.

**How:**
1. Create `src/modules/canary/canary.module.ts` + `canary.controller.ts`:
   ```typescript
   const CanarySchema = z.object({ message: z.string().min(1).max(500) });
   class CanaryDto extends createZodDto(CanarySchema) {}

   @Controller('canary')
   export class CanaryController {
     constructor(private eventDispatcher: EventDispatcher) {}

     @Post()
     async canary(@Body() body: CanaryDto, @CurrentUser() user: Principal) {
       await this.eventDispatcher.emit(
         createDomainEvent('sample.test_event', 'canary', generateId(), user.userId, {
           message: body.message,
         }),
       );
       return { status: 'ok', message: body.message, userId: user.userId };
     }
   }
   ```

**Done when:**
- Valid JWT + `Idempotency-Key` + valid body → `200`
- Same key again → cached `200`
- Invalid body → `422` RFC 7807
- Missing JWT → `401`
- Rate limit exceeded → `429`
- Sample event flows through dispatcher → sample worker

---

## WS8 — CI/CD + Docker + Local Dev + Tests

> Brings everything together.

**Depends on:** All previous workstreams.

---

### WS8.1 — docker-compose (local dev stack)

**What:** Spins up Postgres, two Redis instances, MinIO, Mailhog.

**How:**
1. Create `infra/docker/docker-compose.yml`:
   ```yaml
   services:
     postgres:
       image: postgres:16-alpine
       environment:
         POSTGRES_USER: hatch
         POSTGRES_PASSWORD: hatch_dev
         POSTGRES_DB: hatch
       ports: ["5432:5432"]
       volumes: ["pgdata:/var/lib/postgresql/data"]

     redis-cache:
       image: redis:7-alpine
       command: redis-server --maxmemory 256mb --maxmemory-policy allkeys-lru
       ports: ["6379:6379"]

     redis-queue:
       image: redis:7-alpine
       command: redis-server --maxmemory 256mb --maxmemory-policy noeviction
       ports: ["6380:6379"]

     minio:
       image: minio/minio:latest
       command: server /data --console-address ":9001"
       environment:
         MINIO_ROOT_USER: minioadmin
         MINIO_ROOT_PASSWORD: minioadmin
       ports: ["9000:9000", "9001:9001"]
       volumes: ["miniodata:/data"]

     mailhog:
       image: mailhog/mailhog
       ports: ["1025:1025", "8025:8025"]

   volumes:
     pgdata:
     miniodata:
   ```

> [!IMPORTANT]
> **Neon for staging/prod only.** Locally, docker-compose Postgres is used. Both `DATABASE_URL` and `DIRECT_DATABASE_URL` in `.env.development` point to the local docker Postgres. In staging `.env`, they point to the Neon pooler and direct endpoints respectively.

2. Create `.env.development` with all local connection strings.
3. Create `scripts/dev.sh`:
   ```bash
   #!/bin/bash
   set -e
   docker compose -f infra/docker/docker-compose.yml up -d
   sleep 3
   npx prisma migrate dev
   # Create MinIO bucket
   docker compose -f infra/docker/docker-compose.yml exec minio \
     mc alias set local http://localhost:9000 minioadmin minioadmin 2>/dev/null || true
   echo "✅ Dev stack ready. Run: npm run dev"
   ```

---

### WS8.2 — Seed script harness

**What:** A seeding framework for local/staging data.

**How:**
1. Create `prisma/seed.ts`:
   ```typescript
   import { PrismaClient } from '@prisma/client';
   const prisma = new PrismaClient();

   async function main() {
     console.log('🌱 Seeding...');
     // Stage 0: just verify connection works
     // Later stages add: topic catalog, avatar catalog, recommended communities, demo data
     console.log('✅ Seed complete');
   }

   main()
     .catch(e => { console.error(e); process.exit(1); })
     .finally(() => prisma.$disconnect());
   ```
2. Add to `package.json`: `"prisma": { "seed": "ts-node prisma/seed.ts" }`.

---

### WS8.3 — Test setup (Jest + testcontainers)

**What:** Unit (Jest) and integration (testcontainers) test infrastructure.

**How:**
1. `npm i -D jest @types/jest ts-jest supertest @types/supertest`
2. `npm i -D testcontainers @testcontainers/postgresql`
3. Create `jest.config.ts` (unit tests):
   ```typescript
   export default {
     moduleFileExtensions: ['ts', 'js', 'json'],
     rootDir: '.',
     testRegex: '.*\\.spec\\.ts$',
     transform: { '^.+\\.ts$': 'ts-jest' },
     moduleNameMapper: {
       '^@modules/(.*)$': '<rootDir>/src/modules/$1',
       '^@common/(.*)$': '<rootDir>/src/common/$1',
       '^@lib/(.*)$': '<rootDir>/src/lib/$1',
       '^@workers/(.*)$': '<rootDir>/src/workers/$1',
     },
     collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/tracing.ts'],
     coverageDirectory: 'coverage',
   };
   ```
4. Create `jest.integration.config.ts` (integration tests — uses testcontainers):
   ```typescript
   export default {
     ...baseConfig,
     testRegex: '.*\\.test\\.ts$',
     testTimeout: 60_000,
   };
   ```
5. Create `test/setup/test-containers.ts` — spins up ephemeral Postgres + 2 Redis containers.
6. Create `test/factories/token.factory.ts` — generates valid test JWTs:
   ```typescript
   import * as jwt from 'jsonwebtoken';
   export function createTestToken(userId: string, email = 'test@hatch.app'): string {
     return jwt.sign(
       { userId, email, accountStatus: 'active' },
       process.env.JWT_SECRET ?? 'test-secret-at-least-32-characters-long',
       { expiresIn: '1h' },
     );
   }
   ```

---

### WS8.4 — Integration tests for Stage 0 exit gate

**Tests to write:**

1. **`test/integration/health.test.ts`** — `/health` → 200 (no auth); `/ready` → 200 with services up.
2. **`test/integration/canary.test.ts`** — full lifecycle: valid JWT → 200; idempotency dedup; invalid body → 422; no auth → 401; rate limit → 429.
3. **`test/integration/event-bus.test.ts`** — emit `sample.test_event` → dispatcher → sample worker → re-delivery deduplicated.
4. **`test/integration/migration.test.ts`** — `prisma migrate deploy` against testcontainers Postgres; extensions enabled.

---

### WS8.5 — CI/CD pipeline (GitHub Actions)

**What:** PR pipeline and deploy pipeline.

**How:**
1. Create `.github/workflows/pr.yml`:
   ```yaml
   name: PR Pipeline
   on: [pull_request]
   jobs:
     check:
       runs-on: ubuntu-latest
       services:
         postgres:
           image: postgres:16-alpine
           env: { POSTGRES_USER: test, POSTGRES_PASSWORD: test, POSTGRES_DB: test }
           ports: ["5432:5432"]
         redis-cache:
           image: redis:7-alpine
           ports: ["6379:6379"]
         redis-queue:
           image: redis:7-alpine
           options: --entrypoint redis-server --maxmemory-policy noeviction
           ports: ["6380:6379"]
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with: { node-version-file: '.nvmrc' }
         - run: npm ci
         - run: npm run lint
         - run: npm run typecheck
         - run: npm test
         - run: npm run test:integration
         - run: npx prisma migrate deploy
         - run: docker build -f infra/docker/Dockerfile.api .
   ```
2. Create `.github/workflows/deploy.yml` — merge to `main` → build container → push ECR → update ECS (staging auto, prod manual gate).
3. Create `infra/docker/Dockerfile.api` (multi-stage build).

---

### WS8.6 — Terraform stub (IaC skeleton)

**What:** Terraform modules for per-environment infra.

**How:**
1. Create:
   ```
   infra/terraform/
     environments/staging/main.tf    — wires modules together
     environments/production/main.tf
     modules/vpc/                    — VPC + subnets
     modules/neon/                   — Neon DB (API-based provisioning or manual)
     modules/elasticache/            — two Redis instances (cache LRU + queue noeviction)
     modules/s3/                     — bucket + CloudFront distro
     modules/ecr/                    — container registry
     modules/ecs/                    — Fargate service definitions
     modules/secrets-manager/        — env secrets
   ```

> [!NOTE]
> **Neon Terraform:** Neon has a Terraform provider (`neon/neon`). The module provisions the project, database, branches, and outputs the pooled + direct connection URLs. Alternatively, set up Neon manually and just store connection strings in Secrets Manager.

---

## Verification Plan

### Automated Tests
```bash
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm test               # Jest unit tests
npm run test:integration  # testcontainers integration tests
npx prisma migrate deploy # migration dry-run
docker build -f infra/docker/Dockerfile.api .  # container build
```

### Manual Verification
1. **Local dev:** `bash scripts/dev.sh` → `npm run dev` → `GET /api/v1/health` → 200 → `GET /api/v1/ready` → 200.
2. **Canary:** `POST /api/v1/canary` with test JWT + `Idempotency-Key` → 200 → sample worker logs event → re-send same key → cached.
3. **OpenAPI:** `GET /api/docs` serves Swagger UI.
4. **Observability:** Canary request produces console trace span.
5. **Docker:** Container builds successfully.

### Exit Gate Checklist
- [ ] `/health` and `/ready` green
- [ ] Canary request shows full distributed trace (HTTP → span)
- [ ] Event redelivery test passes (idempotent handler)
- [ ] `terraform plan` succeeds (or Neon manually provisioned for staging)
- [ ] CI pipeline: lint → typecheck → unit → integration → migration → container build
