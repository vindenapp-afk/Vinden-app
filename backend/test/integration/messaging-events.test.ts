import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { MessagingService } from '../../src/modules/messaging';

/**
 * Stage 4 async side-effects over the real event bus (WS8.3). Creating a group
 * emits `conversation.created`, which the dispatcher routes to NOTIFICATIONS +
 * ACTIVITY_LOG; a community conversation routes to ACTIVITY_LOG only. This
 * proves the bus wiring end-to-end (dispatcher → worker → DB row), which the
 * REST suite does not assert.
 */
describe('Messaging events (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let messaging: MessagingService;
  let userA: string;
  let userB: string;

  const waitFor = async (fn: () => Promise<boolean>, timeoutMs = 5000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await fn()) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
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
    messaging = app.get(MessagingService);
    await app.init();
  }, 90000);

  afterAll(async () => {
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany({});
    await prisma.activityLog.deleteMany({});
    await prisma.conversation.deleteMany({});
    await prisma.community.deleteMany({});
    await prisma.user.deleteMany({});
    userA = generateId();
    userB = generateId();
    await prisma.user.createMany({
      data: [
        {
          id: userA,
          authSubject: `c_${userA}`,
          primaryEmail: 'a@h.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Aya',
        },
        {
          id: userB,
          authSubject: `c_${userB}`,
          primaryEmail: 'b@h.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Ben',
        },
      ],
    });
  });

  it('creating a group writes an "added you to a group" notification for members via the bus', async () => {
    await messaging.createGroup(userA, {
      type: 'group',
      title: 'Launch Team',
      memberIds: [userB],
    } as any);

    const created = await waitFor(async () => {
      const n = await prisma.notification.findFirst({
        where: { recipientId: userB, notifType: 'conversation.created' },
      });
      return !!n;
    });
    expect(created).toBe(true);

    const notif = await prisma.notification.findFirst({ where: { recipientId: userB } });
    expect(notif?.category).toBe('activities');
    expect(notif?.templateDisplayText).toBe('added you to a group');

    // The creator never notifies themselves.
    const selfNotif = await prisma.notification.findFirst({ where: { recipientId: userA } });
    expect(selfNotif).toBeNull();
  });

  it('a group conversation does NOT write an activity-log row (only community chats do)', async () => {
    await messaging.createGroup(userA, {
      type: 'group',
      title: 'No Activity',
      memberIds: [userB],
    } as any);

    // Give the activity-log worker a chance to (not) run.
    await new Promise((r) => setTimeout(r, 1500));
    const logs = await prisma.activityLog.findMany({
      where: { activityType: 'conversation.created' },
    });
    expect(logs).toHaveLength(0);
  });

  it('resolving a community conversation logs "Started a discussion" via the bus', async () => {
    const communityId = generateId();
    await prisma.community.create({ data: { id: communityId, name: 'Devs', createdBy: userA } });
    await prisma.communityMember.create({
      data: { communityId, userId: userA, role: 'admin', status: 'active' },
    });

    await messaging.resolveCommunityConversation(userA, communityId);

    const logged = await waitFor(async () => {
      const l = await prisma.activityLog.findFirst({
        where: { userId: userA, activityType: 'conversation.created' },
      });
      return !!l;
    });
    expect(logged).toBe(true);

    const log = await prisma.activityLog.findFirst({ where: { userId: userA } });
    expect(log?.displayString).toBe('Started a discussion in a community');
  });
});
