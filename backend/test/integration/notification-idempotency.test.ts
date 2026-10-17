import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Job } from 'bullmq';
import { setupTestContainers } from '../setup/test-containers';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { generateId } from '../../src/lib/db/id.helper';
import { createDomainEvent } from '../../src/lib/domain';
import { NotificationFanOutWorker } from '../../src/workers/notification-fan-out.worker';
import { NotificationsService } from '../../src/modules/notifications';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { RealtimeEmitter } from '../../src/modules/realtime/realtime-emitter.service';

describe('NotificationFanOutWorker idempotency (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let worker: NotificationFanOutWorker;
  let userId: string;
  let peerId: string;

  beforeAll(async () => {
    containers = await setupTestContainers();

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    worker = app.get(NotificationFanOutWorker);

    await app.init();

    userId = generateId();
    await prisma.user.create({
      data: {
        id: userId,
        authSubject: `user_${userId}`,
        primaryEmail: 'notif-idempotency@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });
    peerId = generateId();
    await prisma.user.create({
      data: {
        id: peerId,
        authSubject: `user_${peerId}`,
        primaryEmail: 'notif-peer@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      await prisma.notification.deleteMany({ where: { recipientId: { in: [userId, peerId] } } });
      await prisma.user.deleteMany({ where: { id: { in: [userId, peerId] } } });
    }
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('redelivering the same event_id does not double-increment aggregateCount (P8)', async () => {
    const entityId = generateId();
    // A real social event: a distinct actor liking the recipient's post. The
    // recipient (targetUserId) must differ from the actor, otherwise the
    // worker's self-action guard short-circuits before any notification is
    // created. actorId has no FK, so an ad-hoc id is fine here.
    const actorId = generateId();
    const event = createDomainEvent('post.liked', 'post', entityId, actorId, {
      targetUserId: userId,
    });
    const job = { data: event } as unknown as Job<typeof event>;

    // Simulate BullMQ delivering the exact same job twice (e.g. a stalled-job requeue).
    await worker.process(job);
    await worker.process(job);

    const notif = await prisma.notification.findFirst({
      where: { recipientId: userId, notifType: 'post.liked', entityId },
    });

    // findFirst returns null (not undefined) when nothing matches, so assert
    // non-null explicitly — toBeDefined() would pass on a null miss.
    expect(notif).not.toBeNull();
    expect(notif?.aggregateCount).toBe(1);
  });

  it('retries after a rolled-back effect without consuming its SQL receipt', async () => {
    const entityId = generateId();
    const event = createDomainEvent('post.liked', 'post', entityId, generateId(), {
      targetUserId: userId,
    });
    // Invalid UUID fails the actual notification write after receipt insertion,
    // proving both operations roll back on the real transaction connection.
    event.actor_id = 'invalid-uuid';
    await expect(worker.process({ data: event } as Job)).rejects.toThrow();
    expect(
      await prisma.eventConsumerReceipt.count({
        where: { eventId: event.event_id + ':' + userId },
      }),
    ).toBe(0);
    event.actor_id = generateId();
    await worker.process({ data: event } as Job);
    expect(await prisma.notification.count({ where: { entityId } })).toBe(1);
  });

  it('resumes a partially committed fan-out without duplicating the first recipient', async () => {
    const entityId = generateId();
    const event = createDomainEvent(
      'conversation.created',
      'conversation',
      entityId,
      generateId(),
      { conversationType: 'group', memberIds: [userId, peerId] },
    );
    const emit = jest.spyOn(app.get(RealtimeEmitter), 'emitToUser').mockImplementationOnce(() => {
      throw new Error('Injected worker exit after commit');
    });
    try {
      await expect(worker.process({ data: event } as Job)).rejects.toThrow(
        'Injected worker exit after commit',
      );
    } finally {
      emit.mockRestore();
    }
    await worker.process({ data: event } as Job);
    await worker.process({ data: event } as Job);
    const rows = await prisma.notification.findMany({ where: { entityId } });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.aggregateCount)).toEqual([1, 1]);
  });

  it('serializes distinct concurrent events without losing aggregate increments', async () => {
    const entityId = generateId();
    const events = Array.from({ length: 8 }, () =>
      createDomainEvent('post.liked', 'post', entityId, generateId(), { targetUserId: userId }),
    );
    await Promise.all(events.map((event) => worker.process({ data: event } as Job)));
    await Promise.all(events.map((event) => worker.process({ data: event } as Job)));
    const rows = await prisma.notification.findMany({ where: { entityId } });
    expect(rows).toHaveLength(1);
    expect(rows[0].aggregateCount).toBe(8);
    expect(rows[0].aggregatedActorIds).toHaveLength(8);
  });

  it('rebuilds badges after cache loss and scopes concurrent mark-read requests to the owner', async () => {
    const service = app.get(NotificationsService);
    const redis = app.get(CACHE_REDIS);
    const before = await service.getUnreadCounts(userId);
    expect(before.all).toBeGreaterThan(0);
    await redis.del(`unread:${userId}`);
    expect(await service.getUnreadCounts(userId)).toEqual(before);
    const row = await prisma.notification.findFirstOrThrow({
      where: { recipientId: userId, isRead: false },
    });
    expect((await service.markRead(peerId, [row.id])).markedCount).toBe(0);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => service.markRead(userId, [row.id])),
    );
    expect(results.reduce((sum, result) => sum + (result.markedCount ?? 0), 0)).toBe(1);
    expect((await service.getUnreadCounts(userId)).all).toBe(before.all - 1);
  });
});
