import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

/**
 * Stage 4 REST lifecycle (WS8.3). Exercises DM/group/community flows end-to-end
 * against real Postgres + Redis: start → send → history → read → unread →
 * nonce/idempotency dedupe → delete windows → forward → blocking → group admin
 * rules → community membership derivation.
 *
 * Multi-user auth trick: the mocked SessionTokenService returns `sub === token`, so a
 * request's Bearer token *is* the caller's authSubject; we seed each user with a
 * matching authSubject and switch identity by switching the token.
 */
describe('Messaging (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;

  // token === authSubject for each seeded user
  const TA = 'clerk_user_a';
  const TB = 'clerk_user_b';
  const TC = 'clerk_user_c';
  let userA: string;
  let userB: string;
  let userC: string;

  const auth = (token: string) => `Bearer ${token}`;

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false'; // no outbound fetches in CI
    containers = await setupTestContainers();

    const clerkMock = {
      verifySessionToken: jest.fn(async (token: string) => ({
        sub: token,
        email: `${token}@hatch.app`,
        sessionId: `sess_${token}`,
      })),
      getUser: jest.fn(),
      listUserSessions: jest.fn().mockResolvedValue({ data: [] }),
      revokeSession: jest.fn().mockResolvedValue({}),
    };

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SessionTokenService)
      .useValue(clerkMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    prisma = app.get(PrismaService);
    redis = app.get(CACHE_REDIS);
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
    // Full isolation between tests.
    await prisma.conversation.deleteMany({}); // cascades participants/messages/hides
    await prisma.userConnection.deleteMany({});
    await prisma.communityMember.deleteMany({});
    await prisma.community.deleteMany({});
    await prisma.userDevice.deleteMany({});
    await prisma.userNotificationSettings.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushall();

    userA = generateId();
    userB = generateId();
    userC = generateId();
    await prisma.user.createMany({
      data: [
        {
          id: userA,
          authSubject: TA,
          primaryEmail: 'a@hatch.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Aya',
        },
        {
          id: userB,
          authSubject: TB,
          primaryEmail: 'b@hatch.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Ben',
        },
        {
          id: userC,
          authSubject: TC,
          primaryEmail: 'c@hatch.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Cid',
        },
      ],
    });
  });

  const server = () => app.getHttpServer();

  async function startDm(token: string, targetUserId: string) {
    const res = await request(server())
      .post('/api/v1/conversations')
      .set('Authorization', auth(token))
      .send({ type: 'direct', targetUserId });
    return res;
  }

  async function send(token: string, conversationId: string, body: any) {
    return request(server())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set('Authorization', auth(token))
      .send(body);
  }

  // ---- DM lifecycle -----------------------------------------------------

  describe('Direct messages', () => {
    it('starts a DM idempotently and blocks self-DM', async () => {
      const first = await startDm(TA, userB);
      expect(first.status).toBe(201);
      expect(first.body.created).toBe(true);
      const convId = first.body.conversation.id;

      const second = await startDm(TA, userB);
      expect(second.body.created).toBe(false);
      expect(second.body.conversation.id).toBe(convId);

      const self = await startDm(TA, userA);
      expect(self.status).toBe(409);
    });

    it('sends, lists history, and increments the recipient unread counter', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;

      const sent = await send(TA, convId, { contentType: 'text', contentBody: 'hello Ben' });
      expect(sent.status).toBe(201);
      expect(sent.body.message.contentBody).toBe('hello Ben');

      const history = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TB));
      expect(history.status).toBe(200);
      expect(history.body.messages).toHaveLength(1);
      expect(history.body.messages[0].contentBody).toBe('hello Ben');

      const counts = await request(server())
        .get('/api/v1/conversations/unread-counts')
        .set('Authorization', auth(TB));
      expect(counts.body.total).toBe(1);
      expect(counts.body.conversations[convId]).toBe(1);
    });

    it('clears the unread counter after mark-read', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;
      const sent = await send(TA, convId, { contentType: 'text', contentBody: 'ping' });

      await request(server())
        .post(`/api/v1/conversations/${convId}/read`)
        .set('Authorization', auth(TB))
        .send({ lastReadMessageId: sent.body.message.id })
        .expect(201);

      const counts = await request(server())
        .get('/api/v1/conversations/unread-counts')
        .set('Authorization', auth(TB));
      expect(counts.body.total).toBe(0);
    });

    it('deduplicates a retried send by client nonce', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;
      const nonce = 'nonce-abc';

      const first = await send(TA, convId, {
        contentType: 'text',
        contentBody: 'once',
        clientGeneratedNonce: nonce,
      });
      const second = await send(TA, convId, {
        contentType: 'text',
        contentBody: 'once',
        clientGeneratedNonce: nonce,
      });

      expect(second.body.message.id).toBe(first.body.message.id);
      expect(second.body.deduped).toBe(true);

      const history = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TA));
      expect(history.body.messages).toHaveLength(1);
    });

    it('deduplicates via the global Idempotency-Key header', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;

      await request(server())
        .post(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TA))
        .set('Idempotency-Key', 'idem-1')
        .send({ contentType: 'text', contentBody: 'idem' })
        .expect(201);

      await request(server())
        .post(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TA))
        .set('Idempotency-Key', 'idem-1')
        .send({ contentType: 'text', contentBody: 'idem' });

      const history = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TA));
      expect(history.body.messages).toHaveLength(1);
    });

    it('rejects an empty/whitespace-only text message', async () => {
      const { body } = await startDm(TA, userB);
      const res = await send(TA, body.conversation.id, { contentType: 'text', contentBody: '   ' });
      expect(res.status).toBe(422); // Zod validation (.trim().min(1))
    });
  });

  // ---- Delete semantics -------------------------------------------------

  describe('Delete', () => {
    it('delete-for-everyone tombstones the message for all participants', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;
      const sent = await send(TA, convId, { contentType: 'text', contentBody: 'secret' });

      await request(server())
        .delete(`/api/v1/messages/${sent.body.message.id}?scope=everyone`)
        .set('Authorization', auth(TA))
        .expect(200);

      const history = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TB));
      expect(history.body.messages).toHaveLength(1);
      expect(history.body.messages[0].deleted).toBe(true);
      expect(history.body.messages[0].contentBody).toBeUndefined();
    });

    it('non-sender cannot delete-for-everyone', async () => {
      const { body } = await startDm(TA, userB);
      const sent = await send(TA, body.conversation.id, {
        contentType: 'text',
        contentBody: 'mine',
      });
      await request(server())
        .delete(`/api/v1/messages/${sent.body.message.id}?scope=everyone`)
        .set('Authorization', auth(TB))
        .expect(403);
    });

    it('delete-for-self hides the message only for the hider', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;
      const sent = await send(TA, convId, { contentType: 'text', contentBody: 'visible-to-b' });

      await request(server())
        .delete(`/api/v1/messages/${sent.body.message.id}?scope=self`)
        .set('Authorization', auth(TA))
        .expect(200);

      const aHistory = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TA));
      expect(aHistory.body.messages).toHaveLength(0);

      const bHistory = await request(server())
        .get(`/api/v1/conversations/${convId}/messages`)
        .set('Authorization', auth(TB));
      expect(bHistory.body.messages).toHaveLength(1);
    });
  });

  // ---- Forward ----------------------------------------------------------

  describe('Forward', () => {
    it('forwards a message into another conversation', async () => {
      const dm1 = await startDm(TA, userB);
      const dm2 = await startDm(TA, userC);
      const sent = await send(TA, dm1.body.conversation.id, {
        contentType: 'text',
        contentBody: 'forward me',
      });

      const res = await request(server())
        .post(`/api/v1/messages/${sent.body.message.id}/forward`)
        .set('Authorization', auth(TA))
        .send({ targetConversationIds: [dm2.body.conversation.id] });
      expect(res.status).toBe(201);
      expect(res.body.results[0].ok).toBe(true);

      const history = await request(server())
        .get(`/api/v1/conversations/${dm2.body.conversation.id}/messages`)
        .set('Authorization', auth(TC));
      expect(history.body.messages).toHaveLength(1);
      expect(history.body.messages[0].contentBody).toBe('forward me');
    });
  });

  // ---- Blocking ---------------------------------------------------------

  describe('Blocking', () => {
    async function block(blocker: string, blocked: string) {
      await prisma.userConnection.create({
        data: {
          id: generateId(),
          userId: blocker,
          connectionId: blocked,
          state: 'blocked',
          requestedBy: blocker,
        },
      });
    }

    it('blocks starting a DM in either direction', async () => {
      await block(userA, userC);
      // Blocker → target
      expect((await startDm(TA, userC)).status).toBe(403);
      // Target → blocker (block is symmetric for DMs)
      expect((await startDm(TC, userA)).status).toBe(403);
    });

    it('blocks sending in a pre-existing DM after a block lands', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;
      await send(TA, convId, { contentType: 'text', contentBody: 'before block' });

      await block(userB, userA);

      const res = await send(TA, convId, { contentType: 'text', contentBody: 'after block' });
      expect(res.status).toBe(403);
    });
  });

  // ---- Groups -----------------------------------------------------------

  describe('Groups', () => {
    it('creates a group, then a non-admin cannot rename it', async () => {
      const create = await request(server())
        .post('/api/v1/conversations')
        .set('Authorization', auth(TA))
        .send({ type: 'group', title: 'Team', memberIds: [userB] });
      expect(create.status).toBe(201);
      const convId = create.body.conversationId;

      // admin (creator) can rename
      await request(server())
        .patch(`/api/v1/conversations/${convId}`)
        .set('Authorization', auth(TA))
        .send({ title: 'Renamed' })
        .expect(200);

      // non-admin member cannot
      await request(server())
        .patch(`/api/v1/conversations/${convId}`)
        .set('Authorization', auth(TB))
        .send({ title: 'Nope' })
        .expect(403);
    });

    it('adds a participant and fans the message to all members', async () => {
      const create = await request(server())
        .post('/api/v1/conversations')
        .set('Authorization', auth(TA))
        .send({ type: 'group', title: 'Team', memberIds: [userB] });
      const convId = create.body.conversationId;

      await request(server())
        .post(`/api/v1/conversations/${convId}/participants`)
        .set('Authorization', auth(TA))
        .send({ userIds: [userC] })
        .expect(201);

      await send(TA, convId, { contentType: 'text', contentBody: 'hi team' });

      // Both B and C see it and each has an unread count.
      for (const t of [TB, TC]) {
        const counts = await request(server())
          .get('/api/v1/conversations/unread-counts')
          .set('Authorization', auth(t));
        expect(counts.body.conversations[convId]).toBe(1);
      }
    });

    it('leaving as the last member soft-deletes the group', async () => {
      const create = await request(server())
        .post('/api/v1/conversations')
        .set('Authorization', auth(TA))
        .send({ type: 'group', title: 'Solo', memberIds: [userB] });
      const convId = create.body.conversationId;

      // B leaves, then A leaves → empty → soft-deleted
      await request(server())
        .delete(`/api/v1/conversations/${convId}/participants/me`)
        .set('Authorization', auth(TB))
        .expect(200);
      await request(server())
        .delete(`/api/v1/conversations/${convId}/participants/me`)
        .set('Authorization', auth(TA))
        .expect(200);

      const conv = await prisma.conversation.findUnique({ where: { id: convId } });
      expect(conv?.deletedAt).not.toBeNull();
    });
  });

  // ---- Community chats --------------------------------------------------

  describe('Community chats', () => {
    let communityId: string;

    beforeEach(async () => {
      communityId = generateId();
      await prisma.community.create({
        data: { id: communityId, name: 'Builders', createdBy: userA },
      });
      await prisma.communityMember.createMany({
        data: [
          { communityId, userId: userA, role: 'admin', status: 'active' },
          { communityId, userId: userB, role: 'member', status: 'active' },
        ],
      });
    });

    it('resolves the community conversation for members and rejects non-members', async () => {
      const res = await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TA));
      expect(res.status).toBe(200);
      const convId = res.body.conversation.id;

      // Non-member C is rejected.
      await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TC))
        .expect(403);

      // Idempotent: A resolving again returns the same conversation.
      const again = await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TA));
      expect(again.body.conversation.id).toBe(convId);
    });

    it('delivers a community message to members who opened the chat', async () => {
      // Both open the chat (creates participant rows / read pointers).
      const openA = await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TA));
      await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TB));
      const convId = openA.body.conversation.id;

      await send(TA, convId, { contentType: 'text', contentBody: 'welcome all' });

      const bCounts = await request(server())
        .get('/api/v1/conversations/unread-counts')
        .set('Authorization', auth(TB));
      expect(bCounts.body.conversations[convId]).toBe(1);
    });

    it('revokes access instantly when a member is banned', async () => {
      const open = await request(server())
        .get(`/api/v1/communities/${communityId}/conversation`)
        .set('Authorization', auth(TB));
      const convId = open.body.conversation.id;

      await prisma.communityMember.update({
        where: { communityId_userId: { communityId, userId: userB } },
        data: { status: 'banned' },
      });

      // Banned member can no longer send.
      const res = await send(TB, convId, { contentType: 'text', contentBody: 'still here?' });
      expect(res.status).toBe(403);
    });
  });

  // ---- Sync backfill ----------------------------------------------------

  describe('Sync', () => {
    it('returns exactly the gap since a cursor with no duplicates', async () => {
      const { body } = await startDm(TA, userB);
      const convId = body.conversation.id;

      const m1 = await send(TA, convId, { contentType: 'text', contentBody: 'one' });
      const m2 = await send(TA, convId, { contentType: 'text', contentBody: 'two' });
      const m3 = await send(TA, convId, { contentType: 'text', contentBody: 'three' });

      // B syncs from after m1 → should get m2 and m3 only.
      const sync = await request(server())
        .get(`/api/v1/messages/sync?since_id=${m1.body.message.id}`)
        .set('Authorization', auth(TB));
      expect(sync.status).toBe(200);
      const ids = sync.body.messages.map((m: any) => m.id);
      expect(ids).toEqual([m2.body.message.id, m3.body.message.id]);
      expect(ids).not.toContain(m1.body.message.id);
    });
  });

  // ---- Device registry --------------------------------------------------

  describe('Devices', () => {
    it('registers and unregisters a push token', async () => {
      await request(server())
        .put('/api/v1/devices')
        .set('Authorization', auth(TA))
        .send({ platform: 'ios', pushToken: 'tok-123' })
        .expect(200);

      let count = await prisma.userDevice.count({ where: { userId: userA } });
      expect(count).toBe(1);

      await request(server())
        .delete('/api/v1/devices/tok-123')
        .set('Authorization', auth(TA))
        .expect(200);

      count = await prisma.userDevice.count({ where: { userId: userA } });
      expect(count).toBe(0);
    });
  });
});
