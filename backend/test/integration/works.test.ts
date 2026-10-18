import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { PortfolioService } from '../../src/modules/content';
import { WorkAnalyticsService } from '../../src/modules/works';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

/**
 * Stage 9 flagship: the Work-Section social/engagement loop over real Postgres +
 * Redis + BullMQ — vouches + micro-references, the like→vouch replacement scoped
 * to works, community sharing surfaced at share time, view/click capture with
 * recruiter segmentation, the nightly rollup + creator analytics, and the ranked
 * feed sorts (WS9.3).
 */
describe('Works & Social (Stage 9, integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;
  let portfolios: PortfolioService;
  let analytics: WorkAnalyticsService;

  const TOKENS = ['ca', 'cb', 'cc']; // creator, viewer, recruiter
  const ids: Record<string, string> = {};
  const auth = (t: string) => `Bearer ${t}`;
  const server = () => app.getHttpServer();

  /**
   * Vinden V1: `createPortfolio(..., status: 'published')` only SUBMITS a work —
   * it lands in `pending_verification` and VerificationWorker promotes it once
   * the report passes. There is no sidecar in this suite, so stand in for the
   * pipeline's final step: everything below tests the social layer of a LIVE
   * work, not the gate (see verification.test.ts for that).
   */
  async function goLive(postId: string): Promise<string> {
    await prisma.post.update({ where: { id: postId }, data: { status: 'published' } });
    return postId;
  }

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
    portfolios = app.get(PortfolioService);
    analytics = app.get(WorkAnalyticsService);
    await app.init();
  }, 90000);

  afterAll(async () => {
    await new Promise((res) => setTimeout(res, 1500));
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  let workId: string;
  let companyId: string;
  let communityId: string;

  beforeEach(async () => {
    await prisma.workVouch.deleteMany({});
    await prisma.workView.deleteMany({});
    await prisma.workLinkClick.deleteMany({});
    await prisma.workCommunityShare.deleteMany({});
    await prisma.workDailyStat.deleteMany({});
    await prisma.notification.deleteMany({});
    await prisma.reaction.deleteMany({});
    await prisma.post.deleteMany({});
    await prisma.companyMember.deleteMany({});
    await prisma.company.deleteMany({});
    await prisma.communityMember.deleteMany({});
    await prisma.community.deleteMany({});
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
          lastActiveAt: new Date(),
        },
      });
    }

    // cc is a recruiter: admin of a live company.
    companyId = generateId();
    await prisma.company.create({
      data: { id: companyId, name: 'RecruitCo', createdBy: ids.cc, industryTags: [] },
    });
    await prisma.companyMember.create({
      data: { companyId, userId: ids.cc, role: 'admin' },
    });

    // A community the creator (ca) can post into.
    communityId = generateId();
    await prisma.community.create({
      data: { id: communityId, name: 'Builders', postingAccess: 'everyone', createdBy: ids.ca },
    });
    await prisma.communityMember.create({
      data: { communityId, userId: ids.ca, role: 'admin', status: 'active' },
    });

    // ca publishes a work with skills + intents (via the content barrel).
    const work = await portfolios.createPortfolio(ids.ca, {
      title: 'Awesome Project',
      workType: 'code',
      visibility: 'everyone',
      isCurrent: false,
      selfProject: true,
      blocks: [],
      status: 'published',
      skills: ['react', 'typescript'],
      intents: [{ intentType: 'collaborators', detail: 'Backend Dev' }],
    } as any);
    workId = await goLive(work.id);
  });

  it('runs the vouch → micro-reference → like-block loop', async () => {
    // Viewer vouches a skill.
    const vouched = await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'React', note: 'Great component design' })
      .expect(201);
    expect(vouched.body).toMatchObject({ vouched: true, vouchCount: 1 });

    // Duplicate vouch is an idempotent no-op (count unchanged).
    const dup = await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'react' })
      .expect(201);
    expect(dup.body.vouchCount).toBe(1);

    // Vouch appears in the list + the creator's micro-references.
    const list = await request(server())
      .get(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].skill).toBe('react');

    const received = await request(server())
      .get(`/api/v1/users/${ids.ca}/vouches-received`)
      .set('Authorization', auth('cb'))
      .expect(200);
    expect(received.body).toEqual([{ skill: 'react', vouchCount: 1, voucherCount: 1 }]);

    // Profile detail embeds vouchedSkills.
    const profile = await request(server())
      .get(`/api/v1/profiles/ca`)
      .set('Authorization', auth('cb'))
      .expect(200);
    expect(profile.body.vouchedSkills).toEqual([
      { skill: 'react', vouchCount: 1, voucherCount: 1 },
    ]);

    // Creator is notified of the vouch (async via the bus).
    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.ca, notifType: 'work.vouched' },
        }),
      (n) => !!n,
    );
    expect(notif).toBeTruthy();

    // Author cannot vouch their own work.
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('ca'))
      .send({ skill: 'react' })
      .expect(403);

    // Vouch for a skill not on the work → 422.
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'rust' })
      .expect(422);

    // Like is blocked on works (422) but still works on a text post.
    await request(server())
      .post(`/api/v1/posts/${workId}/react`)
      .set('Authorization', auth('cb'))
      .send({ reactionType: 'like' })
      .expect(422);

    const textPost = await prisma.post.create({
      data: {
        id: generateId(),
        authorId: ids.ca,
        postType: 'text',
        contentText: 'hi',
        status: 'published',
      },
    });
    await request(server())
      .post(`/api/v1/posts/${textPost.id}/react`)
      .set('Authorization', auth('cb'))
      .send({ reactionType: 'like' })
      .expect(201);

    // Withdraw is idempotent and removes the row.
    const removed = await request(server())
      .delete(`/api/v1/works/${workId}/vouches/react`)
      .set('Authorization', auth('cb'))
      .expect(200);
    expect(removed.body).toEqual({ removed: true });
    expect(await prisma.workVouch.count({ where: { postId: workId } })).toBe(0);
  }, 30000);

  it('enforces the 10/day vouch rate limit', async () => {
    // 10 requests allowed (idempotent dupes still consume the budget), 11th → 429.
    for (let i = 0; i < 10; i++) {
      await request(server())
        .post(`/api/v1/works/${workId}/vouches`)
        .set('Authorization', auth('cb'))
        .send({ skill: 'react' })
        .expect(201);
    }
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'react' })
      .expect(429);
  }, 30000);

  it('manages skills/intents post-window and vouch-protects skill removal', async () => {
    // Vouch 'react' so it becomes protected.
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'react' })
      .expect(201);

    // Removing the vouched skill → 409 skill_has_vouches.
    await request(server())
      .put(`/api/v1/works/${workId}/skills`)
      .set('Authorization', auth('ca'))
      .send({ skills: ['typescript'] })
      .expect(409);

    // Keeping it + adding one is allowed.
    await request(server())
      .put(`/api/v1/works/${workId}/skills`)
      .set('Authorization', auth('ca'))
      .send({ skills: ['react', 'typescript', 'graphql'] })
      .expect(200);

    // Replace intents + flip status.
    const putIntents = await request(server())
      .put(`/api/v1/works/${workId}/intents`)
      .set('Authorization', auth('ca'))
      .send({ intents: [{ intentType: 'hiring', detail: 'Frontend' }] })
      .expect(200);
    const intentId = putIntents.body.intents[0].id;
    const flipped = await request(server())
      .patch(`/api/v1/works/${workId}/intents/${intentId}`)
      .set('Authorization', auth('ca'))
      .send({ status: 'filled' })
      .expect(200);
    expect(flipped.body.status).toBe('filled');
  }, 30000);

  it('shares to a community and surfaces the work in that community feed at share time', async () => {
    const shared = await request(server())
      .post(`/api/v1/works/${workId}/share`)
      .set('Authorization', auth('ca'))
      .send({ communityIds: [communityId] })
      .expect(201);
    expect(shared.body.results).toEqual([{ communityId, status: 'shared' }]);

    // The work now surfaces in the community feed (it was never posted there).
    const feed = await request(server())
      .get(`/api/v1/communities/${communityId}/feed`)
      .set('Authorization', auth('ca'))
      .expect(200);
    expect(feed.body.items.some((i: any) => i.id === workId)).toBe(true);

    // A connections-only work is not shareable (422 work_not_shareable).
    const priv = await portfolios.createPortfolio(ids.ca, {
      title: 'Private Work',
      workType: 'code',
      visibility: 'connections',
      isCurrent: false,
      selfProject: true,
      blocks: [],
      status: 'published',
      skills: [],
      intents: [],
    } as any);
    await goLive(priv.id);
    await request(server())
      .post(`/api/v1/works/${priv.id}/share`)
      .set('Authorization', auth('ca'))
      .send({ communityIds: [communityId] })
      .expect(422);
  }, 30000);

  it('captures views/clicks with recruiter segmentation and rolls up analytics', async () => {
    // Viewer view (counted), repeat view within window (204), recruiter view.
    await request(server())
      .post(`/api/v1/works/${workId}/view`)
      .set('Authorization', auth('cb'))
      .send({ source: 'feed', dwellSeconds: 12 })
      .expect(201);
    await request(server())
      .post(`/api/v1/works/${workId}/view`)
      .set('Authorization', auth('cb'))
      .send({ source: 'feed' })
      .expect(204);
    await request(server())
      .post(`/api/v1/works/${workId}/view`)
      .set('Authorization', auth('cc'))
      .send({ source: 'profile', dwellSeconds: 40 })
      .expect(201);
    // Self-view is not counted.
    await request(server())
      .post(`/api/v1/works/${workId}/view`)
      .set('Authorization', auth('ca'))
      .send({ source: 'direct' })
      .expect(204);
    // A link click.
    await request(server())
      .post(`/api/v1/works/${workId}/link-click`)
      .set('Authorization', auth('cb'))
      .send({ linkType: 'github' })
      .expect(201);
    // A vouch (for vouchesBySkill totals).
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'react' })
      .expect(201);

    // Roll up TODAY (the views were inserted just now). Idempotent re-run.
    await analytics.rollupDaily(new Date());
    const firstRow = await prisma.workDailyStat.findFirst({ where: { postId: workId } });
    await analytics.rollupDaily(new Date());
    const secondRow = await prisma.workDailyStat.findFirst({ where: { postId: workId } });
    expect(secondRow).toEqual(firstRow); // idempotent

    // Owner analytics.
    const owned = await request(server())
      .get(`/api/v1/works/${workId}/analytics`)
      .set('Authorization', auth('ca'))
      .expect(200);
    expect(owned.body.totals.uniqueViews).toBe(2); // cb + cc
    expect(owned.body.totals.recruiterViews).toBe(1); // cc only
    expect(owned.body.totals.linkClicks).toBe(1);
    expect(owned.body.totals.vouchesBySkill).toEqual([{ skill: 'react', count: 1 }]);

    // Non-owner is forbidden.
    await request(server())
      .get(`/api/v1/works/${workId}/analytics`)
      .set('Authorization', auth('cb'))
      .expect(403);

    // The recruiter-view notification fires for the author.
    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.ca, notifType: 'work.recruiter_viewed' },
        }),
      (n) => !!n,
    );
    expect(notif).toBeTruthy();

    // Profile aggregate reads the rollup.
    const me = await request(server())
      .get(`/api/v1/me/work-analytics`)
      .set('Authorization', auth('ca'))
      .expect(200);
    expect(me.body.recruiterViewsThisWeek).toBeGreaterThanOrEqual(1);
    expect(me.body.trendingSkill).toBe('react');
  }, 40000);

  it('ranks the works feed by engagement (recommended) and by counter (most_vouched)', async () => {
    // A second, zero-engagement work by a different author so the feed has 2 rows.
    const fresh = await portfolios.createPortfolio(ids.cc, {
      title: 'Fresh Work',
      workType: 'code',
      visibility: 'everyone',
      isCurrent: false,
      selfProject: true,
      blocks: [],
      status: 'published',
      skills: ['react'],
      intents: [],
    } as any);
    await goLive(fresh.id);

    // Engage the first work (vouch bumps the denorm via the bus).
    await request(server())
      .post(`/api/v1/works/${workId}/vouches`)
      .set('Authorization', auth('cb'))
      .send({ skill: 'react' })
      .expect(201);
    await waitFor(
      () => prisma.portfolio.findUnique({ where: { postId: workId } }),
      (p) => (p?.vouchCount ?? 0) >= 1,
    );

    // most_vouched: the vouched work ranks above the fresh one.
    const mv = await request(server())
      .get(`/api/v1/works/feed?sort=most_vouched`)
      .set('Authorization', auth('cb'))
      .expect(200);
    const mvIds = mv.body.items.map((i: any) => i.id);
    expect(mvIds).toContain(workId);
    expect(mvIds.indexOf(workId)).toBeLessThan(mvIds.indexOf(fresh.id));

    // Card carries workMeta (vouches, not likes).
    const card = mv.body.items.find((i: any) => i.id === workId);
    expect(card.workMeta.vouchCount).toBeGreaterThanOrEqual(1);
    expect(card.workMeta.skills).toEqual(expect.arrayContaining(['react', 'typescript']));

    // recommended: the engaged work outranks the fresh one.
    const rec = await request(server())
      .get(`/api/v1/works/feed?sort=recommended`)
      .set('Authorization', auth('cb'))
      .expect(200);
    const recIds = rec.body.items.map((i: any) => i.id);
    expect(recIds.indexOf(workId)).toBeLessThan(recIds.indexOf(fresh.id));
  }, 40000);
});
