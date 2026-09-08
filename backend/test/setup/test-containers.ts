import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';
import { execSync } from 'child_process';

export async function setupTestContainers() {
  // pgvector image, matching ../infra/docker/docker-compose.yml. The job-matching
  // migration runs `CREATE EXTENSION vector`, which plain postgres:16-alpine
  // cannot satisfy — `migrate deploy` below would fail and take every suite
  // with it.
  const pg = await new PostgreSqlContainer('pgvector/pgvector:pg16')
    .withDatabase('hatch_test')
    .withUsername('hatch')
    .withPassword('hatch_dev')
    .start();

  const redisCache = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .withCommand(['redis-server', '--maxmemory-policy', 'allkeys-lru'])
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();

  const redisQueue = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .withCommand(['redis-server', '--maxmemory-policy', 'noeviction'])
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();

  process.env.DATABASE_URL = pg.getConnectionUri();
  process.env.DIRECT_DATABASE_URL = pg.getConnectionUri();
  process.env.REDIS_CACHE_URL = `redis://${redisCache.getHost()}:${redisCache.getMappedPort(6379)}`;
  process.env.REDIS_QUEUE_URL = `redis://${redisQueue.getHost()}:${redisQueue.getMappedPort(6379)}`;
  process.env.JWT_SECRET = 'test-secret-at-least-32-characters-long';
  process.env.S3_BUCKET = 'test-bucket';
  process.env.S3_ACCESS_KEY_ID = 'test-access-key';
  process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
  process.env.S3_REGION = 'ap-south-1';
  process.env.S3_ENDPOINT = 'http://localhost:9000';
  process.env.OTEL_SERVICE_NAME = 'test';
  // Real Clerk calls are never made — ClerkService is mocked in tests — these
  // just need to satisfy configSchema's prefix checks.
  process.env.CLERK_SECRET_KEY = 'sk_test_dummy';
  process.env.CLERK_PUBLISHABLE_KEY = 'pk_test_dummy';
  // Don't clobber a secret a suite already chose — webhook.test.ts signs real
  // Svix payloads and needs its own.
  process.env.CLERK_WEBHOOK_SECRET ??= 'whsec_dummy';

  // Apply the real migration history (not `db push`) so the raw-SQL objects
  // Stage 3 depends on — the search `tsv` generated column + GIN index, the
  // pg_trgm indexes, and the check constraints — exist in the test DB and match
  // production. `db push` would silently skip all of them.
  execSync('npx prisma migrate deploy', { env: { ...process.env } });

  return { pg, redisCache, redisQueue };
}
