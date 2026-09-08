import { UnprocessableEntityException } from '@nestjs/common';
import { JobsService } from './jobs.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

function validInput(overrides: any = {}) {
  return {
    companyId: '11111111-1111-4111-8111-1111111111c1',
    roleTitle: 'Backend Engineer',
    employmentType: 'full_time',
    workMode: 'remote',
    hiringContactId: '22222222-2222-4222-8222-2222222222a1',
    skills: ['Python', 'Redis'],
    status: 'active',
    ...overrides,
  };
}

describe('JobsService.createJob', () => {
  let service: JobsService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  const discovery = { report: jest.fn() } as any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new JobsService(prisma as any, dispatcher as any, discovery);
    prisma.company.findFirst.mockResolvedValue({ id: 'c1', name: 'Acme' });
    prisma.user.findFirst.mockResolvedValue({ id: 'a1' });
  });

  it('creates an active job with posted_at set, lowercased skills, and emits job.published', async () => {
    const res = await service.createJob(validInput());
    expect(res.status).toBe('active');
    expect(prisma.job.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'active' }) }),
    );
    const jobData = prisma.job.create.mock.calls[0][0].data;
    expect(jobData.postedAt).toBeInstanceOf(Date);
    expect(prisma.jobSkillRequired.createMany).toHaveBeenCalledWith({
      data: [
        { jobId: expect.any(String), skill: 'python' },
        { jobId: expect.any(String), skill: 'redis' },
      ],
    });
    expect(dispatcher.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'job.published' }),
    );
  });

  it('draft job has no posted_at and emits nothing', async () => {
    await service.createJob(validInput({ status: 'draft' }));
    const jobData = prisma.job.create.mock.calls[0][0].data;
    expect(jobData.postedAt).toBeNull();
    expect(dispatcher.emit).not.toHaveBeenCalled();
  });

  it('rejects salary min>max', async () => {
    await expect(
      service.createJob(validInput({ salaryMin: 100, salaryMax: 50 })),
    ).rejects.toThrow();
  });

  it('rejects zero skills', async () => {
    await expect(service.createJob(validInput({ skills: [] }))).rejects.toThrow();
  });

  it('rejects more than 20 skills', async () => {
    const skills = Array.from({ length: 21 }, (_, i) => `s${i}`);
    await expect(service.createJob(validInput({ skills }))).rejects.toThrow();
  });

  it('rejects more than 5 locations', async () => {
    const locations = ['a', 'b', 'c', 'd', 'e', 'f'];
    await expect(service.createJob(validInput({ locations }))).rejects.toThrow();
  });

  it('422s when the company does not exist', async () => {
    prisma.company.findFirst.mockResolvedValue(null);
    await expect(service.createJob(validInput())).rejects.toThrow(UnprocessableEntityException);
  });

  it('422s when the hiring contact does not exist', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.createJob(validInput())).rejects.toThrow(UnprocessableEntityException);
  });

  it('report delegates to discovery', async () => {
    await service.report('u1', 'j1', { reason: 'spam' } as any);
    expect(discovery.report).toHaveBeenCalledWith('u1', 'j1', { reason: 'spam' });
  });
});
