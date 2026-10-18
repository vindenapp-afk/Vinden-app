import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { createMockSessionTokenService, createMockAuthSubject } from '../factories/token.factory';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { SearchIndexerWorker } from '../../src/workers/search-indexer.worker';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { createDomainEvent } from '../../src/lib/domain/events/event-factory';
import { Job } from 'bullmq';

/**
 * Stage 3 flagship lifecycle test over real Postgres + Redis: create → feed →
 * react → (async counter worker) → search, plus connection-scoped visibility.
 */
describe('Content lifecycle (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let authSubject: string;
  let viewerId: string; // the authenticated caller
  let otherId: string; // a second, non-connected user
  const token = 'mock-clerk-token';

  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

  it('recovers search indexing despite an old Redis claim and cleans unpublished projections', async () => {
    const postId = generateId();
    await prisma.post.create({
      data: {
        id: postId, authorId: otherId, postType: 'text', status: 'published',
        visibility: 'everyone', contentText: 'replayprojectionprobe',
      },
    });
    const worker = app.get(SearchIndexerWorker);
    const event = createDomainEvent('post.published', 'post', postId, otherId, {});
    const redis = app.get(CACHE_REDIS);
    await redis.set(`event:processed:${worker.consumerName}:${event.event_id}`, '1', 'EX', 604800);

    const job = { data: event } as Job<typeof event>;
    await worker.process(job);
    await worker.process(job);
    expect(await prisma.searchDocument.count({ where: { entityId: postId } })).toBe(1);

    await prisma.post.update({ where: { id: postId }, data: { status: 'draft' } });
    // Delayed publication events must reread source state instead of restoring it.
    await worker.process(job);
    expect(await prisma.searchDocument.count({ where: { entityId: postId } })).toBe(0);
  });

  it('enforces current post visibility and publish state even with a stale search index', async () => {
    const postId = generateId();
    await prisma.post.create({
      data: {
        id: postId, authorId: otherId, postType: 'text', status: 'published',
        visibility: 'everyone', contentText: 'staleprojectionprobe',
      },
    });
    await prisma.searchDocument.create({
      data: {
        id: generateId(), entityType: 'post', entityId: postId,
        authorId: otherId, visibility: 'everyone', body: 'staleprojectionprobe',
      },
    });
    const search = () => auth(request(app.getHttpServer()).get('/api/v1/search')
      .query({ q: 'staleprojectionprobe', type: 'posts' }));

    const publicResult = await search();
    expect(publicResult.status).toBe(200);
    expect(publicResult.body.results.some((p: any) => p.entityId === postId)).toBe(true);

    await prisma.post.update({ where: { id: postId }, data: { visibility: 'only_me' } });
    const privateResult = await search();
    expect(privateResult.status).toBe(200);
    expect(privateResult.body.results.some((p: any) => p.entityId === postId)).toBe(false);

    await prisma.post.update({
      where: { id: postId }, data: { visibility: 'everyone', status: 'draft' },
    });
    const draftResult = await search();
    expect(draftResult.body.results.some((p: any) => p.entityId === postId)).toBe(false);

    await prisma.post.update({
      where: { id: postId }, data: { status: 'published', deletedAt: new Date() },
    });
    const deletedResult = await search();
    expect(deletedResult.body.results.some((p: any) => p.entityId === postId)).toBe(false);
  });

  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 8000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 250));
    }
  }

  beforeAll(async () => {
    containers = await setupTestContainers();
    authSubject = createMockAuthSubject();
    viewerId = generateId();
    otherId = generateId();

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

    await prisma.user.createMany({
      data: [
        {
          id: viewerId,
          authSubject: authSubject,
          primaryEmail: 'viewer@hatch.app',
          username: 'viewer',
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
        {
          id: otherId,
          authSubject: `clerk_${generateId()}`,
          primaryEmail: 'other@hatch.app',
          username: 'otheruser',
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
      ],
    });
  }, 90000);

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { id: { in: [viewerId, otherId] } } });
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('creates a text post that appears in the home feed', async () => {
    const res = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', generateId())
        .send({ postType: 'text', contentText: 'hello hatch world', tags: ['AI'] }),
    ).expect(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.contentText).toBe('hello hatch world');

    const feed = await auth(request(app.getHttpServer()).get('/api/v1/feed/home')).expect(200);
    expect(feed.body.items.some((i: any) => i.id === res.body.id)).toBe(true);
  });

  it('rejects an empty published post (422)', async () => {
    await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', generateId())
        .send({ postType: 'text' }),
    ).expect(422);
  });

  it('dedupes a duplicate Idempotency-Key', async () => {
    const key = generateId();
    const first = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', key)
        .send({ postType: 'text', contentText: 'dedupe me' }),
    ).expect(201);
    const second = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', key)
        .send({ postType: 'text', contentText: 'dedupe me' }),
    );
    expect(second.body.id).toBe(first.body.id);
  });

  it('increments like_count via the async counter worker', async () => {
    const post = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', generateId())
        .send({ postType: 'text', contentText: 'react to me' }),
    ).expect(201);

    await auth(
      request(app.getHttpServer())
        .post(`/api/v1/posts/${post.body.id}/react`)
        .send({ reactionType: 'like' }),
    ).expect(201);

    const row = await waitFor(
      () => prisma.post.findUnique({ where: { id: post.body.id } }),
      (p) => (p?.likeCount ?? 0) >= 1,
    );
    // Diagnostic: did the *other* fan-out target on post.liked (activity_log) run?
    const acts = await prisma.activityLog.count({
      where: { activityType: 'post.liked', entityId: post.body.id },
    });

    console.log(`[diag] likeCount=${row?.likeCount} activityLogRows=${acts}`);
    expect(row?.likeCount).toBe(1);
  });

  it('enforces comment depth of 3 levels', async () => {
    const post = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', generateId())
        .send({ postType: 'text', contentText: 'thread root' }),
    ).expect(201);
    const pid = post.body.id;

    const c0 = await auth(
      request(app.getHttpServer())
        .post(`/api/v1/posts/${pid}/comments`)
        .send({ contentText: 'l0' }),
    ).expect(201);
    const c1 = await auth(
      request(app.getHttpServer())
        .post(`/api/v1/posts/${pid}/comments`)
        .send({ contentText: 'l1', parentCommentId: c0.body.id }),
    ).expect(201);
    const c2 = await auth(
      request(app.getHttpServer())
        .post(`/api/v1/posts/${pid}/comments`)
        .send({ contentText: 'l2', parentCommentId: c1.body.id }),
    ).expect(201);
    // 4th level (depth 3) is rejected.
    await auth(
      request(app.getHttpServer())
        .post(`/api/v1/posts/${pid}/comments`)
        .send({ contentText: 'l3', parentCommentId: c2.body.id }),
    ).expect(400);
  });

  it('hides a connections-only post from a non-connection', async () => {
    // `other` (not connected to viewer) posts with connections visibility.
    const hidden = await prisma.post.create({
      data: {
        id: generateId(),
        authorId: otherId,
        postType: 'text',
        contentText: 'secret to my connections',
        visibility: 'connections',
        status: 'published',
      },
    });
    const feed = await auth(request(app.getHttpServer()).get('/api/v1/feed/home')).expect(200);
    expect(feed.body.items.some((i: any) => i.id === hidden.id)).toBe(false);

    // Not readable directly either.
    await auth(request(app.getHttpServer()).get(`/api/v1/posts/${hidden.id}`)).expect(404);
  });

  it('finds a published post via full-text search', async () => {
    const post = await auth(
      request(app.getHttpServer())
        .post('/api/v1/posts')
        .set('Idempotency-Key', generateId())
        .send({ postType: 'text', contentText: 'quantum widget prototype' }),
    ).expect(201);

    const found = await waitFor(
      () =>
        auth(
          request(app.getHttpServer()).get('/api/v1/search').query({ q: 'quantum', type: 'posts' }),
        ).then((r) => r.body),
      (b) => (b.results ?? []).some((x: any) => x.entityId === post.body.id),
    );
    expect((found.results ?? []).some((x: any) => x.entityId === post.body.id)).toBe(true);
  });
  it.each(['podcast', 'product'])('publishes a %s with readable detail, feed metadata and normal deletion', async (kind) => {
    const publication = { kind, title: 'Publication lifecycle', url: 'https://vindenapp.com/demo', subtitle: 'Built with peers' };
    const created = await auth(request(app.getHttpServer()).post('/api/v1/posts').set('Idempotency-Key', generateId()).send({ postType: kind, publication })).expect(201);
    expect(created.body.publication).toEqual(publication);
    const detail = await auth(request(app.getHttpServer()).get(`/api/v1/posts/${created.body.id}`)).expect(200);
    expect(detail.body.title).toBe(publication.title);
    const feed = await auth(request(app.getHttpServer()).get('/api/v1/feed/home')).expect(200);
    expect(feed.body.items.find((p: any) => p.id === created.body.id)?.publication).toEqual(publication);
    await auth(request(app.getHttpServer()).delete(`/api/v1/posts/${created.body.id}`)).expect(200);
    await auth(request(app.getHttpServer()).get(`/api/v1/posts/${created.body.id}`)).expect(404);
  });

});
