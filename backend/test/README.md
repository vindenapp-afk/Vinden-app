# Integration Tests

This folder contains integration tests for the Hatch API. These tests verify the end-to-end functionality of the core infrastructure and application components using `testcontainers`.

## Prerequisites

To run these tests, you must have **Docker** running locally. The test suite automatically spins up ephemeral containers for PostgreSQL and Redis to ensure a clean state and isolate testing.

## Running Tests

You can run all integration tests using the following command:

```bash
npm run test:integration
```

To run a specific test file:

```bash
npm run test:integration test/integration/canary.test.ts
```

## Available Tests

1. **`health.test.ts`**
   - Tests the `/api/v1/health` endpoint (liveness check)
   - Tests the `/api/v1/ready` endpoint (readiness check with DB/Redis verification)

2. **`canary.test.ts`**
   - Tests the full request lifecycle:
     - Valid JWT authentication
     - Body validation via Zod
     - Redis-backed Idempotency interceptor
     - Redis-backed Sliding Window Rate Limiter
     - Dispatcher event emission

3. **`event-bus.test.ts`**
   - Tests the BullMQ queuing mechanism.
   - Verifies the dispatcher pattern works to fan out events.
   - Proves the `IdempotentEventHandler` logic prevents redelivered events from being executed multiple times.

4. **`migration.test.ts`**
   - Verifies the database connection.
   - Ensures Prisma schema aligns correctly and `db push` succeeds.

## Note on Open Handles
If you see the warning `A worker process has failed to exit gracefully and has been force exited` at the end of the test run, this is due to how NestJS background services (like BullMQ workers or Redis connections) maintain long-lived polling connections. The tests run and pass correctly, and the overarching test process forcefully exits them when complete.