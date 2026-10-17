import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import http from 'http';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

/**
 * Vinden V1 integration: real Postgres + Redis + BullMQ + in-process sidecar
 * stub. Covers the manual verify trigger (POST), the async pipeline (worker →
 * completed report via GET), re-verify, 409 while processing, 422 no source,
 * and the auto-verify-on-publish path.
 */
describe('Verification (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;
  let stub: http.Server;

  let stubResponse: { status: number; body: any } = { status: 200, body: {} };
  let verificationGate: Promise<void> | null = null;

  const TOKENS = ['va', 'vb'];
  const ids: Record<string, string> = {};
  const auth = (t: string) => `Bearer ${t}`;

  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 10000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 250));
    }
  }

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';

    stub = http.createServer(async (req, res) => {
      if (req.url?.startsWith('/v1/verify/')) {
        if (verificationGate) await verificationGate;
        res.writeHead(stubResponse.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(stubResponse.body));
      } else if (req.url === '/v1/resume/parse') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keywords: [], model: 'stub' }));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => stub.listen(0, resolve));
    const port = (stub.address() as any).port;
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${port}`;
    process.env.AI_SERVICE_TOKEN = 'test-token';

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
    await new Promise((res) => setTimeout(res, 2000));
    if (app) await app.close();
    await new Promise<void>((resolve) => stub.close(() => resolve()));
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  let postId: string;

  beforeEach(async () => {
    await prisma.workVerification.deleteMany({});
    await prisma.workSkill.deleteMany({});
    await prisma.portfolio.deleteMany({});
    await prisma.notification.deleteMany({});
    await prisma.post.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushall();

    stubResponse = {
      status: 200,
      body: githubPayload(),
    };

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

    postId = generateId();
    await prisma.post.create({
      data: {
        id: postId,
        authorId: ids.va,
        postType: 'work',
        status: 'published',
        contentText: 'My awesome project',
      },
    });
    await prisma.portfolio.create({
      data: {
        postId,
        title: 'Hatch Platform',
        workType: 'code',
        githubUrl: 'https://github.com/user/hatch',
      },
    });
    await prisma.workSkill.createMany({
      data: [
        { postId, skill: 'typescript' },
        { postId, skill: 'nestjs' },
      ],
    });
  });

  const server = () => app.getHttpServer();

  function githubPayload() {
    return {
      source: {
        exists: true,
        is_fork: false,
        archived: false,
        created_at: '2025-01-01T00:00:00Z',
        pushed_at: new Date().toISOString(),
        stars: 42,
        homepage: 'https://hatch.co.in',
        license: 'MIT',
        default_branch: 'main',
        owner: { display_name: 'VA', public_email: 'va@hatch.app' },
        readme_present: true,
        manifests: ['package.json'],
        languages: { TypeScript: 80, JavaScript: 20 },
        commit_count_sampled: 50,
        commit_authors: [{ name: 'VA', email: 'va@hatch.app', commits: 45 }],
        commit_log: Array.from({ length: 20 }, (_, i) => ({
          date: new Date(Date.now() - i * 86400000).toISOString(),
          message: `feat: commit ${i}`,
        })),
        clone_ok: true,
      },
      classification: { category: 'web_application', confidence: 0.9 },
      complexity: { level: 'intermediate', reasons: ['multiple modules'] },
      detected_technologies: ['typescript', 'node.js', 'express'],
      skill_scores: [
        { skill: 'typescript', score: 85 },
        { skill: 'nestjs', score: 72 },
        { skill: 'node.js', score: 90 },
      ],
    };
  }

  function mediumPayload() {
    return {
      medium: {
        post_id: 'p1',
        title: 'Backpressure in Rust',
        subtitle: 'What a bounded channel taught me',
        author_name: 'VA',
        author_handle: 'va',
        author_url: 'https://medium.com/@va',
        publication: null,
        created_at: '2026-07-01T00:00:00Z',
        updated_at: '2026-07-10T00:00:00Z',
        tags: ['Rust', 'Backend'],
        reading_time_minutes: 8,
        claps: 400,
        is_paywalled: false,
        word_count: 1600,
        outbound_links: ['https://github.com/user/hatch'],
        channel: 'json',
      },
      text_signals: {
        char_count: 9000,
        has_abstract: false,
        has_references: true,
        has_methodology: false,
        has_conclusion: true,
      },
      extracted_authors: ['VA'],
      classification: { category: 'Technical Article', confidence: 0.9 },
      complexity: { level: 'advanced', reasons: ['multiple modules'] },
      // The sidecar merges the post's author-chosen tags into detected topics
      // before responding (`_merge_topics`), so the stub mirrors that.
      detected_topics: ['typescript', 'Rust', 'Backend'],
      skill_scores: [
        { skill: 'typescript', score: 85 },
        { skill: 'nestjs', score: 72 },
      ],
    };
  }

  function dribbblePayload() {
    return {
      shot: {
        id: '27582993',
        slug: 'Qonsul-Business-consulting-Website',
        url: 'https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website',
        title: 'Qonsul - Business consulting Website',
        description: null,
        tags: ['branding', 'consulting', 'ui'],
        published_at: null,
        // The ownership arm that matters: the shot is in this profile's grid.
        listed_on_profile: true,
        // The everyday case — Dribbble's WAF blocked the shot page itself.
        channel: 'profile',
      },
      profile: {
        username: 'va',
        display_name: 'VA',
        profile_url: 'https://dribbble.com/va',
        bio: 'Product designer.',
        twitter_handle: '@va',
        shots_seen: 24,
        pages_scanned: 1,
        reached_end: false,
      },
      text_signals: {
        char_count: 400,
        has_abstract: false,
        has_references: false,
        has_methodology: false,
        has_conclusion: false,
      },
      extracted_authors: ['VA'],
      classification: { category: 'Design', confidence: 0.9 },
      complexity: { level: 'intermediate', reasons: [] },
      // The real sidecar merges the shot's tags into detected topics before
      // responding (`_merge_topics`), so the stub mirrors that.
      detected_topics: ['branding', 'consulting', 'ui'],
      skill_scores: [
        { skill: 'branding', score: 85 },
        { skill: 'ui', score: 72 },
      ],
    };
  }

  /**
   * Medium as a verification source (ai-service/Research.md §Medium). The work
   * drops its GitHub link so `mediumUrl` becomes the selected source.
   */
  describe('medium source', () => {
    beforeEach(async () => {
      stubResponse = { status: 200, body: mediumPayload() };
      await prisma.portfolio.update({
        where: { postId },
        data: {
          githubUrl: null,
          mediumUrl: 'https://medium.com/@va/backpressure-in-rust-174f39336153',
        },
      });
    });

    it('selects medium, runs the pipeline, and completes a scored report', async () => {
      const res = await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(res.body.sourceType).toBe('medium');
      expect(res.body.sourceRef).toBe('https://medium.com/@va/backpressure-in-rust-174f39336153');

      const row = await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId } }),
        (r) => r?.status === 'completed',
      );
      expect(row?.status).toBe('completed');
      expect(row?.sourceType).toBe('medium');
      expect(row?.confidence).toBeGreaterThan(0);
      // Medium's author-chosen tags ride into detected skills alongside the
      // LLM's topics (canonicalized).
      expect(row?.detectedSkills).toEqual(expect.arrayContaining(['rust', 'backend']));

      const report = await request(server())
        .get(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(report.body.sourceType).toBe('medium');
      expect(report.body.strongSignals).toEqual(expect.any(Array));
    });

    it('an unreachable post is terminal unverifiable, not a retry loop', async () => {
      stubResponse = { status: 422, body: { reason: 'medium_post_not_accessible' } };

      await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);

      const row = await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId } }),
        (r) => r?.status !== 'processing',
      );
      expect(row?.status).toBe('unverifiable');
      expect(row?.failureReason).toBe('medium_post_not_accessible');
    });

    it('rejects a non-article medium link at the editor boundary', async () => {
      await request(server())
        .post('/api/v1/portfolios')
        .set('Authorization', auth('va'))
        .send({
          title: 'Bad Medium link',
          workType: 'code',
          visibility: 'everyone',
          status: 'draft',
          mediumUrl: 'https://medium.com/@va', // a profile, not an article
        })
        .expect(422);
    });
  });

  /**
   * Dribbble as a verification source (ai-service/Research.md §Dribbble). The
   * work drops its GitHub link so the shot+profile pair becomes the source.
   */
  describe('dribbble source', () => {
    const SHOT = 'https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website';

    beforeEach(async () => {
      stubResponse = { status: 200, body: dribbblePayload() };
      await prisma.portfolio.update({
        where: { postId },
        data: {
          githubUrl: null,
          mediumUrl: null,
          dribbbleUrl: SHOT,
          dribbbleProfileUrl: 'https://dribbble.com/va',
        },
      });
    });

    it('selects dribbble, runs the pipeline, and completes a scored report', async () => {
      const res = await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(res.body.sourceType).toBe('dribbble');
      // `ref` is the shot — the thing being verified.
      expect(res.body.sourceRef).toBe(SHOT);

      const row = await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId } }),
        (r) => r?.status === 'completed',
      );
      expect(row?.status).toBe('completed');
      expect(row?.sourceType).toBe('dribbble');
      expect(row?.confidence).toBeGreaterThan(0);
      // The shot's own tags ride into detected skills, canonicalized.
      expect(row?.detectedSkills).toEqual(expect.arrayContaining(['branding', 'ui']));

      const report = await request(server())
        .get(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(report.body.sourceType).toBe('dribbble');
      expect(report.body.strongSignals).toEqual(expect.any(Array));
    });

    it('an unreachable profile is terminal unverifiable, not a retry loop', async () => {
      stubResponse = { status: 422, body: { reason: 'dribbble_profile_not_accessible' } };

      await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);

      const row = await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId } }),
        (r) => r?.status !== 'processing',
      );
      expect(row?.status).toBe('unverifiable');
      expect(row?.failureReason).toBe('dribbble_profile_not_accessible');
    });

    // Dribbble blocks shot pages, so a shot link with no profile link cannot be
    // verified at all — the editor says so rather than letting it fail later.
    it('rejects a shot link with no profile link at the editor boundary', async () => {
      await request(server())
        .post('/api/v1/portfolios')
        .set('Authorization', auth('va'))
        .send({
          title: 'Shot with no profile',
          workType: 'other',
          visibility: 'everyone',
          status: 'draft',
          dribbbleUrl: SHOT,
        })
        .expect(422);
    });

    it('rejects a non-shot dribbble link at the editor boundary', async () => {
      await request(server())
        .post('/api/v1/portfolios')
        .set('Authorization', auth('va'))
        .send({
          title: 'Bad Dribbble link',
          workType: 'other',
          visibility: 'everyone',
          status: 'draft',
          dribbbleUrl: 'https://dribbble.com/va', // a profile, not a shot
          dribbbleProfileUrl: 'https://dribbble.com/va',
        })
        .expect(422);
    });
  });

  it('requests verification and receives a processing response', async () => {
    const res = await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    expect(res.body.postId).toBe(postId);
    expect(res.body.status).toBe('processing');
    expect(res.body.sourceType).toBe('github');
    expect(res.body.sourceRef).toBe('https://github.com/user/hatch');
  });

  it('rejects 409 while a verification is already processing', async () => {
    // Deterministic: the in-process worker finishes a run as soon as the
    // sidecar stub answers, so without control this raced both ways (the
    // previous test's run still processing → 409 on the first request; this
    // run already finished → 200 on the second). Let any earlier run settle,
    // then hold the stub so the new run stays 'processing'.
    const current = () => prisma.workVerification.findUnique({ where: { postId } });
    await waitFor(current, (row) => row?.status !== 'processing');

    let releaseVerification!: () => void;
    verificationGate = new Promise<void>((resolve) => {
      releaseVerification = resolve;
    });
    try {
      await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect((await current())?.status).toBe('processing');

      await request(server())
        .post(`/api/v1/works/${postId}/verification`)
        .set('Authorization', auth('va'))
        .expect(409);
    } finally {
      releaseVerification();
      verificationGate = null;
    }
    // Leave no run in flight for the tests that follow.
    await waitFor(current, (row) => row?.status !== 'processing');
  });

  it('rejects 403 when a non-owner tries to verify', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('vb'))
      .expect(403);
  });

  it('runs the full pipeline: request → worker → completed report', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    const row = await waitFor(
      () => prisma.workVerification.findUnique({ where: { postId } }),
      (r) => r?.status === 'completed',
    );
    expect(row?.status).toBe('completed');
    expect(row?.confidence).toBeGreaterThan(0);
    expect(row?.workScore).toBeGreaterThan(0);

    const report = await request(server())
      .get(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    expect(report.body.verified).toBe(true);
    expect(report.body.confidence).toBeGreaterThan(0);
    expect(report.body.workScore).toBeGreaterThan(0);
    expect(report.body.strongSignals).toEqual(expect.any(Array));
    expect(report.body.sourceType).toBe('github');
  });

  it('overwrites work_skills with verified set (≥61 score)', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    await waitFor(
      () => prisma.workVerification.findUnique({ where: { postId } }),
      (r) => r?.status === 'completed',
    );

    const skills = await prisma.workSkill.findMany({
      where: { postId },
      select: { skill: true },
      orderBy: { skill: 'asc' },
    });
    const skillNames = skills.map((s) => s.skill);
    expect(skillNames).toContain('typescript');
    expect(skillNames).toContain('nestjs');
    // The stub scores "node.js"; the verified set is stored canonicalized, and
    // the alias map folds node.js → nodejs (src/lib/verification/skills.ts).
    expect(skillNames).toContain('nodejs');
  });

  it('public viewer sees only the base subset of a verified report', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    await waitFor(
      () => prisma.workVerification.findUnique({ where: { postId } }),
      (r) => r?.status === 'completed',
    );

    const report = await request(server())
      .get(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('vb'))
      .expect(200);

    expect(report.body.verified).toBe(true);
    expect(report.body.confidence).toBeGreaterThan(0);
    // Public sees scores but NOT owner-only fields
    expect(report.body.sourceType).toBeUndefined();
    expect(report.body.weakSignals).toBeUndefined();
    expect(report.body.concerns).toBeUndefined();
    expect(report.body.stepOutputs).toBeUndefined();
  });

  it('emits work.verification.completed notification to the owner', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.va, notifType: 'work.verification.completed' },
        }),
      (n) => !!n,
    );
    expect(notif).not.toBeNull();
    expect(notif?.category).toBe('activities');
  });

  it('returns 422 when no verifiable source is attached', async () => {
    await prisma.portfolio.update({
      where: { postId },
      data: { githubUrl: null },
    });

    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(422);
  });

  it('allows re-verification after a completed run', async () => {
    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    await waitFor(
      () => prisma.workVerification.findUnique({ where: { postId } }),
      (r) => r?.status === 'completed',
    );

    // Re-verify should succeed (resets to processing)
    const res = await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);
    expect(res.body.status).toBe('processing');
  });

  it('marks terminal "unverifiable" on sidecar 422', async () => {
    stubResponse = {
      status: 422,
      body: { reason: 'invalid_repo_url', detail: 'Not a valid GitHub URL' },
    };

    await request(server())
      .post(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(200);

    const row = await waitFor(
      () => prisma.workVerification.findUnique({ where: { postId } }),
      (r) => r?.status !== 'processing',
    );
    expect(row?.status).toBe('unverifiable');
    expect(row?.failureReason).toBe('invalid_repo_url');
  });

  it('returns 404 for a non-existent work', async () => {
    const fakeId = generateId();
    await request(server())
      .post(`/api/v1/works/${fakeId}/verification`)
      .set('Authorization', auth('va'))
      .expect(404);
  });

  it('returns 404 when querying a report that does not exist', async () => {
    await request(server())
      .get(`/api/v1/works/${postId}/verification`)
      .set('Authorization', auth('va'))
      .expect(404);
  });

  /**
   * The publish gate: pressing Publish submits a work for verification rather
   * than making it public. It is author-visible only until a passing report
   * promotes it, and a failing one keeps it private + editable indefinitely.
   */
  describe('publish gate', () => {
    /** Publish a fresh work through the real editor endpoint. */
    async function submitWork(body: Record<string, unknown> = {}) {
      const res = await request(server())
        .post('/api/v1/portfolios')
        .set('Authorization', auth('va'))
        .send({
          title: 'Gated Work',
          workType: 'code',
          visibility: 'everyone',
          selfProject: true,
          status: 'published',
          githubUrl: 'https://github.com/user/hatch',
          ...body,
        })
        .expect(201);
      return res.body.id as string;
    }

    it('a submitted work is author-only until it passes, then goes public', async () => {
      let releaseVerification!: () => void;
      verificationGate = new Promise<void>((resolve) => {
        releaseVerification = resolve;
      });
      let id: string;
      try {
        id = await submitWork();

        // Submitted ≠ published.
        const fresh = await prisma.post.findUnique({ where: { id } });
        expect(fresh?.status).toBe('pending_verification');

        // Invisible to everyone else — including in their home feed.
        await request(server())
          .get(`/api/v1/portfolios/${id}`)
          .set('Authorization', auth('vb'))
          .expect(404);

        // …but the author sees it, with the gate stated on the report.
        const own = await request(server())
          .get(`/api/v1/portfolios/${id}`)
          .set('Authorization', auth('va'))
          .expect(200);
        expect(own.body.status).toBe('pending_verification');
      } finally {
        // Never depend on the worker being slower than the HTTP assertions.
        // Release on assertion failures too, so teardown cannot hang.
        releaseVerification();
        verificationGate = null;
      }

      // The pipeline passes → the work is promoted.
      const promoted = await waitFor(
        () => prisma.post.findUnique({ where: { id } }),
        (p) => p?.status === 'published',
        // Promotion is a full BullMQ round trip (dispatch → sidecar → score →
        // post update). The default 10s window flakes when the whole
        // integration suite runs in parallel.
        25000,
      );
      expect(promoted?.status).toBe('published');

      // Now the world can read it.
      const seen = await request(server())
        .get(`/api/v1/portfolios/${id}`)
        .set('Authorization', auth('vb'))
        .expect(200);
      expect(seen.body.id).toBe(id);

      const report = await request(server())
        .get(`/api/v1/works/${id}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(report.body.verified).toBe(true);
      expect(report.body.published).toBe(true);
    });

    it('a failed run leaves the work unpublished and still author-only', async () => {
      stubResponse = { status: 422, body: { reason: 'repo_not_accessible' } };
      const id = await submitWork();

      await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId: id } }),
        (r) => !!r && r.status !== 'processing',
      );

      const post = await prisma.post.findUnique({ where: { id } });
      expect(post?.status).toBe('pending_verification');
      await request(server())
        .get(`/api/v1/portfolios/${id}`)
        .set('Authorization', auth('vb'))
        .expect(404);

      const report = await request(server())
        .get(`/api/v1/works/${id}/verification`)
        .set('Authorization', auth('va'))
        .expect(200);
      expect(report.body.published).toBe(false);
      expect(report.body.verified).toBe(false);
    });

    it('a work with no verifiable source gets a terminal report instead of silence', async () => {
      const id = await submitWork({ githubUrl: undefined });

      const row = await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId: id } }),
        (r) => !!r,
      );
      expect(row?.status).toBe('unverifiable');
      expect(row?.failureReason).toBe('no_verifiable_source');
      const post = await prisma.post.findUnique({ where: { id } });
      expect(post?.status).toBe('pending_verification');
    });

    it('an unpublished work stays editable past the 4-hour window, and re-verifying publishes it', async () => {
      stubResponse = { status: 422, body: { reason: 'repo_not_accessible' } };
      const id = await submitWork();
      await waitFor(
        () => prisma.workVerification.findUnique({ where: { postId: id } }),
        (r) => !!r && r.status !== 'processing',
      );

      // Age it well past the edit window — a published work would be frozen.
      await prisma.post.update({
        where: { id },
        data: { createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      });

      // Fix the source; the update re-submits for verification.
      stubResponse = { status: 200, body: githubPayload() };
      await request(server())
        .patch(`/api/v1/portfolios/${id}`)
        .set('Authorization', auth('va'))
        .send({
          title: 'Gated Work',
          workType: 'code',
          visibility: 'everyone',
          selfProject: true,
          status: 'published',
          githubUrl: 'https://github.com/user/hatch',
        })
        .expect(200);

      const promoted = await waitFor(
        () => prisma.post.findUnique({ where: { id } }),
        (p) => p?.status === 'published',
        // Promotion is a full BullMQ round trip (dispatch → sidecar → score →
        // post update). The default 10s window flakes when the whole
        // integration suite runs in parallel.
        25000,
      );
      expect(promoted?.status).toBe('published');
    });
  });
});
