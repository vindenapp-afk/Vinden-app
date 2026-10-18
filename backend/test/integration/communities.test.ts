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
import { AnalyticsRollupWorker } from '../../src/workers/analytics-rollup.worker';
import { createDomainEvent } from '../../src/lib/domain/events/event-factory';

/**
 * Stage 5 flagship lifecycle over real Postgres + Redis. Multi-user auth trick
 * (same as messaging.test): the mocked SessionTokenService returns `sub === token`, so
 * a Bearer token *is* the caller's authSubject; identity switches with the token.
 */
describe('Communities (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;

  // tokens == auth subjects; users seeded with matching authSubject
  const TOKENS = ['ua', 'ub', 'uc', 'ud', 'ue', 'uf', 'ug'];
  const ids: Record<string, string> = {};
  const auth = (t: string) => `Bearer ${t}`;

  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 8000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 200));
    }
  }

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';
    containers = await setupTestContainers();

    const sessionTokensMock = {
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
      .useValue(sessionTokensMock)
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
    await prisma.report.deleteMany({});
    await prisma.communityInvite.deleteMany({});
    await prisma.communityJoinRequest.deleteMany({});
    await prisma.communityAnalyticsDaily.deleteMany({});
    await prisma.communityMember.deleteMany({});
    await prisma.community.deleteMany({});
    await prisma.conversation.deleteMany({});
    await prisma.userConnection.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushall();

    for (const t of TOKENS) {
      ids[t] = generateId();
      await prisma.user.create({
        data: {
          id: ids[t],
          authSubject: t,
          primaryEmail: `${t}@hatch.app`,
          username: t,
          firstName: t.toUpperCase(),
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
      });
    }
  });

  const server = () => app.getHttpServer();

  async function createCommunity(token: string, body: any = {}) {
    const res = await request(server())
      .post('/api/v1/communities')
      .set('Authorization', auth(token))
      .send({ name: 'Test Community', ...body });
    return res;
  }

  // ---- Create / read -----------------------------------------------------

  it('creates a community (creator → admin) and round-trips detail with tags/guidelines', async () => {
    const res = await createCommunity('ua', {
      name: 'Founders Circle',
      description: 'A place for founders',
      tags: ['startups', 'funding'],
      guidelines: ['Be kind', 'No spam'],
    });
    expect(res.status).toBe(201);
    const communityId = res.body.communityId;

    const detail = await request(server())
      .get(`/api/v1/communities/${communityId}`)
      .set('Authorization', auth('ua'));
    expect(detail.status).toBe(200);
    expect(detail.body.name).toBe('Founders Circle');
    expect(detail.body.tags.sort()).toEqual(['funding', 'startups']);
    expect(detail.body.guidelines).toHaveLength(2);
    expect(detail.body.myMembership.role).toBe('admin');
    expect(detail.body.memberCount).toBe(1);
  });

  it('rejects an empty community name (Zod)', async () => {
    const res = await createCommunity('ua', { name: '   ' });
    expect(res.status).toBe(422); // app maps Zod validation failures to 422
  });

  it('warns on a duplicate community name but still creates', async () => {
    await createCommunity('ua', { name: 'Dup' });
    const res = await createCommunity('ub', { name: 'Dup' });
    expect(res.status).toBe(201);
    expect(res.body.warning).toMatch(/already exists/i);
  });

  // ---- Join / leave ------------------------------------------------------

  it('joins a public community instantly and increments member_count', async () => {
    const { body } = await createCommunity('ua', { name: 'Public C', visibility: 'public' });
    const communityId = body.communityId;

    const join = await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));
    expect(join.status).toBe(201);
    expect(join.body.status).toBe('joined');

    // idempotent re-join
    const rejoin = await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));
    expect(rejoin.body.status).toBe('already_member');

    const c = await prisma.community.findUnique({ where: { id: communityId } });
    expect(c!.memberCount).toBe(2);
  });

  it('blocks leaving as the only admin of a multi-member community', async () => {
    const { body } = await createCommunity('ua', { name: 'Solo Admin' });
    const communityId = body.communityId;
    await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));

    const leave = await request(server())
      .post(`/api/v1/communities/${communityId}/leave`)
      .set('Authorization', auth('ua'))
      .send({});
    expect(leave.status).toBe(409);
    expect(leave.body.detail || leave.body.message).toMatch(/must_transfer_admin/);
  });

  it('blocks the sole admin from abandoning a community, leaving it orphaned', async () => {
    const { body } = await createCommunity('ua', { name: 'Sole Member' });
    const communityId = body.communityId;

    // The creator is the only member. Leaving would strand the community with
    // zero members and no admin — and join() only ever grants `member`, so
    // there is no way to reclaim it. They must DELETE it instead.
    const leave = await request(server())
      .post(`/api/v1/communities/${communityId}/leave`)
      .set('Authorization', auth('ua'))
      .send({});
    expect(leave.status).toBe(409);
    expect(leave.body.detail || leave.body.message).toMatch(/must_delete_community/);

    // Membership and the community both survive the rejected leave.
    const c = await prisma.community.findUnique({ where: { id: communityId } });
    expect(c!.memberCount).toBe(1);
    expect(c!.deletedAt).toBeNull();
    const m = await prisma.communityMember.findFirst({ where: { communityId } });
    expect(m!.role).toBe('admin');

    // DELETE is the supported exit and does work.
    const del = await request(server())
      .delete(`/api/v1/communities/${communityId}`)
      .set('Authorization', auth('ua'));
    expect(del.status).toBeLessThan(300);
    const deleted = await prisma.community.findUnique({ where: { id: communityId } });
    expect(deleted!.deletedAt).not.toBeNull();
  });

  it('resolves community icon/cover media ids to urls derived from storage_key', async () => {
    const { body } = await createCommunity('ua', { name: 'With Images' });
    const communityId = body.communityId;

    // Stand in for a completed upload (the presign→PUT→complete round trip
    // needs real object storage; the resolution under test is the id→url step).
    const mk = async (kind: 'community_icon' | 'community_cover', key: string) => {
      const id = generateId();
      await prisma.mediaAsset.create({
        data: {
          id,
          ownerUserId: ids['ua'],
          kind,
          storageKey: key,
          // Deliberately stale — resolution must ignore this and derive from
          // storage_key, or the DHCP-rot bug reappears for community images.
          cdnUrl: 'http://192.168.0.1:9000/stale/should-not-be-used.png',
          contentType: 'image/png',
          byteSize: 1234,
          status: 'ready',
        },
      });
      return id;
    };
    const profileMediaId = await mk('community_icon', 'community_icon/ua/icon.png');
    const coverMediaId = await mk('community_cover', 'community_cover/ua/cover.png');
    await prisma.community.update({
      where: { id: communityId },
      data: { profileMediaId, coverMediaId },
    });

    const detail = await request(server())
      .get(`/api/v1/communities/${communityId}`)
      .set('Authorization', auth('ua'))
      .expect(200);

    expect(detail.body.profileUrl).toBe(
      'http://localhost:9000/test-bucket/community_icon/ua/icon.png',
    );
    expect(detail.body.coverUrl).toBe(
      'http://localhost:9000/test-bucket/community_cover/ua/cover.png',
    );
    expect(detail.body.profileUrl).not.toContain('192.168.0.1');

    // The list surfaces carry BOTH — the card renders an icon and a banner, so
    // resolving only the icon here leaves every card in Discover/Joined with a
    // blank banner while the detail page shows one.
    const expectIconAndCover = (card: any) => {
      expect(card.profileUrl).toBe('http://localhost:9000/test-bucket/community_icon/ua/icon.png');
      expect(card.coverUrl).toBe('http://localhost:9000/test-bucket/community_cover/ua/cover.png');
    };

    const mine = await request(server())
      .get('/api/v1/communities/mine')
      .set('Authorization', auth('ua'))
      .expect(200);
    expectIconAndCover(mine.body.communities.find((c: any) => c.id === communityId));

    const discover = await request(server())
      .get('/api/v1/communities/recommended')
      .set('Authorization', auth('ua'))
      .expect(200);
    expectIconAndCover(discover.body.communities.find((c: any) => c.id === communityId));
  });

  it('accepts community_icon / community_cover at the presign endpoint', async () => {
    for (const kind of ['community_icon', 'community_cover']) {
      const res = await request(server())
        .post('/api/v1/media/presign')
        .set('Authorization', auth('ua'))
        .send({ kind, contentType: 'image/png', byteSize: 2048 });
      expect(res.status).toBe(201);
      expect(res.body.mediaId).toBeTruthy();
      expect(res.body.uploadUrl).toContain(`${kind}/`);
    }
  });

  // ---- Private membership flow ------------------------------------------

  it('private community: request → approve → member; non-member sees redacted card', async () => {
    const { body } = await createCommunity('ua', { name: 'Private C', visibility: 'private' });
    const communityId = body.communityId;

    // Non-member detail is redacted
    const redacted = await request(server())
      .get(`/api/v1/communities/${communityId}`)
      .set('Authorization', auth('ub'));
    expect(redacted.body.limited).toBe(true);
    expect(redacted.body.guidelines).toBeUndefined();

    // Request to join → 202-ish 'requested'
    const req = await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));
    expect(req.body.status).toBe('requested');

    // Admin sees the request and approves
    const list = await request(server())
      .get(`/api/v1/communities/${communityId}/join-requests`)
      .set('Authorization', auth('ua'));
    expect(list.body.requests).toHaveLength(1);
    const requestId = list.body.requests[0].requestId;

    const approve = await request(server())
      .post(`/api/v1/communities/${communityId}/join-requests/${requestId}/approve`)
      .set('Authorization', auth('ua'));
    expect(approve.status).toBe(201);

    const m = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: ids['ub'] } },
    });
    expect(m!.status).toBe('active');

    // Double-approve → 409
    const again = await request(server())
      .post(`/api/v1/communities/${communityId}/join-requests/${requestId}/approve`)
      .set('Authorization', auth('ua'));
    expect(again.status).toBe(409);
  });

  // ---- Role caps ---------------------------------------------------------

  it('enforces the ≥1-admin invariant: demoting the last admin → 409', async () => {
    const { body } = await createCommunity('ua', { name: 'Roles C' });
    const communityId = body.communityId;
    await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));

    const res = await request(server())
      .patch(`/api/v1/communities/${communityId}/members/${ids['ua']}/role`)
      .set('Authorization', auth('ua'))
      .send({ role: 'moderator' });
    expect(res.status).toBe(409);
  });

  it('enforces the admin cap (≤5) under CONCURRENT role assignments', async () => {
    const { body } = await createCommunity('ua', { name: 'Cap C' });
    const communityId = body.communityId;
    // ua is admin (1). Join ub..ug (6 more members).
    for (const t of ['ub', 'uc', 'ud', 'ue', 'uf', 'ug']) {
      await request(server())
        .post(`/api/v1/communities/${communityId}/join`)
        .set('Authorization', auth(t));
    }

    // Concurrently promote all 6 to admin. Only 4 can succeed (cap 5, ua already admin).
    const results = await Promise.all(
      ['ub', 'uc', 'ud', 'ue', 'uf', 'ug'].map((t) =>
        request(server())
          .patch(`/api/v1/communities/${communityId}/members/${ids[t]}/role`)
          .set('Authorization', auth('ua'))
          .send({ role: 'admin' }),
      ),
    );
    const ok = results.filter((r) => r.status === 200 || r.status === 201).length;
    const capped = results.filter((r) => r.status === 422).length;

    const admins = await prisma.communityMember.count({
      where: { communityId, role: 'admin', status: 'active' },
    });
    expect(admins).toBe(5); // never exceeds the cap under concurrency
    expect(ok).toBe(4);
    expect(capped).toBe(2);
  });

  // ---- Ban revokes access ------------------------------------------------

  it('bans a member → they cannot rejoin and lose community-chat access', async () => {
    const { body } = await createCommunity('ua', { name: 'Ban C' });
    const communityId = body.communityId;
    await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));

    const ban = await request(server())
      .post(`/api/v1/communities/${communityId}/members/${ids['ub']}/ban`)
      .set('Authorization', auth('ua'));
    expect(ban.status).toBe(201);

    // Rejoin blocked
    const rejoin = await request(server())
      .post(`/api/v1/communities/${communityId}/join`)
      .set('Authorization', auth('ub'));
    expect(rejoin.status).toBe(403);

    // Community chat unreachable (Stage-4 derive-at-check-time payoff)
    const chat = await request(server())
      .get(`/api/v1/communities/${communityId}/conversation`)
      .set('Authorization', auth('ub'));
    expect(chat.status).toBe(403);
  });

  // ---- Recommended list (onboarding gap) --------------------------------

  it('lists recommended communities (reachable pre-onboarding)', async () => {
    const c = await prisma.community.create({
      data: { id: generateId(), name: 'Rec', visibility: 'public', isRecommended: true },
    });
    // A not-yet-onboarded user must still reach the recommended list.
    await prisma.user.update({
      where: { id: ids['ub'] },
      data: { isOnboardingComplete: false, accountStatus: 'pending_onboarding' },
    });
    const res = await request(server())
      .get('/api/v1/communities/recommended')
      .set('Authorization', auth('ub'));
    expect(res.status).toBe(200);
    expect(res.body.communities.map((x: any) => x.id)).toContain(c.id);
  });

  // ---- Moderation --------------------------------------------------------

  it('moderator removes a reported member (ban) via the panel', async () => {
    const { body } = await createCommunity('ua', { name: 'Mod C' });
    const communityId = body.communityId;
    for (const t of ['ub', 'uc']) {
      await request(server())
        .post(`/api/v1/communities/${communityId}/join`)
        .set('Authorization', auth(t));
    }
    // uc reports ub (member report)
    const report = await request(server())
      .post(`/api/v1/communities/${communityId}/members/${ids['ub']}/report`)
      .set('Authorization', auth('uc'))
      .send({ reason: 'spam' });
    expect(report.status).toBe(201);

    // Admin (moderator+) lists reports
    const list = await request(server())
      .get(`/api/v1/communities/${communityId}/reports?entityType=profile`)
      .set('Authorization', auth('ua'));
    expect(list.body.reports).toHaveLength(1);
    const reportId = list.body.reports[0].reportId;

    // remove → bans ub
    const action = await request(server())
      .post(`/api/v1/communities/${communityId}/reports/${reportId}/action`)
      .set('Authorization', auth('ua'))
      .send({ action: 'remove' });
    expect(action.status).toBe(201);
    expect(action.body.status).toBe('actioned');

    const banned = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: ids['ub'] } },
    });
    expect(banned!.status).toBe('banned');

    // Analyst-only? A plain member hitting the panel → 403
    const denied = await request(server())
      .get(`/api/v1/communities/${communityId}/reports`)
      .set('Authorization', auth('uc'));
    expect(denied.status).toBe(403);
  });

  // ---- Analytics rollup --------------------------------------------------

  it('projects joins into community_analytics_daily (rollup worker)', async () => {
    const { body } = await createCommunity('ua', { name: 'Analytics C' });
    const communityId = body.communityId;
    for (const t of ['ub', 'uc']) {
      await request(server())
        .post(`/api/v1/communities/${communityId}/join`)
        .set('Authorization', auth(t));
    }

    // Rollup is async (BullMQ). Wait for the daily row to reflect the 2 joins.
    const row = await waitFor(
      () =>
        prisma.communityAnalyticsDaily.findFirst({
          where: { communityId },
          orderBy: { date: 'desc' },
        }),
      (r) => !!r && r.membersJoined >= 2,
      10000,
    );
    expect(row).toBeTruthy();
    expect(row!.membersJoined).toBeGreaterThanOrEqual(2);

    // Analyst read (ua is admin ⊃ analyst)
    const panel = await request(server())
      .get(`/api/v1/communities/${communityId}/analytics?range=30`)
      .set('Authorization', auth('ua'));
    expect(panel.status).toBe(200);
    expect(panel.body.memberMetrics.joined).toBeGreaterThanOrEqual(2);
    expect(panel.body.formula).toBe('hour_buckets_v0');
  });

  it('commits an analytics receipt with its effect and safely replays one event', async () => {
    const { body } = await createCommunity('ua', { name: 'Replay Analytics' });
    const communityId = body.communityId;
    const worker = app.get(AnalyticsRollupWorker);
    const event = createDomainEvent('community.joined', 'community', communityId, ids['ub'], {
      communityId,
    });

    await Promise.all([worker.handle(event), worker.handle(event)]);
    await worker.handle(event);

    const row = await prisma.communityAnalyticsDaily.findFirst({ where: { communityId } });
    expect(row?.membersJoined).toBe(1);
    expect(
      await prisma.eventConsumerReceipt.count({
        where: { consumer: worker.consumerName, eventId: event.event_id },
      }),
    ).toBe(1);

    const date = new Date(`${event.occurred_at.slice(0, 10)}T00:00:00.000Z`);
    await prisma.communityAnalyticsDaily.update({
      where: { communityId_date: { communityId, date } },
      data: { membersJoined: 2147483647 },
    });
    const failing = createDomainEvent(
      'community.joined',
      'community',
      communityId,
      ids['ub'],
      { communityId },
    );
    await expect(worker.handle(failing)).rejects.toThrow();
    expect(
      await prisma.eventConsumerReceipt.count({
        where: { consumer: worker.consumerName, eventId: failing.event_id },
      }),
    ).toBe(0);
    expect(
      (await prisma.communityAnalyticsDaily.findFirst({ where: { communityId } }))?.membersJoined,
    ).toBe(2147483647);
  });

  // ---- Invites via messaging --------------------------------------------

  it('invites a member: notification + DM land, and accept joins directly', async () => {
    const { body } = await createCommunity('ua', { name: 'Invite C', visibility: 'private' });
    const communityId = body.communityId;

    const invite = await request(server())
      .post(`/api/v1/communities/${communityId}/invites`)
      .set('Authorization', auth('ua'))
      .send({ inviteeIds: [ids['ub']] });
    expect(invite.status).toBe(201);
    expect(invite.body.results[0].status).toBe('invited');
    expect(invite.body.results[0].dmDelivered).toBe(true);

    // A DM conversation now exists between ua and ub
    const convCount = await prisma.conversation.count({ where: { type: 'direct' } });
    expect(convCount).toBe(1);

    // Invitee accepts → joins the PRIVATE community directly (invite is approval)
    const myInvites = await request(server())
      .get('/api/v1/communities/invites')
      .set('Authorization', auth('ub'));
    expect(myInvites.body.invites).toHaveLength(1);
    const inviteId = myInvites.body.invites[0].inviteId;

    const accept = await request(server())
      .post(`/api/v1/communities/invites/${inviteId}/accept`)
      .set('Authorization', auth('ub'));
    expect(accept.status).toBe(201);
    expect(accept.body.status).toBe('joined');

    const m = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: ids['ub'] } },
    });
    expect(m!.status).toBe('active');
  });
});
