import { AtsScoringWorker } from './ats-scoring.worker';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../test/factories/prisma-mock.factory';

function buildEvent(overrides: any = {}) {
  return {
    event_id: 'e1',
    type: 'application.submitted',
    occurred_at: new Date().toISOString(),
    actor_id: 'u1',
    entity_type: 'job',
    entity_id: 'j1',
    payload: { applicationId: 'app1' },
    ...overrides,
  } as any;
}

describe('AtsScoringWorker', () => {
  let worker: AtsScoringWorker;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    worker = new AtsScoringWorker(prisma as any);
  });

  function seedInputs() {
    prisma.jobApplication.findUnique.mockResolvedValue({
      id: 'app1',
      jobId: 'j1',
      applicantId: 'u1',
    });
    prisma.job.findUnique.mockResolvedValue({ roleTitle: 'Backend Engineer' });
    prisma.jobSkillRequired.findMany.mockResolvedValue([{ skill: 'python' }, { skill: 'redis' }]);
    prisma.userSkill.findMany.mockResolvedValue([{ skill: 'python' }, { skill: 'redis' }]);
    prisma.candidateResume.findUnique.mockResolvedValue({ keywords: [] });
    prisma.roleProfile.findMany.mockResolvedValue([]);
    prisma.portfolio.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue({ headline: 'Backend Engineer' });
  }

  it('scores a submitted application and writes the three columns', async () => {
    seedInputs();
    await worker.handle(buildEvent());
    expect(prisma.jobApplication.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'app1' },
        data: expect.objectContaining({
          matchScore: expect.any(Number),
          skillMatchScore: 100,
          portfolioRelevanceScore: 0,
        }),
      }),
    );
  });

  it('retries the deterministic update after a failed processing attempt', async () => {
    seedInputs();
    prisma.jobApplication.update
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce({});
    const job = { data: buildEvent() } as any;

    await expect(worker.process(job)).rejects.toThrow('database unavailable');
    await expect(worker.process(job)).resolves.toBeUndefined();
    expect(prisma.jobApplication.update).toHaveBeenCalledTimes(2);
  });

  it('no-ops when the application is gone', async () => {
    prisma.jobApplication.findUnique.mockResolvedValue(null);
    await worker.handle(buildEvent());
    expect(prisma.jobApplication.update).not.toHaveBeenCalled();
  });

  it('ignores non-application events', async () => {
    await worker.handle(buildEvent({ type: 'job.saved' }));
    expect(prisma.jobApplication.findUnique).not.toHaveBeenCalled();
  });

  it('keywords-only seeker scores identically to the same set as user_skills', async () => {
    seedInputs();
    prisma.userSkill.findMany.mockResolvedValue([]);
    prisma.candidateResume.findUnique.mockResolvedValue({ keywords: ['python', 'redis'] });
    await worker.handle(buildEvent());
    expect(prisma.jobApplication.update.mock.calls[0][0].data.skillMatchScore).toBe(100);
  });
});
