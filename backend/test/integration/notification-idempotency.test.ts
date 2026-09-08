import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Job } from 'bullmq';
import { setupTestContainers } from '../setup/test-containers';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { generateId } from '../../src/lib/db/id.helper';
import { createDomainEvent } from '../../src/lib/domain';
import { NotificationFanOutWorker } from '../../src/workers/notification-fan-out.worker';

describe('NotificationFanOutWorker idempotency (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let worker: NotificationFanOutWorker;
  let userId: string;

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
        clerkId: `user_${userId}`,
        primaryEmail: 'notif-idempotency@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      await prisma.notification.deleteMany({ where: { recipientId: userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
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
});
