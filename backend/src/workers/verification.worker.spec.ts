import { VerificationWorker } from './verification.worker';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../test/factories/event-dispatcher-mock.factory';
import { MAX_CONFIDENCE } from '../lib/verification/scoring';

function res(status: number, body: any): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as any;
}

function event(overrides: any = {}) {
  return {
    event_id: 'e1',
    type: 'work.verification.requested',
    occurred_at: new Date().toISOString(),
    actor_id: 'u1',
    entity_type: 'post',
    entity_id: 'p1',
    payload: { postId: 'p1', authorId: 'u1' },
    ...overrides,
  } as any;
}

const githubSidecarBody = {
  source: {
    exists: true,
    is_fork: false,
    archived: false,
    created_at: '2025-11-01T00:00:00Z',
    pushed_at: new Date().toISOString(),
    stars: 12,
    homepage: 'https://demo.example.com',
    license: 'MIT',
    default_branch: 'main',
    owner: { display_name: 'Harsh Jha', public_email: null },
    readme_present: true,
    manifests: ['package.json'],
    languages: { TypeScript: 91234 },
    commit_count_sampled: 40,
    commit_authors: [{ name: 'Harsh Jha', email: 'harsh@example.com', commits: 40 }],
    commit_log: Array.from({ length: 40 }, (_, i) => ({
      date: new Date(Date.UTC(2026, i % 5, (i % 27) + 1)).toISOString(),
      message: `change${i}: distinct commit`,
    })),
    clone_ok: true,
  },
  classification: { category: 'Software Project', confidence: 0.93 },
  complexity: { level: 'intermediate', reasons: ['multi-service'] },
  detected_technologies: ['React', 'NestJS', 'MIT License'],
  // Sidecar scores claimed ∪ detected — detected extras carry scores too.
  skill_scores: [
    { skill: 'React.js', score: 88 },
    { skill: 'copywriting', score: 0 },
    { skill: 'NestJS', score: 74 },
    { skill: 'TypeScript', score: 91 },
    { skill: 'MIT License', score: 30 }, // below the 61 auto-add bar
  ],
  models: { fast: 'f', analysis: 'a' },
};

describe('VerificationWorker', () => {
  let worker: VerificationWorker;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  const storage = { generatePresignedGetUrl: jest.fn().mockResolvedValue('https://signed') } as any;
  const config = {
    get: jest.fn((k: string) => (k === 'AI_SERVICE_URL' ? 'http://sidecar:8000' : 'token')),
  } as any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    worker = new VerificationWorker(prisma as any, storage, config, dispatcher as any);
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'github',
      sourceRef: 'https://github.com/h/repo',
    });
    prisma.post.findFirst.mockResolvedValue({
      authorId: 'u1',
      // The publish gate's default subject: a work awaiting verification.
      status: 'pending_verification',
      author: { firstName: 'Harsh', lastName: 'Jha', primaryEmail: 'harsh@example.com' },
    });
    prisma.post.updateMany.mockResolvedValue({ count: 1 });
    prisma.workVerification.updateMany.mockResolvedValue({ count: 1 });
    prisma.workSkill.findMany.mockResolvedValue([{ skill: 'React.js' }, { skill: 'copywriting' }]);
    prisma.workVouch.findMany.mockResolvedValue([]);
  });

  afterEach(() => jest.restoreAllMocks());

  it('github success: scores, upserts completed, emits completed actor-less', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(200, githubSidecarBody));
    await worker.handle(event());

    const update = prisma.workVerification.updateMany.mock.calls[0][0];
    expect(update.where).toMatchObject({ postId: 'p1', status: 'processing' });
    expect(update.data.status).toBe('completed');
    // Perfect heuristics: the golden cap constant.
    expect(update.data.confidence).toBe(MAX_CONFIDENCE);
    expect(update.data.workScore).toBe(84);
    expect(update.data.detectedSkills).toEqual(
      expect.arrayContaining(['react', 'nestjs', 'typescript']),
    );
    // Claimed skills ride the sidecar request; per-skill scores persist canonicalized.
    const sentBody = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(sentBody.claimed_skills).toEqual(['React.js', 'copywriting']);
    expect(update.data.skillScores).toEqual([
      { skill: 'react', score: 88 },
      { skill: 'copywriting', score: 0 },
      { skill: 'nestjs', score: 74 },
      { skill: 'typescript', score: 91 },
      { skill: 'mit license', score: 30 },
    ]);
    // Verified-skills overwrite: the card keeps ONLY skills scoring ≥61,
    // strongest first — the user's evidence-less "copywriting" (0) and the
    // noise "mit license" (30) are gone; react survives via its 88.
    const finalSkills = ['typescript', 'react', 'nestjs'];
    expect(prisma.workSkill.deleteMany).toHaveBeenCalledWith({
      where: { postId: 'p1', skill: { notIn: finalSkills } },
    });
    expect(prisma.workSkill.createMany).toHaveBeenCalledWith({
      data: finalSkills.map((skill) => ({ postId: 'p1', skill })),
      skipDuplicates: true,
    });
    // Ownership result rides into stepOutputs for the owner report.
    expect(update.data.stepOutputs.ownership.score).toBe(0.6);

    const emitted = dispatcher.emit.mock.calls[0][0];
    expect(emitted.type).toBe('work.verification.completed');
    expect(emitted.actor_id).toBeNull();
    expect(emitted.payload).toMatchObject({
      targetUserId: 'u1',
      verified: true,
    });
  });

  // ---- Medium (Research.md §Medium) --------------------------------------

  describe('medium source', () => {
    const mediumSidecarBody = {
      medium: {
        post_id: 'p1',
        title: 'Backpressure in Rust',
        subtitle: 'What a bounded channel taught me',
        author_name: 'Harsh Jha',
        author_handle: 'harshjha',
        author_url: 'https://medium.com/@harshjha',
        publication: null,
        created_at: '2026-07-01T00:00:00Z',
        updated_at: '2026-07-10T00:00:00Z',
        tags: ['Rust', 'Backend'],
        reading_time_minutes: 8,
        claps: 400,
        is_paywalled: false,
        word_count: 1600,
        outbound_links: ['https://github.com/harshjha/ingest'],
        channel: 'json',
      },
      text_signals: {
        char_count: 9000,
        has_abstract: false,
        has_references: true,
        has_methodology: false,
        has_conclusion: true,
      },
      extracted_authors: ['Harsh Jha'],
      classification: { category: 'Technical Article', confidence: 0.9 },
      complexity: { level: 'advanced', reasons: [] },
      detected_topics: ['Rust', 'Backend'],
      skill_scores: [
        { skill: 'Rust', score: 88 },
        { skill: 'copywriting', score: 10 },
      ],
    };

    beforeEach(() => {
      prisma.workVerification.findUnique.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'medium',
        sourceRef: 'https://medium.com/@harshjha/backpressure-in-rust-174f39336153',
      });
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        status: 'pending_verification',
        author: {
          firstName: 'Harsh',
          lastName: 'Jha',
          primaryEmail: 'harsh@example.com',
          username: 'harshjha',
        },
      });
      // The article links to the same repo the author attached to the work —
      // the cross-source ownership arm.
      prisma.portfolio.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/harshjha/ingest',
        figmaUrl: null,
        youtubeUrl: null,
        docsUrl: null,
      });
    });

    it('calls the medium route and scores byline + handle + cross-links', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(200, mediumSidecarBody));
      await worker.handle(event());

      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toContain('/v1/verify/medium');
      expect(JSON.parse(init.body)).toMatchObject({
        url: 'https://medium.com/@harshjha/backpressure-in-rust-174f39336153',
        claimed_skills: ['React.js', 'copywriting'],
      });

      const update = prisma.workVerification.updateMany.mock.calls[0][0];
      expect(update.data.status).toBe('completed');
      // All three implementable arms match → the Research §J 0.45 ceiling.
      expect(update.data.stepOutputs.ownership.score).toBe(0.45);
      expect(update.data.stepOutputs.ownership.matched).toEqual([
        'medium_author_name',
        'medium_author_handle',
        'medium_cross_links',
      ]);
      // Medium tags ride into detected skills, canonicalized.
      expect(update.data.detectedSkills).toEqual(expect.arrayContaining(['rust', 'backend']));
    });

    it('an article that corroborates nothing loses the cross-source arm', async () => {
      prisma.portfolio.findUnique.mockResolvedValue({
        githubUrl: 'https://github.com/someone-else/other',
        figmaUrl: null,
        youtubeUrl: null,
        docsUrl: null,
      });
      global.fetch = jest.fn().mockResolvedValue(res(200, mediumSidecarBody));
      await worker.handle(event());

      const update = prisma.workVerification.updateMany.mock.calls[0][0];
      expect(update.data.stepOutputs.ownership.unmatched).toContain('medium_cross_links');
    });

    it('an unreachable post is terminal unverifiable, not a retry', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(res(422, { reason: 'medium_post_not_accessible' }));
      await worker.handle(event());

      expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'unverifiable',
            failureReason: 'medium_post_not_accessible',
          }),
        }),
      );
      // …and the work stays unpublished.
      expect(prisma.post.updateMany).not.toHaveBeenCalled();
    });
  });

  // ---- Dribbble (Research.md §Dribbble) -----------------------------------

  describe('dribbble source', () => {
    const SHOT = 'https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website';

    const dribbbleSidecarBody = {
      shot: {
        id: '27582993',
        slug: 'Qonsul-Business-consulting-Website',
        url: SHOT,
        title: 'Qonsul - Business consulting Website',
        description: null,
        tags: ['branding', 'consulting', 'ui'],
        published_at: null,
        listed_on_profile: true,
        channel: 'profile',
      },
      profile: {
        username: 'harshjha',
        display_name: 'Harsh Jha',
        profile_url: 'https://dribbble.com/harshjha',
        bio: 'Product designer.',
        twitter_handle: '@harshjha',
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
      extracted_authors: ['Harsh Jha'],
      classification: { category: 'Design', confidence: 0.9 },
      complexity: { level: 'intermediate', reasons: [] },
      detected_topics: ['branding', 'ui'],
      skill_scores: [
        { skill: 'branding', score: 82 },
        { skill: 'copywriting', score: 10 },
      ],
    };

    beforeEach(() => {
      prisma.workVerification.findUnique.mockResolvedValue({
        postId: 'p1',
        status: 'processing',
        sourceType: 'dribbble',
        sourceRef: SHOT,
      });
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        status: 'pending_verification',
        author: {
          firstName: 'Harsh',
          lastName: 'Jha',
          primaryEmail: 'harsh@example.com',
          username: 'harshjha',
        },
      });
      prisma.portfolio.findUnique.mockResolvedValue({
        dribbbleProfileUrl: 'https://dribbble.com/harshjha',
      });
    });

    it('sends BOTH links and scores the shot-on-profile arm', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(200, dribbbleSidecarBody));
      await worker.handle(event());

      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toContain('/v1/verify/dribbble');
      expect(JSON.parse(init.body)).toMatchObject({
        shot_url: SHOT,
        profile_url: 'https://dribbble.com/harshjha',
        claimed_skills: ['React.js', 'copywriting'],
      });

      const update = prisma.workVerification.updateMany.mock.calls[0][0];
      expect(update.data.status).toBe('completed');
      expect(update.data.stepOutputs.ownership.score).toBe(0.45);
      expect(update.data.stepOutputs.ownership.matched).toEqual([
        'dribbble_shot_on_profile',
        'dribbble_author_name',
        'dribbble_author_username',
      ]);
      // Shot tags ride into detected skills, canonicalized.
      expect(update.data.detectedSkills).toEqual(expect.arrayContaining(['branding', 'ui']));
    });

    it('a shot missing from the profile loses the binding arm', async () => {
      global.fetch = jest.fn().mockResolvedValue(
        res(200, {
          ...dribbbleSidecarBody,
          shot: { ...dribbbleSidecarBody.shot, listed_on_profile: false },
        }),
      );
      await worker.handle(event());

      const update = prisma.workVerification.updateMany.mock.calls[0][0];
      expect(update.data.stepOutputs.ownership.unmatched).toContain('dribbble_shot_on_profile');
    });

    // The profile is the whole evidence base — without it there is nothing to
    // send, so bail before burning a sidecar call.
    it('a work with no profile link is terminal without calling the sidecar', async () => {
      prisma.portfolio.findUnique.mockResolvedValue({ dribbbleProfileUrl: null });
      global.fetch = jest.fn();
      await worker.handle(event());

      expect(global.fetch).not.toHaveBeenCalled();
      expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'unverifiable',
            failureReason: 'dribbble_profile_missing',
          }),
        }),
      );
      expect(prisma.post.updateMany).not.toHaveBeenCalled();
    });

    it('an unreachable profile is terminal unverifiable, not a retry', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(res(422, { reason: 'dribbble_profile_not_accessible' }));
      await worker.handle(event());

      expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'unverifiable',
            failureReason: 'dribbble_profile_not_accessible',
          }),
        }),
      );
      expect(prisma.post.updateMany).not.toHaveBeenCalled();
    });
  });

  // ---- the publish gate --------------------------------------------------

  describe('publish gate', () => {
    /**
     * A run whose confidence lands below VERIFIED_THRESHOLD (60): an archived
     * fork with no README/license, stale, and committed by someone else (so the
     * ownership arm scores nothing either).
     */
    const weakBody = {
      ...githubSidecarBody,
      source: {
        ...githubSidecarBody.source,
        is_fork: true,
        archived: true,
        readme_present: false,
        license: null,
        homepage: null,
        pushed_at: '2019-01-01T00:00:00Z',
        owner: { display_name: 'Someone Else', public_email: null },
        commit_count_sampled: 1,
        commit_authors: [{ name: 'Someone Else', email: 'other@example.com', commits: 1 }],
        commit_log: [{ date: '2019-01-01T00:00:00Z', message: 'wip' }],
      },
      complexity: { level: 'basic', reasons: [] },
    };

    it('a passing run promotes the work to published and emits work.published', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(200, githubSidecarBody));
      await worker.handle(event());

      expect(prisma.post.updateMany).toHaveBeenCalledWith({
        where: { id: 'p1', status: 'pending_verification', deletedAt: null },
        data: expect.objectContaining({ status: 'published' }),
      });
      const published = dispatcher.emit.mock.calls
        .map((c: any[]) => c[0])
        .find((e: any) => e.type === 'work.published');
      expect(published).toBeDefined();
      expect(published.payload).toMatchObject({ authorId: 'u1' });
    });

    it('a below-threshold run leaves the work unpublished', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(200, weakBody));
      await worker.handle(event());

      expect(prisma.post.updateMany).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.published' }),
      );
    });

    it('a terminal failure leaves the work unpublished', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(422, { reason: 'repo_not_accessible' }));
      await worker.handle(event());

      expect(prisma.post.updateMany).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.published' }),
      );
    });

    // Re-verifying an already-live work must not re-announce it.
    it('re-verifying an already-published work emits no work.published', async () => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        status: 'published',
        author: { firstName: 'Harsh', lastName: 'Jha', primaryEmail: 'harsh@example.com' },
      });
      global.fetch = jest.fn().mockResolvedValue(res(200, githubSidecarBody));
      await worker.handle(event());

      expect(prisma.post.updateMany).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.published' }),
      );
    });

    // A concurrent promotion (redelivery, manual re-verify racing auto-verify)
    // updates 0 rows — the event must not fire twice.
    it('a lost promotion race emits no work.published', async () => {
      prisma.post.updateMany.mockResolvedValue({ count: 0 });
      global.fetch = jest.fn().mockResolvedValue(res(200, githubSidecarBody));
      await worker.handle(event());

      expect(dispatcher.emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work.published' }),
      );
    });
  });

  it('pdf source: presigns the media and calls /v1/verify/pdf', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'pdf',
      sourceRef: 'media-1',
    });
    prisma.mediaAsset.findUnique.mockResolvedValue({
      storageKey: 'k',
      contentType: 'application/pdf',
    });
    global.fetch = jest.fn().mockResolvedValue(
      res(200, {
        meta: {
          author: 'Harsh Jha',
          title: 'T',
          created: '2026-01-01T00:00:00',
          modified: '2026-02-01T00:00:00',
          page_count: 10,
        },
        text_signals: {
          char_count: 9000,
          has_abstract: true,
          has_references: true,
          has_methodology: true,
          has_conclusion: true,
        },
        extracted_authors: ['Harsh Jha'],
        classification: { category: 'Research Report', confidence: 0.9 },
        complexity: { level: 'advanced', reasons: [] },
        detected_topics: ['machine learning'],
        models: { fast: 'f', analysis: 'a' },
      }),
    );
    await worker.handle(event());

    expect(storage.generatePresignedGetUrl).toHaveBeenCalledWith('k', 300);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('/v1/verify/pdf');
    const update = prisma.workVerification.updateMany.mock.calls[0][0];
    expect(update.data.status).toBe('completed');
    expect(update.data.confidence).toBe(MAX_CONFIDENCE);
  });

  const pdfishBody = {
    meta: {
      author: null,
      title: 'T',
      created: '2026-01-01T00:00:00',
      modified: '2026-02-01T00:00:00',
      page_count: 10,
    },
    text_signals: {
      char_count: 9000,
      has_abstract: true,
      has_references: true,
      has_methodology: true,
      has_conclusion: true,
    },
    extracted_authors: [],
    classification: { category: 'Research Report', confidence: 0.9 },
    complexity: { level: 'advanced', reasons: [] },
    detected_topics: ['product strategy'],
    skill_scores: [{ skill: 'product strategy', score: 85 }],
    models: { fast: 'f', analysis: 'a' },
  };

  it('gdoc source: calls /v1/verify/gdrive; Drive owner drives ownership', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'gdoc',
      sourceRef: 'https://docs.google.com/document/d/1AbCdEfGhIjKl/edit',
    });
    global.fetch = jest.fn().mockResolvedValue(
      res(200, {
        ...pdfishBody,
        kind: 'document',
        drive: {
          name: 'Q3 Strategy',
          created_time: '2026-01-01T00:00:00Z',
          modified_time: '2026-02-01T00:00:00Z',
          owner_display_name: 'Harsh Jha',
          owner_email: 'harsh@example.com',
        },
      }),
    );
    await worker.handle(event());

    expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('/v1/verify/gdrive');
    const sentBody = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(sentBody.url).toContain('docs.google.com/document');
    const update = prisma.workVerification.updateMany.mock.calls[0][0];
    expect(update.data.status).toBe('completed');
    // Owner email (0.35) + owner name (0.25) = 0.6 = the ownership cap.
    expect(update.data.stepOutputs.ownership.score).toBe(0.6);
    expect(update.data.stepOutputs.ownership.matched).toEqual(
      expect.arrayContaining(['drive_owner_email', 'drive_owner_name']),
    );
  });

  it('gdoc without drive metadata (no API key) → byline-only ownership', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'gdoc',
      sourceRef: 'https://docs.google.com/document/d/1AbCdEfGhIjKl/edit',
    });
    global.fetch = jest.fn().mockResolvedValue(
      res(200, {
        ...pdfishBody,
        extracted_authors: ['Harsh Jha'],
        kind: 'document',
        drive: null,
      }),
    );
    await worker.handle(event());
    const update = prisma.workVerification.updateMany.mock.calls[0][0];
    expect(update.data.stepOutputs.ownership.score).toBe(0.15); // byline arm only
  });

  it('pptx source: presigns the media and calls /v1/verify/pptx', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'pptx',
      sourceRef: 'media-2',
    });
    prisma.mediaAsset.findUnique.mockResolvedValue({
      storageKey: 'k2',
      contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        res(200, { ...pdfishBody, meta: { ...pdfishBody.meta, author: 'Harsh Jha' } }),
      );
    await worker.handle(event());

    expect(storage.generatePresignedGetUrl).toHaveBeenCalledWith('k2', 300);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('/v1/verify/pptx');
    const update = prisma.workVerification.updateMany.mock.calls[0][0];
    expect(update.data.status).toBe('completed');
    // pptx rides the PDF ownership path: core-properties author matched.
    expect(update.data.stepOutputs.ownership.matched).toContain('metadata_author');
  });

  it('sidecar 422 repo_not_accessible → terminal unverifiable, no throw', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(422, { reason: 'repo_not_accessible' }));
    await worker.handle(event());
    expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'unverifiable',
          failureReason: 'repo_not_accessible',
        }),
      }),
    );
    expect(dispatcher.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'work.verification.failed' }),
    );
  });

  it('sidecar 422 with unknown reason → terminal failed', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(422, { reason: 'weird_new_reason' }));
    await worker.handle(event());
    expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'failed', failureReason: 'weird_new_reason' }),
      }),
    );
  });

  it('429 (github rate limit) throws so BullMQ retries', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(429, { reason: 'github_rate_limited' }));
    await expect(worker.handle(event())).rejects.toThrow();
  });

  it('5xx throws so BullMQ retries', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(502, { reason: 'llm_invalid_output' }));
    await expect(worker.handle(event())).rejects.toThrow();
  });

  it('network error throws so BullMQ retries', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(worker.handle(event())).rejects.toThrow();
  });

  it('supersession guard: non-processing row skips without fetching', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'completed',
      sourceType: 'github',
      sourceRef: 'x',
    });
    global.fetch = jest.fn();
    await worker.handle(event());
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('work deleted mid-pipeline no-ops', async () => {
    prisma.post.findFirst.mockResolvedValue(null);
    global.fetch = jest.fn();
    await worker.handle(event());
    expect(global.fetch).not.toHaveBeenCalled();
    expect(prisma.workVerification.updateMany).not.toHaveBeenCalled();
  });

  it('verified overwrite keeps vouched tags even when unverified (alias-aware)', async () => {
    // "react.js" is vouched: kept under its raw spelling, and the canonical
    // "react" (88) is NOT added alongside it. Unvouched "copywriting" (0) goes.
    prisma.workVouch.findMany.mockResolvedValue([{ skill: 'react.js' }]);
    global.fetch = jest.fn().mockResolvedValue(res(200, githubSidecarBody));
    await worker.handle(event());
    const created = prisma.workSkill.createMany.mock.calls[0][0].data.map((d: any) => d.skill);
    expect(created[0]).toBe('react.js');
    expect(created).not.toContain('react');
    expect(created).not.toContain('copywriting');
  });

  it('nothing verified → all tags cleared (card shows only verified skills)', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      res(200, {
        ...githubSidecarBody,
        skill_scores: [
          { skill: 'React.js', score: 40 },
          { skill: 'copywriting', score: 0 },
        ],
      }),
    );
    await worker.handle(event());
    expect(prisma.workSkill.deleteMany).toHaveBeenCalledWith({
      where: { postId: 'p1', skill: { notIn: [] } },
    });
    expect(prisma.workSkill.createMany).toHaveBeenCalledWith({
      data: [],
      skipDuplicates: true,
    });
  });

  it('verified overwrite caps at 10 skills, strongest first', async () => {
    global.fetch = jest.fn().mockResolvedValue(
      res(200, {
        ...githubSidecarBody,
        skill_scores: Array.from({ length: 14 }, (_, i) => ({
          skill: `tech${i}`,
          score: 100 - i, // 100..87, all ≥ 61
        })),
      }),
    );
    await worker.handle(event());
    const created = prisma.workSkill.createMany.mock.calls[0][0].data;
    expect(created).toHaveLength(10);
    expect(created[0].skill).toBe('tech0');
    expect(created[9].skill).toBe('tech9');
  });

  describe('auto-verify on work.submitted', () => {
    const publishedEvent = () => event({ type: 'work.submitted', payload: { authorId: 'u1' } });

    beforeEach(() => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: 'https://github.com/h/repo' },
      });
      prisma.workVerification.findUnique.mockResolvedValue(null);
      prisma.workVerification.upsert.mockResolvedValue({ postId: 'p1' });
    });

    it('creates the processing run + re-emits requested actor-less', async () => {
      global.fetch = jest.fn();
      await worker.handle(publishedEvent());

      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.where).toEqual({ postId: 'p1' });
      expect(upsert.create).toMatchObject({
        status: 'processing',
        sourceType: 'github',
        sourceRef: 'https://github.com/h/repo',
      });
      const emitted = dispatcher.emit.mock.calls[0][0];
      expect(emitted.type).toBe('work.verification.requested');
      expect(emitted.actor_id).toBeNull();
      expect(emitted.payload).toEqual({ postId: 'p1', authorId: 'u1' });
      // The pipeline itself runs on the re-emitted event, not inline.
      expect(global.fetch).not.toHaveBeenCalled();
    });

    // Crash-window regression: the `processing` row and the durable record of
    // `work.verification.requested` must commit together, otherwise a worker
    // that dies between them leaves a row the "already processing" guard then
    // protects forever.
    it('writes the processing row and records the requested event in ONE transaction', async () => {
      const order: string[] = [];
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
        order.push('tx:begin');
        const result = await fn(prisma);
        order.push('tx:commit');
        return result;
      });
      prisma.workVerification.upsert.mockImplementation(async () => {
        order.push('upsert');
        return { postId: 'p1' };
      });
      dispatcher.record.mockImplementation(async () => {
        order.push('record');
      });
      dispatcher.emit.mockImplementation(async () => {
        order.push('emit');
      });

      await worker.handle(publishedEvent());

      expect(order).toEqual(['tx:begin', 'upsert', 'record', 'tx:commit', 'emit']);
      const recorded = dispatcher.record.mock.calls[0][1];
      expect(recorded.type).toBe('work.verification.requested');
    });

    it('a failure while recording the event rolls the row back (nothing is left processing)', async () => {
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
      dispatcher.record.mockRejectedValue(new Error('outbox down'));

      await expect(worker.handle(publishedEvent())).rejects.toThrow('outbox down');
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    // With the publish gate in place a sourceless work would sit invisible
    // forever, so "nothing to verify" is a terminal report, not a silent skip.
    it('no verifiable source → terminal unverifiable + failed event', async () => {
      prisma.post.findFirst.mockResolvedValue({
        authorId: 'u1',
        portfolio: { githubUrl: null },
      });
      prisma.portfolioBlock.findMany.mockResolvedValue([]);
      await worker.handle(publishedEvent());

      const upsert = prisma.workVerification.upsert.mock.calls[0][0];
      expect(upsert.where).toEqual({ postId: 'p1' });
      expect(upsert.create).toMatchObject({
        status: 'unverifiable',
        failureReason: 'no_verifiable_source',
      });
      const emitted = dispatcher.emit.mock.calls[0][0];
      expect(emitted.type).toBe('work.verification.failed');
      expect(emitted.actor_id).toBeNull();
      expect(emitted.payload).toMatchObject({
        postId: 'p1',
        targetUserId: 'u1',
        reason: 'no_verifiable_source',
      });
    });

    it('a run already processing is not clobbered', async () => {
      prisma.workVerification.findUnique.mockResolvedValue({ status: 'processing' });
      await worker.handle(publishedEvent());
      expect(prisma.workVerification.upsert).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('work deleted before the job ran → no-op', async () => {
      prisma.post.findFirst.mockResolvedValue(null);
      await worker.handle(publishedEvent());
      expect(prisma.workVerification.upsert).not.toHaveBeenCalled();
    });
  });

  it('missing pdf media → terminal unverifiable media_missing', async () => {
    prisma.workVerification.findUnique.mockResolvedValue({
      postId: 'p1',
      status: 'processing',
      sourceType: 'pdf',
      sourceRef: 'media-gone',
    });
    prisma.mediaAsset.findUnique.mockResolvedValue(null);
    global.fetch = jest.fn();
    await worker.handle(event());
    expect(global.fetch).not.toHaveBeenCalled();
    expect(prisma.workVerification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'unverifiable', failureReason: 'media_missing' }),
      }),
    );
  });
});
