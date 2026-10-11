import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { createMockClerkService, createMockClerkUserId } from '../factories/token.factory';
import { generateId } from '../../src/lib/db/id.helper';
import { ClerkService } from '../../src/lib/clerk/clerk.service';
import { PrismaService } from '../../src/lib/db/prisma.service';

import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('Profile (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let clerkUserId: string;
  let userId: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    clerkUserId = createMockClerkUserId();
    userId = generateId();

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ClerkService)
      .useValue(createMockClerkService(clerkUserId))
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    prisma = app.get(PrismaService);
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { clerkId: clerkUserId } });
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { clerkId: clerkUserId } });
    await prisma.user.create({
      data: {
        id: userId,
        clerkId: clerkUserId,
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
    await request(app.getHttpServer()).patch('/api/v1/profiles/me').set(auth)
      .send({ firstName: '  Ada  ', lastName: ' Lovelace ' }).expect(200);
    const profile = await request(app.getHttpServer()).get('/api/v1/profiles/testprofile').set(auth).expect(200);
    expect(profile.body.user).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set(auth).expect(200);
    expect(me.body.user).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    await request(app.getHttpServer()).patch('/api/v1/profiles/me').set(auth).send({ firstName: '   ' }).expect(422);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    await request(app.getHttpServer()).patch('/api/v1/profiles/me').set(auth).send({ lastName: '' }).expect(200);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toMatchObject({ firstName: 'Ada', lastName: '' });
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
});
