/**
 * Sandbox prototype wiring: off by default, refused in production, results
 * recorded, a busy runner retried. The runner itself is checked by
 * services/sandbox-runner/selfcheck.mjs against real containers.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configSchema } from '../src/lib/config/config.schema';
import { SandboxWorker } from '../src/workers/sandbox.worker';
import { createDomainEvent } from '../src/lib/domain/events/event-factory';

const BASE = {
  DATABASE_URL: 'postgresql://x',
  DIRECT_DATABASE_URL: 'postgresql://x',
  REDIS_CACHE_URL: 'redis://x',
  REDIS_QUEUE_URL: 'redis://x',
  S3_BUCKET: 'b',
};

test('the sandbox is off by default and refused in production', () => {
  const dev = configSchema.parse(BASE);
  assert.equal(dev.SANDBOX_ENABLED, false);
  const prod = configSchema.safeParse({ ...BASE, NODE_ENV: 'production', SANDBOX_ENABLED: 'true' });
  assert.ok(!prod.success && prod.error.issues.some((i) => i.path[0] === 'SANDBOX_ENABLED'));
});

function world(enabled: boolean, answer: () => Response) {
  const runs: Record<string, unknown>[] = [];
  const sent: unknown[] = [];
  const prisma = {
    workSubmission: {
      findUnique: async () => ({ repoUrl: 'https://github.com/a/b', commitSha: 'c'.repeat(40) }),
    },
    sandboxRun: {
      create: async ({ data }: { data: Record<string, unknown> }) => void runs.push(data),
    },
  };
  const config = {
    get: (k: string) =>
      ({
        SANDBOX_ENABLED: enabled,
        SANDBOX_RUNNER_URL: 'http://runner.test',
        SANDBOX_SERVICE_TOKEN: 't',
      })[k],
  };
  const github = { getAccessToken: async () => 'ghu_secret' };
  const worker = new SandboxWorker(prisma as never, config as never, github as never);
  const fetchStub = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return answer();
  }) as typeof fetch;
  const event = createDomainEvent('work.sandbox.requested', 'post', 'p1', null, {
    postId: 'p1',
    authorId: 'u1',
  });
  return { worker, runs, sent, fetchStub, event };
}
async function withFetch<T>(stub: typeof fetch, fn: () => Promise<T>) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test('disabled: nothing is sent', async () => {
  const w = world(false, () => new Response('{}'));
  await withFetch(w.fetchStub, () => w.worker.handle(w.event));
  assert.equal(w.sent.length, 0);
  assert.equal(w.runs.length, 0);
});

test('a finished run is recorded with the commit; the token goes to the runner only', async () => {
  const body = {
    status: 'completed',
    stack: 'node',
    buildOk: true,
    testsPassed: 4,
    testsFailed: 1,
    timedOut: false,
    logExcerpt: 'ok',
  };
  const w = world(true, () => new Response(JSON.stringify(body)));
  await withFetch(w.fetchStub, () => w.worker.handle(w.event));
  assert.deepEqual(w.sent[0], {
    repo_url: 'https://github.com/a/b',
    commit_sha: 'c'.repeat(40),
    token: 'ghu_secret',
  });
  assert.equal(w.runs.length, 1);
  assert.equal(w.runs[0].commitSha, 'c'.repeat(40));
  assert.equal(w.runs[0].testsPassed, 4);
  assert.ok(!JSON.stringify(w.runs[0]).includes('ghu_secret'));
});

test('a busy runner is retried (the job throws), not recorded', async () => {
  const w = world(true, () => new Response('{"reason":"busy"}', { status: 503 }));
  await assert.rejects(withFetch(w.fetchStub, () => w.worker.handle(w.event)));
  assert.equal(w.runs.length, 0);
});
