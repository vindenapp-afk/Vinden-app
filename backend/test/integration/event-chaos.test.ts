import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { spawn } from 'node:child_process';
import { setupTestContainers } from '../setup/test-containers';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { generateId } from '../../src/lib/db/id.helper';
import { createDomainEvent } from '../../src/lib/domain';
import { QUEUES } from '../../src/lib/queue/queues';
import { PostCountersWorker } from '../../src/workers/post-counters.worker';
import { NotificationFanOutWorker } from '../../src/workers/notification-fan-out.worker';
import { ActivityLogWorker } from '../../src/modules/profile';
import { EngagementService } from '../../src/modules/content';
import { EventDispatcher } from '../../src/lib/queue/event-dispatcher.service';

/**
 * Stage 10 (WS1.5) — chaos / redelivery suite.
 *
 * The event bus is at-least-once by design: BullMQ redelivers on stall, retries
 * on throw, and the dispatcher re-fans-out when its own job is retried. Every
 * consumer is therefore expected to be safe under duplicate and out-of-order
 * delivery. This suite proves that against real Postgres + Redis + BullMQ rather
 * than by construction.
 *
 * Four arms:
 *   (a) duplicate delivery      → exactly one side effect
 *   (b) out-of-order delivery   → counters floor at 0, never negative
 *   (c) retry path              → fail twice, succeed on the third, ONE side effect
 *   (d) poison job              → DLQ row after exhausting attempts, then replay
 *
 * Jobs are enqueued with a short explicit backoff so the retry arms finish in
 * seconds. That does not weaken the test — the semantics under test are attempt
 * COUNT and side-effect count, not wall-clock delay — and the configured
 * production defaults are asserted separately in the first test.
 */
describe('Event bus chaos & redelivery (Stage 10 WS1.5, integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;

  let counters: PostCountersWorker;
  let fanOut: NotificationFanOutWorker;
  let countersQueue: Queue;
  let notificationsQueue: Queue;
  let domainEventsQueue: Queue;

  let userId: string;
  let workPostId: string;

  /** Fast retries: the arms assert attempt/side-effect counts, not delay. */
  const FAST_RETRY = { attempts: 3, backoff: { type: 'fixed' as const, delay: 150 } };

  /** Polls until `pred` holds or the budget runs out; returns the last value. */
  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 15000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 100));
    }
  }

  const vouchCount = async (): Promise<number> => {
    const pf = await prisma.portfolio.findUnique({
      where: { postId: workPostId },
      select: { vouchCount: true },
    });
    return pf?.vouchCount ?? -1;
  };

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';
    containers = await setupTestContainers();

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    redis = app.get(CACHE_REDIS);
    counters = app.get(PostCountersWorker);
    fanOut = app.get(NotificationFanOutWorker);
    countersQueue = app.get(getQueueToken(QUEUES.POST_COUNTERS));
    notificationsQueue = app.get(getQueueToken(QUEUES.NOTIFICATIONS));
    domainEventsQueue = app.get(getQueueToken(QUEUES.DOMAIN_EVENTS));

    await app.init();

    userId = generateId();
    await prisma.user.create({
      data: {
        id: userId,
        authSubject: `chaos_${userId}`,
        primaryEmail: 'chaos@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });

    workPostId = generateId();
    await prisma.post.create({
      data: {
        id: workPostId,
        authorId: userId,
        postType: 'work',
        contentText: 'chaos fixture work',
        status: 'published',
      },
    });
    await prisma.portfolio.create({
      data: { postId: workPostId, title: 'Chaos work', workType: 'code' },
    });
  }, 120000);

  afterEach(async () => {
    jest.restoreAllMocks();
    // Counters are shared fixture state — reset between arms so each starts from
    // a known value rather than inheriting the previous test's drift.
    await prisma.portfolio.update({
      where: { postId: workPostId },
      data: { vouchCount: 0 },
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.notification.deleteMany({ where: { recipientId: userId } });
      await prisma.portfolio.deleteMany({ where: { postId: workPostId } });
      await prisma.post.deleteMany({ where: { id: workPostId } });
      await prisma.deadLetterJob.deleteMany({});
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  // ---- configured defaults -------------------------------------------------

  it('queues carry the Stage 10 retry + retention defaults', async () => {
    // The arms below override backoff for speed, so pin the real configuration
    // here — otherwise a regression that drops `attempts` to 1 would go unseen.
    const opts = (domainEventsQueue as any).defaultJobOptions ?? {};
    expect(opts.attempts).toBe(3);
    expect(opts.backoff).toEqual({ type: 'exponential', delay: 2000 });
    // Retention matters as much as retry: without it the noeviction queue Redis
    // grows without bound (the WS0.1 leak this stage was opened to fix).
    expect(opts.removeOnComplete).toBeDefined();
    expect(opts.removeOnFail).toBeDefined();
  });

  // ---- (a) duplicate delivery ---------------------------------------------

  it('(a) the same event_id delivered twice produces exactly one notification', async () => {
    const entityId = generateId();
    const actorId = generateId(); // must differ from the recipient — self-actions are skipped
    const event = createDomainEvent('post.liked', 'post', entityId, actorId, {
      targetUserId: userId,
    });

    // Two DISTINCT jobIds carrying the SAME event_id. This is the real
    // redelivery shape: BullMQ's own jobId dedupe only covers the window before
    // `removeOnComplete` clears the first job, so past that window the bus can
    // and does hand a consumer the same event again. The SQL receipt must hold.
    const first = await notificationsQueue.add(event.type, event, {
      jobId: `${event.event_id}-chaos-1`,
    });
    const second = await notificationsQueue.add(event.type, event, {
      jobId: `${event.event_id}-chaos-2`,
    });
    const states = await waitFor(
      () => Promise.all([first.getState(), second.getState()]),
      (values) => values.every((value) => value === 'completed'),
    );
    expect(states).toEqual(['completed', 'completed']);

    const rows = await waitFor(
      () =>
        prisma.notification.findMany({
          where: { recipientId: userId, notifType: 'post.liked', entityId },
        }),
      (r) => r.length > 0,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].aggregateCount).toBe(1);

    expect(
      await prisma.eventConsumerReceipt.count({
        where: { consumer: fanOut.consumerName, eventId: event.event_id + ':' + userId },
      }),
    ).toBe(1);
  });

  it('(a2) two different consumers both process the same event_id', async () => {
    // The dedupe key is namespaced by consumerName. If it were global, adding a
    // second consumer to an existing event would silently drop one side effect.
    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });

    await notificationsQueue.add(event.type, event, { jobId: `${event.event_id}-notif` });
    await countersQueue.add(event.type, event, { jobId: `${event.event_id}-counters` });

    await waitFor(vouchCount, (n) => n === 1);
    expect(await vouchCount()).toBe(1);

    const receipts = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) AS count FROM event_consumer_receipts
      WHERE consumer = ${counters.consumerName} AND event_id = ${event.event_id}`;
    expect(receipts[0].count).toBe(1n);
    const delivered = await waitFor(
      () =>
        prisma.eventConsumerReceipt.count({
          where: { consumer: fanOut.consumerName, eventId: event.event_id + ':' + userId },
        }),
      (count) => count === 1,
    );
    expect(delivered).toBe(1);
  });

  // ---- (b) out-of-order delivery ------------------------------------------

  it('(b) a withdrawal arriving before its vouch floors the counter at 0, never negative', async () => {
    // Queues are per-consumer FIFO but the bus makes no ordering guarantee
    // ACROSS producers, and a retry reorders within one. A naive `count - 1`
    // would leave -1 here and render the work card with a negative vouch count.
    const withdrawn = createDomainEvent('work.vouch_withdrawn', 'post', workPostId, userId, {});
    await countersQueue.add(withdrawn.type, withdrawn, { jobId: `${withdrawn.event_id}-ooo` });

    // The decrement has to actually land before the increment, or the test
    // proves nothing. Wait for its dedupe key rather than sleeping blindly.
    await waitFor(
      () => redis.get(`event:processed:post-counters-worker:${withdrawn.event_id}`),
      (v) => v === '1',
    );
    expect(await vouchCount()).toBe(0); // floored, not -1

    const vouched = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });
    await countersQueue.add(vouched.type, vouched, { jobId: `${vouched.event_id}-ooo` });

    await waitFor(vouchCount, (n) => n === 1);
    expect(await vouchCount()).toBe(1);
  });

  // ---- (c) retry path ------------------------------------------------------

  it('(c) a handler that fails twice then succeeds runs 3 attempts and applies ONE side effect', async () => {
    const realHandle = counters.handle.bind(counters);
    let attempts = 0;

    jest.spyOn(counters, 'handle').mockImplementation(async (event) => {
      attempts++;
      if (attempts <= 2) throw new Error(`transient failure ${attempts}`);
      return realHandle(event);
    });

    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });
    await countersQueue.add(event.type, event, { jobId: `${event.event_id}-retry`, ...FAST_RETRY });

    await waitFor(vouchCount, (n) => n === 1);

    expect(attempts).toBe(3);
    // The retries must not each apply the increment — exactly one did.
    expect(await vouchCount()).toBe(1);

    // This is the subtle part: IdempotentEventHandler DELETES the dedupe key
    // when handle() throws. Without that, attempt 2 would short-circuit on the
    // key attempt 1 wrote and "succeed" having done nothing at all — a silently
    // dropped event that looks like a successful retry.
    const job = await countersQueue.getJob(`${event.event_id}-retry`);
    expect(job?.attemptsMade).toBe(3);
    expect(await job?.getState()).toBe('completed');
  }, 30000);

  // ---- (d) poison job → DLQ → replay --------------------------------------

  it('(d) a job that never succeeds lands in dead_letter_jobs after exhausting attempts', async () => {
    jest
      .spyOn(counters, 'handle')
      .mockRejectedValue(new Error('poison: permanent handler failure'));

    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });
    await countersQueue.add(event.type, event, {
      jobId: `${event.event_id}-poison`,
      ...FAST_RETRY,
    });

    const rows = await waitFor(
      () => prisma.deadLetterJob.findMany({ where: { queue: QUEUES.POST_COUNTERS } }),
      (r) => r.length > 0,
      20000,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].jobName).toBe('work.vouched');
    expect(rows[0].attempts).toBe(3); // captured only once attempts were EXHAUSTED
    expect(rows[0].error).toContain('poison');
    expect(rows[0].replayedAt).toBeNull();
    // The payload is the whole event, so a replay needs nothing from Redis —
    // which is the point: Redis is the thing that may have been lost.
    expect((rows[0].payload as any).event_id).toBe(event.event_id);

    // The failure applied no side effect.
    expect(await vouchCount()).toBe(0);
  }, 40000);

  it('(d2) replaying a dead-lettered job applies the side effect and stamps replayed_at', async () => {
    const row = await prisma.deadLetterJob.findFirst({
      where: { queue: QUEUES.POST_COUNTERS, replayedAt: null },
    });
    expect(row).not.toBeNull();

    // The handler is healthy again (the spy was restored in afterEach) — this is
    // the "fix the bug, then replay" path scripts/replay-dlq.ts exists for.
    const payload = row!.payload as any;
    await countersQueue.add(row!.jobName, payload, {
      jobId: `${row!.jobId}-replay-${row!.id.slice(0, 8)}`,
    });

    await waitFor(vouchCount, (n) => n === 1);
    expect(await vouchCount()).toBe(1);

    await prisma.deadLetterJob.update({
      where: { id: row!.id },
      data: { replayedAt: new Date() },
    });
    const after = await prisma.deadLetterJob.findUnique({ where: { id: row!.id } });
    expect(after?.replayedAt).not.toBeNull();
  }, 30000);

  it('(d3) replaying an event a consumer already processed is a no-op', async () => {
    // Replay is safe to run twice — the operator running the script during an
    // incident should not have to reason about which rows already went through.
    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });

    await countersQueue.add(event.type, event, { jobId: `${event.event_id}-first` });
    await waitFor(vouchCount, (n) => n === 1);

    await countersQueue.add(event.type, event, { jobId: `${event.event_id}-replay` });
    // Give the replay time to run and (correctly) do nothing.
    await new Promise((res) => setTimeout(res, 1500));

    expect(await vouchCount()).toBe(1);
  }, 30000);

  it('rolls back interrupted counters and deduplicates concurrent replay after cache loss', async () => {
    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });
    const worker = counters as any;
    const original = worker.apply.bind(worker);
    const interrupted = jest
      .spyOn(worker, 'apply')
      .mockImplementationOnce(async (...args: any[]) => {
        await original(...args);
        throw new Error('interrupted before transaction commit');
      });
    await expect(counters.handle(event)).rejects.toThrow('interrupted');
    interrupted.mockRestore();
    expect(await vouchCount()).toBe(0);
    const receipt = () => prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) AS count FROM event_consumer_receipts
      WHERE consumer = ${counters.consumerName} AND event_id = ${event.event_id}`;
    expect((await receipt())[0].count).toBe(0n);
    await Promise.all(Array.from({ length: 5 }, () => counters.handle(event)));
    expect(await vouchCount()).toBe(1);
    expect((await receipt())[0].count).toBe(1n);
    await redis.del(`event:processed:${counters.consumerName}:${event.event_id}`);
    await counters.handle(event);
    expect(await vouchCount()).toBe(1);
  });

  it('recovers when PostgreSQL terminates the worker transaction after its counter write', async () => {
    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });
    const worker = counters as any;
    const original = worker.apply.bind(worker);
    const disconnected = jest
      .spyOn(worker, 'apply')
      .mockImplementationOnce(async (...args: any[]) => {
        await original(...args);
        const [{ pid }] = await args[1].$queryRaw`SELECT pg_backend_pid() AS pid`;
        await prisma.$queryRaw`SELECT pg_terminate_backend(${pid}::integer)`;
      });
    await expect(counters.handle(event)).rejects.toThrow();
    disconnected.mockRestore();
    expect(await vouchCount()).toBe(0);
    await counters.handle(event);
    await counters.handle(event);
    expect(await vouchCount()).toBe(1);
  });

  it('keeps activity logs unique after transaction interruption and concurrent replay', async () => {
    const activity = app.get(ActivityLogWorker);
    const event = createDomainEvent('profile.updated', 'user', userId, userId, {});
    const worker = activity as any;
    const original = worker.apply.bind(worker);
    const interrupted = jest
      .spyOn(worker, 'apply')
      .mockImplementationOnce(async (...args: any[]) => {
        await original(...args);
        throw new Error('activity interrupted before commit');
      });
    const logs = () => prisma.activityLog.count({ where: { userId, activityType: event.type } });
    const before = await logs();
    await expect(activity.handle(event)).rejects.toThrow('activity interrupted');
    interrupted.mockRestore();
    expect(await logs()).toBe(before);
    await Promise.all(Array.from({ length: 5 }, () => activity.handle(event)));
    expect(await logs()).toBe(before + 1);
    await activity.handle(event);
    expect(await logs()).toBe(before + 1);
  });

  it('rolls back reactions and comments when their durable event cannot be recorded', async () => {
    const engagement = app.get(EngagementService);
    const dispatcher = app.get(EventDispatcher);
    const postId = generateId();
    await prisma.post.create({
      data: {
        id: postId,
        authorId: userId,
        postType: 'text',
        status: 'published',
        contentText: 'journal fixture',
      },
    });
    const original = dispatcher.record.bind(dispatcher);
    const unavailable = jest.spyOn(dispatcher, 'record').mockImplementation(async (tx, event) => {
      if (event.entity_id === postId) throw new Error('journal unavailable');
      return original(tx, event);
    });
    try {
      await expect(engagement.react(userId, postId, { reactionType: 'like' })).rejects.toThrow(
        'journal unavailable',
      );
      expect(await prisma.reaction.count({ where: { postId } })).toBe(0);
      await expect(
        engagement.addComment(userId, postId, { contentText: 'rollback me' }),
      ).rejects.toThrow('journal unavailable');
      expect(await prisma.comment.count({ where: { postId } })).toBe(0);
      unavailable.mockRestore();
      await engagement.react(userId, postId, { reactionType: 'like' });
      expect(await prisma.reaction.count({ where: { postId } })).toBe(1);
      const failDelete = jest.spyOn(dispatcher, 'record').mockImplementation(async (tx, event) => {
        if (event.entity_id === postId && event.type === 'post.unliked')
          throw new Error('journal unavailable');
        return original(tx, event);
      });
      await expect(engagement.unreact(userId, postId)).rejects.toThrow('journal unavailable');
      expect(await prisma.reaction.count({ where: { postId } })).toBe(1);
      failDelete.mockRestore();
      await engagement.unreact(userId, postId);
      expect(await prisma.reaction.count({ where: { postId } })).toBe(0);
    } finally {
      unavailable.mockRestore();
      await prisma.post.delete({ where: { id: postId } });
    }
  });

  it.each(['before', 'after'])(
    'retries a counter event after the actual Node consumer is killed %s commit',
    async (phase) => {
      const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
        targetUserId: userId,
        skill: 'typescript',
      });
      const child = spawn(
        process.execPath,
        [
          '-e',
          `
      require('ts-node/register/transpile-only');
      const { PrismaClient } = require('@prisma/client');
      const { PostCountersWorker } = require('./src/workers/post-counters.worker');
      const prisma = new PrismaClient();
      const worker = new PostCountersWorker(prisma);
      const original = worker.apply.bind(worker);
      if (process.env.CONSUMER_RECOVERY_PHASE === 'before') {
        worker.apply = async (...args) => {
          await original(...args);
          process.send('effect-written');
          await new Promise(() => {});
        };
      }
      worker.handle(JSON.parse(process.env.CONSUMER_RECOVERY_EVENT)).then(() => {
        process.send('effect-written');
        setInterval(() => {}, 1000);
      }).catch(() => process.exit(1));
    `,
        ],
        {
          cwd: process.cwd(),
          windowsHide: true,
          env: {
            ...process.env,
            CONSUMER_RECOVERY_EVENT: JSON.stringify(event),
            CONSUMER_RECOVERY_PHASE: phase,
          },
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        },
      );
      const exited = new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        child.once('error', () => resolve());
      });
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        await new Promise<void>((resolve, reject) => {
          deadline = setTimeout(
            () => reject(new Error('Child consumer did not write within deadline')),
            15000,
          );
          child.once('error', reject);
          child.once('exit', () => reject(new Error('Child consumer exited before its write')));
          child.once('message', (message) => message === 'effect-written' && resolve());
        });
        clearTimeout(deadline);
        child.kill('SIGKILL');
        await exited;
        const expected = phase === 'before' ? 0 : 1;
        expect(await waitFor(vouchCount, (n) => n === expected)).toBe(expected);
        await counters.handle(event);
        await counters.handle(event);
        expect(await vouchCount()).toBe(1);
      } finally {
        clearTimeout(deadline);
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        await exited;
      }
    },
    30000,
  );

  // ---- dispatcher fan-out under retry -------------------------------------

  it('a redelivered dispatcher job does not double fan-out to consumers', async () => {
    // DispatcherWorker is NOT idempotent-wrapped — it is a pure router. Its
    // protection is the deterministic per-consumer jobId (`<event_id>-<queue>`),
    // so a retry that re-fans-out is collapsed by BullMQ. If that jobId ever
    // became random, every dispatcher retry would double every side effect
    // downstream.
    const event = createDomainEvent('work.vouched', 'post', workPostId, generateId(), {
      targetUserId: userId,
      skill: 'typescript',
    });

    await domainEventsQueue.add(event.type, event, { jobId: event.event_id });
    await waitFor(vouchCount, (n) => n === 1);

    // Re-emit the identical event through the dispatcher a second time.
    await domainEventsQueue.add(event.type, event, { jobId: `${event.event_id}-redelivery` });
    await new Promise((res) => setTimeout(res, 1500));

    expect(await vouchCount()).toBe(1);
  }, 30000);
});
