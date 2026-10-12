import { ResumeParseWorker } from './resume-parse.worker';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../test/factories/event-dispatcher-mock.factory';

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
    type: 'resume.uploaded',
    occurred_at: new Date().toISOString(),
    actor_id: 'u1',
    entity_type: 'user',
    entity_id: 'u1',
    payload: { userId: 'u1', resumeMediaId: 'media-1' },
    ...overrides,
  } as any;
}

describe('ResumeParseWorker', () => {
  let worker: ResumeParseWorker;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  const storage = { generatePresignedGetUrl: jest.fn().mockResolvedValue('https://signed') } as any;
  const config = {
    get: jest.fn((k: string) => (k === 'AI_SERVICE_URL' ? 'http://sidecar:8000' : 'token')),
  } as any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    worker = new ResumeParseWorker(prisma as any, storage, config, dispatcher as any);
    prisma.candidateResume.findUnique.mockResolvedValue({
      resumeMediaId: 'media-1',
      status: 'processing',
    });
    prisma.mediaAsset.findUnique.mockResolvedValue({
      storageKey: 'k',
      contentType: 'application/pdf',
    });
    prisma.candidateResume.updateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => jest.restoreAllMocks());

  it('success: writes normalized keywords, status ready, emits resume.parsed', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(res(200, { keywords: ['Python', 'python', 'REDIS', 'kafka'] }));
    await worker.handle(event());
    const update = prisma.candidateResume.updateMany.mock.calls[0][0];
    expect(update.data).toMatchObject({ status: 'ready' });
    expect(update.data.keywords).toEqual(['python', 'redis', 'kafka']); // deduped/lowercased
    expect(dispatcher.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ type: 'resume.parsed' }),
    );
  });

  // The sidecar's `profile` is form-fill input for Job Preferences, so it is
  // re-validated here rather than trusted — same rule as keywords.
  describe('parsed suggestions', () => {
    const withProfile = (profile: any) =>
      res(200, { keywords: ['python', 'redis', 'kafka'], profile });

    it('stores trimmed role, location and years of experience', async () => {
      global.fetch = jest.fn().mockResolvedValue(
        withProfile({
          role: '  Senior   Backend Engineer ',
          location: 'Bengaluru, India',
          years_experience: 8,
        }),
      );
      await worker.handle(event());
      expect(prisma.candidateResume.updateMany.mock.calls[0][0].data.suggestions).toEqual({
        role: 'Senior Backend Engineer',
        location: 'Bengaluru, India',
        yearsExperience: 8,
      });
    });

    it('drops junk fields instead of failing the parse', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(withProfile({ role: '   ', location: 42, years_experience: 'eight' }));
      await worker.handle(event());
      const update = prisma.candidateResume.updateMany.mock.calls[0][0];
      expect(update.data.suggestions).toEqual({});
      // Keywords still land — a bad profile must never cost us the parse.
      expect(update.data).toMatchObject({ status: 'ready' });
    });

    it('rejects an out-of-range years value', async () => {
      global.fetch = jest.fn().mockResolvedValue(withProfile({ years_experience: 999 }));
      await worker.handle(event());
      expect(
        prisma.candidateResume.updateMany.mock.calls[0][0].data.suggestions.yearsExperience,
      ).toBeUndefined();
    });

    it('caps an over-long role at the preferences field limit', async () => {
      global.fetch = jest.fn().mockResolvedValue(withProfile({ role: 'x'.repeat(500) }));
      await worker.handle(event());
      // 120 = putPreferencesSchema's role max; a longer suggestion would 422 on save.
      expect(prisma.candidateResume.updateMany.mock.calls[0][0].data.suggestions.role).toHaveLength(
        120,
      );
    });

    it('handles a sidecar response with no profile at all', async () => {
      global.fetch = jest.fn().mockResolvedValue(res(200, { keywords: ['python', 'redis', 'go'] }));
      await worker.handle(event());
      expect(prisma.candidateResume.updateMany.mock.calls[0][0].data.suggestions).toEqual({});
    });
  });

  it('422 from the sidecar is terminal: status failed, emits resume.parse_failed, no throw', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(422, { reason: 'no_extractable_text' }));
    await worker.handle(event());
    expect(prisma.candidateResume.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'failed', failureReason: 'no_extractable_text' }),
      }),
    );
    expect(dispatcher.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ type: 'resume.parse_failed' }),
    );
  });

  it('5xx throws so BullMQ retries', async () => {
    global.fetch = jest.fn().mockResolvedValue(res(503, {}));
    await expect(worker.handle(event())).rejects.toThrow();
  });

  it('network error throws so BullMQ retries', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(worker.handle(event())).rejects.toThrow();
  });

  it('supersession guard: a newer résumé skips the stale parse', async () => {
    prisma.candidateResume.findUnique.mockResolvedValue({ resumeMediaId: 'newer-media' });
    global.fetch = jest.fn();
    await worker.handle(event());
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
