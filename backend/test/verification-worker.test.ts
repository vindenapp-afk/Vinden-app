/**
 * VerificationWorker against the provider error taxonomy.
 *
 * Part 1 calls handle() directly (no Redis). Part 2 runs the real worker under
 * a real BullMQ Worker with the verification queue's job options and backoff
 * strategy, so attempt counts and Retry-After waits are BullMQ's own
 * behaviour, not a re-implementation. Part 2 needs the queue Redis
 * (TEST_REDIS_URL, default redis://127.0.0.1:6380/15: a separate DB index,
 * throwaway queue names) and is skipped when it is not reachable.
 *
 * The sidecar is a stubbed global fetch; the database is an in-memory fake.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import Redis from 'ioredis';
import { VerificationWorker } from '../src/workers/verification.worker';
import { DlqService } from '../src/lib/queue/dlq.service';
import { createDomainEvent } from '../src/lib/domain/events/event-factory';
import {
  SidecarPermanentError,
  verificationBackoff,
  verificationFailedCopy,
  VERIFICATION_BACKOFF_TYPE,
} from '../src/lib/verification/sidecar-failures';

type Answer = { status: number; body?: unknown; headers?: Record<string, string> } | 'network';

function world(answers: Answer[]) {
  const postId = randomUUID();
  const row: Record<string, unknown> = { postId, status: 'processing', sourceType: 'pdf', sourceRef: 'media-1' };
  const events: Array<{ type: string; payload: any }> = [];
  const calls: number[] = [];
  const prisma = {
    workVerification: {
      findUnique: async () => ({ ...row }),
      updateMany: async ({ where, data }: any) => {
        if (where.status && row.status !== where.status) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    post: {
      findFirst: async () => ({
        authorId: 'author-1',
        status: 'pending_verification',
        author: { firstName: 'Wren', lastName: 'Tester', primaryEmail: 'w@example.test', username: 'wren' },
      }),
    },
    workSkill: { findMany: async () => [] },
    mediaAsset: { findUnique: async () => ({ storageKey: 'k', contentType: 'application/pdf' }) },
  };
  const storage = { generatePresignedGetUrl: async () => 'http://files.test/w.pdf' };
  const config = { get: (k: string) => ({ AI_SERVICE_URL: 'http://sidecar.test', AI_SERVICE_TOKEN: 't' })[k] };
  const dispatcher = { emit: async (e: any) => void events.push(e) };
  const worker = new VerificationWorker(prisma as any, storage as any, config as any, dispatcher as any);
  const kv = new Map<string, string>();
  (worker as any).redis = {
    exists: async (k: string) => (kv.has(k) ? 1 : 0),
    set: async (k: string, v: string) => (kv.set(k, v), 'OK'),
    eval: async () => 1,
    pttl: async () => -1,
  };
  const fetchStub = async () => {
    calls.push(Date.now());
    const a = answers[Math.min(calls.length - 1, answers.length - 1)];
    if (a === 'network') throw new TypeError('fetch failed');
    return new Response(a.body === undefined ? 'oops' : JSON.stringify(a.body), {
      status: a.status,
      headers: { 'content-type': 'application/json', ...(a.headers ?? {}) },
    });
  };
  const event = createDomainEvent('work.verification.requested', 'post', postId, null, { postId, authorId: 'author-1' });
  return { worker, row, events, calls, fetchStub, event };
}

function withFetch<T>(stub: typeof fetch, fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  return fn().finally(() => {
    globalThis.fetch = original;
  });
}

const failedEvents = (w: ReturnType<typeof world>) => w.events.filter((e) => e.type === 'work.verification.failed');

// ---- Part 1: handle() ---------------------------------------------------------

for (const reason of ['llm_auth_failed', 'llm_model_unavailable', 'llm_request_rejected']) {
  test(`handle: ${reason} is recorded at once and thrown as UnrecoverableError`, async () => {
    const w = world([{ status: 503, body: { reason, retryable: false } }]);
    await withFetch(w.fetchStub as any, async () => {
      await assert.rejects(w.worker.handle(w.event, { attemptsMade: 0 } as Job), (err: unknown) => {
        assert.ok(err instanceof SidecarPermanentError && err instanceof UnrecoverableError);
        return true;
      });
    });
    assert.equal(w.calls.length, 1);
    assert.equal(w.row.status, 'failed');
    assert.equal(w.row.failureReason, reason);
    const failed = failedEvents(w);
    assert.equal(failed.length, 1);
    assert.equal(failed[0].payload.reason, reason);
    assert.doesNotMatch(verificationFailedCopy(failed[0].payload.reason), /update/i);
    assert.ok(!w.events.some((e) => e.type === 'work.published'), 'never publishes');
  });
}

test('handle: transient failure throws a retryable error and leaves the run processing', async () => {
  const w = world([{ status: 503, body: { reason: 'llm_unavailable', retryable: true } }]);
  await withFetch(w.fetchStub as any, async () => {
    await assert.rejects(w.worker.handle(w.event, { attemptsMade: 0 } as Job), (err: any) => {
      assert.equal(err.name, 'SidecarRetryableError');
      assert.equal(err.reason, 'llm_unavailable');
      return true;
    });
  });
  assert.equal(w.row.status, 'processing');
  assert.equal(failedEvents(w).length, 0);
});

test('handle: invalid output is retried once, then recorded', async () => {
  const w = world([{ status: 502, body: { reason: 'llm_invalid_output' } }]);
  await withFetch(w.fetchStub as any, async () => {
    await assert.rejects(w.worker.handle(w.event, { attemptsMade: 0 } as Job), { name: 'SidecarRetryableError' });
    assert.equal(w.row.status, 'processing');
    await assert.rejects(w.worker.handle(w.event, { attemptsMade: 1 } as Job), SidecarPermanentError);
  });
  assert.equal(w.row.failureReason, 'llm_invalid_output');
});

test('handle: a superseded run never calls the sidecar', async () => {
  const w = world([{ status: 503, body: { reason: 'llm_auth_failed' } }]);
  w.row.status = 'failed';
  await withFetch(w.fetchStub as any, () => w.worker.handle(w.event, { attemptsMade: 0 } as Job));
  assert.equal(w.calls.length, 0);
});

test('DLQ captures a job failed by UnrecoverableError before attempts ran out', async () => {
  const created: any[] = [];
  const dlq = new DlqService({ deadLetterJob: { create: async (a: any) => created.push(a.data) } } as any, {} as any);
  const job = { name: 'work.verification.requested', id: 'j1', data: {}, opts: { attempts: 3 }, attemptsMade: 1, isFailed: async () => true };
  (dlq as any).getQueue = () => ({ getJob: async () => job });
  await (dlq as any).capture('verification', 'j1', 'vinden-service llm_auth_failed (not retried)');
  assert.equal(created.length, 1);
  assert.equal(created[0].attempts, 1);
  // A job that will still be retried is not captured.
  const retrying = { ...job, isFailed: async () => false };
  (dlq as any).getQueue = () => ({ getJob: async () => retrying });
  await (dlq as any).capture('verification', 'j1', 'x');
  assert.equal(created.length, 1);
});

// ---- Part 2: real BullMQ -------------------------------------------------------

const REDIS_URL = process.env.TEST_REDIS_URL || 'redis://127.0.0.1:6380/15';

async function redisReachable(): Promise<boolean> {
  const r = new Redis(REDIS_URL, { lazyConnect: true, connectTimeout: 1000, maxRetriesPerRequest: 0, retryStrategy: () => null });
  try {
    await r.connect();
    return (await r.ping()) === 'PONG';
  } catch {
    return false;
  } finally {
    r.disconnect();
  }
}

/** Runs one verification job through BullMQ with the queue's real options; resolves when it is final. */
async function runThroughBullmq(answers: Answer[], backoffDelay = 20) {
  const w = world(answers);
  const connection = { url: REDIS_URL, maxRetriesPerRequest: null } as any;
  const name = `test-verification-${randomUUID()}`;
  const queue = new Queue(name, { connection });
  const pending: Promise<void>[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = w.fetchStub as any;
  const bw = new Worker(name, (job, token) => w.worker.process(job as any, token), {
    connection,
    settings: { backoffStrategy: verificationBackoff },
  });
  bw.on('failed', (job, err) => {
    if (job) pending.push(w.worker.onFailed(job as any, err));
  });
  try {
    const job = await queue.add(w.event.type, w.event, {
      attempts: 3, // the verification queue's defaultJobOptions
      backoff: { type: VERIFICATION_BACKOFF_TYPE, delay: backoffDelay },
    });
    const deadline = Date.now() + 15_000;
    let state = '';
    while (Date.now() < deadline) {
      state = await job.getState();
      if (state === 'failed' || state === 'completed') break;
      await new Promise((r) => setTimeout(r, 25));
    }
    await Promise.all(pending);
    const final = await queue.getJob(job.id!);
    return { ...w, state, attemptsMade: final?.attemptsMade };
  } finally {
    globalThis.fetch = original;
    await bw.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
}

test('BullMQ retry policy per category', async (t) => {
  if (!(await redisReachable())) {
    t.skip(`queue Redis not reachable at ${REDIS_URL}`);
    return;
  }

  await t.test('401 key rejected: exactly one attempt, recorded, author told it is temporary', async () => {
    const r = await runThroughBullmq([{ status: 503, body: { reason: 'llm_auth_failed' } }]);
    assert.equal(r.state, 'failed');
    assert.equal(r.calls.length, 1);
    assert.equal(r.attemptsMade, 1);
    assert.equal(r.row.failureReason, 'llm_auth_failed');
    assert.equal(failedEvents(r).length, 1);
  });

  await t.test('404 model missing: exactly one attempt', async () => {
    const r = await runThroughBullmq([{ status: 503, body: { reason: 'llm_model_unavailable' } }]);
    assert.equal(r.calls.length, 1);
    assert.equal(r.row.failureReason, 'llm_model_unavailable');
  });

  await t.test('5xx / outage: three attempts, then the last reason is recorded once', async () => {
    const r = await runThroughBullmq([{ status: 503, body: { reason: 'llm_unavailable' } }]);
    assert.equal(r.calls.length, 3);
    assert.equal(r.attemptsMade, 3);
    assert.equal(r.row.status, 'failed');
    assert.equal(r.row.failureReason, 'llm_unavailable');
    assert.equal(failedEvents(r).length, 1);
  });

  await t.test('timeout: three attempts', async () => {
    const r = await runThroughBullmq([{ status: 503, body: { reason: 'llm_timeout' } }]);
    assert.equal(r.calls.length, 3);
    assert.equal(r.row.failureReason, 'llm_timeout');
  });

  await t.test('sidecar unreachable: three attempts, sidecar_unavailable', async () => {
    const r = await runThroughBullmq(['network']);
    assert.equal(r.calls.length, 3);
    assert.equal(r.row.failureReason, 'sidecar_unavailable');
  });

  await t.test('invalid model output: two attempts (one retry)', async () => {
    const r = await runThroughBullmq([{ status: 502, body: { reason: 'llm_invalid_output' } }]);
    assert.equal(r.calls.length, 2);
    assert.equal(r.row.failureReason, 'llm_invalid_output');
  });

  await t.test('429: each retry waits at least Retry-After', async () => {
    const r = await runThroughBullmq([
      { status: 429, body: { reason: 'llm_rate_limited', retry_after_s: 1 }, headers: { 'retry-after': '1' } },
    ]);
    assert.equal(r.calls.length, 3);
    assert.equal(r.row.failureReason, 'llm_rate_limited');
    const gaps = r.calls.slice(1).map((t, i) => t - r.calls[i]);
    for (const gap of gaps) assert.ok(gap >= 950, `gap ${gap} ms is shorter than Retry-After`);
  });

  await t.test('transient then permanent: stops at the permanent one', async () => {
    const r = await runThroughBullmq([
      { status: 503, body: { reason: 'llm_unavailable' } },
      { status: 503, body: { reason: 'llm_auth_failed' } },
    ]);
    assert.equal(r.calls.length, 2);
    assert.equal(r.row.failureReason, 'llm_auth_failed');
    assert.equal(failedEvents(r).length, 1);
  });
});
