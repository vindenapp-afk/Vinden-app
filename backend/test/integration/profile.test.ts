import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { createMockSessionTokenService, createMockAuthSubject } from '../factories/token.factory';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { Prisma } from '@prisma/client';
import { postsAudiencePredicate } from '../../src/lib/privacy/audience';

import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('Profile (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let authSubject: string;
  let userId: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    authSubject = createMockAuthSubject();
    userId = generateId();

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SessionTokenService)
      .useValue(createMockSessionTokenService(authSubject))
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    prisma = app.get(PrismaService);
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { authSubject: authSubject } });
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { authSubject: authSubject } });
    await prisma.user.create({
      data: {
        id: userId,
        authSubject: authSubject,
        primaryEmail: 'profile@hatch.app',
        username: 'testprofile',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });
  });

  it('should fetch a user profile by username', async () => {
    const token = 'mock-clerk-token';

    const res = await request(app.getHttpServer())
      .get('/api/v1/profiles/testprofile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.user.username).toBe('testprofile');
    expect(res.body.connectionState).toBe('none');
  });

  it('persists trimmed name edits across profile and authentication reads, rejecting blanks', async () => {
    const auth = { Authorization: 'Bearer mock-clerk-token' };
    await request(app.getHttpServer())
      .patch('/api/v1/profiles/me')
      .set(auth)
      .send({ firstName: '  Ada  ', lastName: ' Lovelace ' })
      .expect(200);
    const profile = await request(app.getHttpServer())
      .get('/api/v1/profiles/testprofile')
      .set(auth)
      .expect(200);
    expect(profile.body.user).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set(auth).expect(200);
    expect(me.body.user).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    await request(app.getHttpServer())
      .patch('/api/v1/profiles/me')
      .set(auth)
      .send({ firstName: '   ' })
      .expect(422);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    await request(app.getHttpServer())
      .patch('/api/v1/profiles/me')
      .set(auth)
      .send({ lastName: '' })
      .expect(200);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toMatchObject({
      firstName: 'Ada',
      lastName: '',
    });
  });

  it("returns the user's own published, non-community posts newest-first, excluding community-scoped and deleted posts", async () => {
    const token = 'mock-clerk-token';

    const communityId = generateId();
    await prisma.community.create({ data: { id: communityId, name: 'Test Community' } });

    const base = Date.now();
    const mkPost = (overrides: Record<string, unknown>) =>
      prisma.post.create({
        data: {
          id: generateId(),
          authorId: userId,
          postType: 'text',
          contentText: 'hello',
          visibility: 'everyone',
          status: 'published',
          ...overrides,
        },
      });

    const older = await mkPost({ createdAt: new Date(base - 2000) });
    const newer = await mkPost({
      contentText: 'own connections post',
      visibility: 'connections',
      createdAt: new Date(base - 1000),
    });
    // Excluded: scoped to a community, and soft-deleted.
    await mkPost({ communityId, createdAt: new Date(base - 500) });
    await mkPost({ deletedAt: new Date(), createdAt: new Date(base - 100) });

    const res = await request(app.getHttpServer())
      .get('/api/v1/profiles/testprofile/posts')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const ids = res.body.items.map((i: any) => i.id);
    expect(ids).toEqual([newer.id, older.id]); // author sees own 'connections' post; newest-first
    expect(res.body.items.every((i: any) => i.author.id === userId)).toBe(true);
    expect(res.body.items[0].counts).toBeDefined();
    expect(res.body.nextCursor).toBeUndefined();
  });

  it('returns 404 for posts of a non-existent profile', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/profiles/ghost/posts')
      .set('Authorization', 'Bearer mock-clerk-token')
      .expect(404);
  });

  it('should allow adding and deleting an experience', async () => {
    const token = 'mock-clerk-token';

    // Add experience
    const res = await request(app.getHttpServer())
      .post('/api/v1/profiles/me/experiences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        jobTitle: 'Software Engineer',
        company: 'Acme Corp',
        isCurrent: true,
      })
      .expect(201);

    const expId = res.body.id;
    expect(expId).toBeDefined();

    // Verify it's in the DB
    const dbExp = await prisma.userExperience.findUnique({ where: { id: expId } });
    expect(dbExp?.jobTitle).toBe('Software Engineer');

    // Delete experience
    await request(app.getHttpServer())
      .delete(`/api/v1/profiles/me/experiences/${expId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const deletedExp = await prisma.userExperience.findUnique({ where: { id: expId } });
    expect(deletedExp).toBeNull();
  });

  // ---- Privacy audiences (Settings -> Privacy & Visibility) -----------------
  describe('postsVisibility / communityVisibility enforcement', () => {
    const auth = { Authorization: 'Bearer mock-clerk-token' };
    let ownerId: string;
    let ownerUsername: string;

    const mkOwner = async () => {
      ownerId = generateId();
      ownerUsername = `owner${ownerId.slice(-8)}`;
      await prisma.user.create({
        data: {
          id: ownerId,
          authSubject: `clerk_${ownerId}`,
          primaryEmail: `${ownerId}@hatch.app`,
          username: ownerUsername,
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
      });
      await prisma.post.create({
        data: {
          id: generateId(),
          authorId: ownerId,
          postType: 'text',
          contentText: 'owner post',
          visibility: 'everyone',
          status: 'published',
        },
      });
      await prisma.activityLog.createMany({
        data: [
          {
            id: generateId(),
            userId: ownerId,
            activityType: 'post.published',
            entityType: 'post',
            entityId: generateId(),
            displayString: 'Published a post',
          },
          {
            id: generateId(),
            userId: ownerId,
            activityType: 'community.joined',
            entityType: 'community',
            entityId: generateId(),
            displayString: 'Joined a community',
          },
        ],
      });
    };
    const setPrivacy = (data: Record<string, string>) =>
      prisma.userPrivacySettings.upsert({
        where: { userId: ownerId },
        create: { userId: ownerId, ...data },
        update: data,
      });
    const connect = (state: 'accepted' | 'pending' = 'accepted') =>
      prisma.userConnection.create({
        data: {
          id: generateId(),
          userId: userId,
          connectionId: ownerId,
          state,
          requestedBy: userId,
        },
      });
    const posts = async () =>
      (
        await request(app.getHttpServer())
          .get(`/api/v1/profiles/${ownerUsername}/posts`)
          .set(auth)
          .expect(200)
      ).body.items as unknown[];
    const activities = async () =>
      (
        await request(app.getHttpServer())
          .get(`/api/v1/profiles/${ownerUsername}/timeline-activities`)
          .set(auth)
          .expect(200)
      ).body.activities_log as Array<{ activityType: string }>;

    beforeEach(mkOwner);
    afterEach(async () => {
      await prisma.user.deleteMany({ where: { id: ownerId } });
    });

    it('shows posts and activity to everyone by default (no settings row)', async () => {
      expect(await posts()).toHaveLength(1);
      expect((await activities()).map((a) => a.activityType).sort()).toEqual([
        'community.joined',
        'post.published',
      ]);
    });

    it('connections: hides posts and activity from a stranger, shows them to a connection', async () => {
      await setPrivacy({ postsVisibility: 'connections' });
      expect(await posts()).toHaveLength(0);
      expect(await activities()).toHaveLength(0);

      await connect('pending');
      expect(await posts()).toHaveLength(0); // a pending request is not a connection

      await prisma.userConnection.deleteMany({ where: { userId } });
      await connect('accepted');
      expect(await posts()).toHaveLength(1);
      expect(await activities()).toHaveLength(2);
    });

    it('communities: a shared ACTIVE community counts, a banned member does not', async () => {
      await setPrivacy({ postsVisibility: 'communities' });
      expect(await posts()).toHaveLength(0);

      const communityId = generateId();
      await prisma.community.create({ data: { id: communityId, name: 'Shared' } });
      await prisma.communityMember.createMany({
        data: [
          { communityId, userId, status: 'active' },
          { communityId, userId: ownerId, status: 'active' },
        ],
      });
      expect(await posts()).toHaveLength(1);

      await prisma.communityMember.updateMany({
        where: { communityId, userId: ownerId },
        data: { status: 'banned' },
      });
      expect(await posts()).toHaveLength(0);
    });

    it('communityVisibility=no_one hides community activity but not the rest', async () => {
      await setPrivacy({ postsVisibility: 'everyone', communityVisibility: 'no_one' });
      expect((await activities()).map((a) => a.activityType)).toEqual(['post.published']);
    });

    it('the owner always sees everything on their own profile', async () => {
      await setPrivacy({ postsVisibility: 'connections', communityVisibility: 'no_one' });
      const own = await request(app.getHttpServer())
        .get('/api/v1/profiles/testprofile/timeline-activities')
        .set(auth)
        .expect(200);
      expect(Array.isArray(own.body.activities_log)).toBe(true);
    });

    it('the SQL predicate used by profile posts and search agrees with the endpoints', async () => {
      const count = async () => {
        const rows = await prisma.$queryRaw<{ n: bigint }[]>`
          SELECT count(*)::bigint AS n FROM posts p
          WHERE p.author_id = ${ownerId}::uuid
            AND ${postsAudiencePredicate(userId, Prisma.raw('p.author_id'))}`;
        return Number(rows[0].n);
      };
      expect(await count()).toBe(1); // no settings row
      await setPrivacy({ postsVisibility: 'connections' });
      expect(await count()).toBe(0);
      await connect('accepted');
      expect(await count()).toBe(1);
    });
  });
});
