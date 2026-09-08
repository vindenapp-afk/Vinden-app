import {
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { RecruitingService } from './recruiting.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';
const COMPANY_B = '22222222-2222-4222-8222-2222222222b1';
const JOB_1 = 'job-1';
const APPLICATION_1 = 'app-1';

/**
 * WS9.5 item 2 — contextual authorization (§15.2). Every job-write and
 * applicant-view route must 403 for non-recruiters, plain members, and other
 * companies' admins; seekers must never reach applicant data.
 */
describe('RecruitingService — contextual authorization (§15.2)', () => {
  let service: RecruitingService;
  let prisma: MockPrismaService;
  let storage: any;
  let jobs: any;
  let recruiterJobs: any;
  let members: any;
  let content: any;
  let profile: any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    storage = { generatePresignedGetUrl: jest.fn().mockResolvedValue('https://presigned') };
    jobs = {
      createJob: jest.fn().mockResolvedValue({ id: JOB_1 }),
      updateJob: jest.fn().mockResolvedValue({ id: JOB_1 }),
      setJobStatus: jest.fn().mockResolvedValue({ id: JOB_1 }),
      deleteJob: jest.fn().mockResolvedValue({ success: true }),
      updateApplicationStatus: jest.fn().mockResolvedValue({ success: true }),
    };
    recruiterJobs = {
      listJobsForPanel: jest.fn().mockResolvedValue({ items: [] }),
      applicantCounts: jest.fn().mockResolvedValue({ total: 0 }),
      listApplicants: jest.fn().mockResolvedValue({ items: [] }),
      getApplicationCore: jest.fn(),
    };
    members = { isMember: jest.fn().mockResolvedValue(true) };
    content = { createJobCard: jest.fn().mockResolvedValue('post-1') };
    profile = { getApplicantSnapshot: jest.fn().mockResolvedValue({ userId: 'u1' }) };

    service = new RecruitingService(
      prisma as any,
      storage,
      jobs,
      recruiterJobs,
      members,
      content,
      profile,
    );

    // Company exists/live by default; a job in COMPANY_A by default.
    prisma.company.findFirst.mockResolvedValue({ id: COMPANY_A });
    prisma.job.findFirst.mockResolvedValue({
      id: JOB_1,
      roleTitle: 'Backend Engineer',
      status: 'active',
      urgency: 'normal',
      postedAt: new Date(),
      createdAt: new Date(),
    });
  });

  /** Only the given companyId/userId pair resolves a role; everything else is a non-member. */
  function roleMapFor(companyId: string, userId: string, role: string | null) {
    prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
      const key = where.companyId_userId;
      if (key.companyId === companyId && key.userId === userId) {
        return role ? { role } : null;
      }
      return null;
    });
  }

  const NON_RECRUITER_CASES: [string, () => void][] = [
    ['non-member (seeker)', () => roleMapFor(COMPANY_A, 'seeker-1', null)],
    ['plain member', () => roleMapFor(COMPANY_A, 'member-1', 'member')],
    [
      "another company's admin",
      () => roleMapFor(COMPANY_B, 'admin-of-b', 'admin'), // admin elsewhere, not here
    ],
  ];
  const ACTORS: Record<string, string> = {
    'non-member (seeker)': 'seeker-1',
    'plain member': 'member-1',
    "another company's admin": 'admin-of-b',
  };

  describe.each(NON_RECRUITER_CASES)('job-write 403 matrix — %s', (label, setup) => {
    const userId = ACTORS[label];

    it('createJob 403s', async () => {
      setup();
      await expect(
        service.createJob(userId, COMPANY_A, { hiringContactId: 'hc1' } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('updateJob 403s', async () => {
      setup();
      await expect(
        service.updateJob(userId, COMPANY_A, JOB_1, { roleTitle: 'X' } as any),
      ).rejects.toThrow(ForbiddenException);
      expect(jobs.updateJob).not.toHaveBeenCalled();
    });

    it('setJobStatus 403s', async () => {
      setup();
      await expect(service.setJobStatus(userId, COMPANY_A, JOB_1, 'paused')).rejects.toThrow(
        ForbiddenException,
      );
      expect(jobs.setJobStatus).not.toHaveBeenCalled();
    });

    it('deleteJob 403s', async () => {
      setup();
      await expect(service.deleteJob(userId, COMPANY_A, JOB_1)).rejects.toThrow(ForbiddenException);
      expect(jobs.deleteJob).not.toHaveBeenCalled();
    });
  });

  describe.each(NON_RECRUITER_CASES)('applicant-view 403 matrix — %s', (label, setup) => {
    const userId = ACTORS[label];

    it('listApplicants 403s — seekers never reach applicant data', async () => {
      setup();
      await expect(
        service.listApplicants(userId, COMPANY_A, JOB_1, { status: 'all' } as any),
      ).rejects.toThrow(ForbiddenException);
      expect(recruiterJobs.listApplicants).not.toHaveBeenCalled();
    });

    it('getApplicationDetail 403s — seekers never reach applicant data', async () => {
      recruiterJobs.getApplicationCore.mockResolvedValue({
        id: APPLICATION_1,
        job: { id: JOB_1, companyId: COMPANY_A, roleTitle: 'Backend Engineer' },
      });
      setup();
      await expect(service.getApplicationDetail(userId, APPLICATION_1)).rejects.toThrow(
        ForbiddenException,
      );
      expect(profile.getApplicantSnapshot).not.toHaveBeenCalled();
    });

    it('listPanel 403s', async () => {
      setup();
      await expect(service.listPanel(userId, COMPANY_A, { tab: 'all' } as any)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('positive control — recruiter roles pass', () => {
    it('admin can create a job', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      await service.createJob('admin-1', COMPANY_A, { hiringContactId: 'hc1' } as any);
      expect(jobs.createJob).toHaveBeenCalledWith(
        expect.objectContaining({ hiringContactId: 'hc1', companyId: COMPANY_A }),
      );
    });

    it('moderator can list applicants', async () => {
      roleMapFor(COMPANY_A, 'mod-1', 'moderator');
      await service.listApplicants('mod-1', COMPANY_A, JOB_1, { status: 'all' } as any);
      expect(recruiterJobs.listApplicants).toHaveBeenCalledWith(JOB_1, { status: 'all' });
    });

    it("moderator viewing another company's application 403s (cross-company isolation)", async () => {
      roleMapFor(COMPANY_A, 'mod-1', 'moderator');
      recruiterJobs.getApplicationCore.mockResolvedValue({
        id: APPLICATION_1,
        job: { id: JOB_1, companyId: COMPANY_B, roleTitle: 'X' },
      });
      await expect(service.getApplicationDetail('mod-1', APPLICATION_1)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('applicant detail assembly + degradation', () => {
    beforeEach(() => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      recruiterJobs.getApplicationCore.mockResolvedValue({
        id: APPLICATION_1,
        status: 'applied',
        appliedAt: new Date(),
        coverLetter: 'Hello',
        resumeMediaId: 'media-1',
        matchScore: 82,
        skillMatchScore: 90,
        portfolioRelevanceScore: 70,
        experienceLevelScore: 80,
        profileCompletenessScore: 95,
        job: { id: JOB_1, companyId: COMPANY_A, roleTitle: 'Backend Engineer' },
      });
      prisma.interview.findMany.mockResolvedValue([]);
    });

    it('assembles profile/résumé/cover/five-score breakdown', async () => {
      prisma.mediaAsset.findUnique.mockResolvedValue({ storageKey: 'key-1' });
      const res = await service.getApplicationDetail('admin-1', APPLICATION_1);
      expect(res.profile).toEqual({ userId: 'u1' });
      expect(res.resumeUrl).toBe('https://presigned');
      expect(res.scores).toEqual({
        overall: 82,
        skill: 90,
        portfolio: 70,
        experienceLevel: 80,
        profileCompleteness: 95,
      });
    });

    it('degrades to null résumé when media is purged', async () => {
      prisma.mediaAsset.findUnique.mockResolvedValue(null);
      const res = await service.getApplicationDetail('admin-1', APPLICATION_1);
      expect(res.resumeUrl).toBeNull();
    });

    it('degrades to null profile when the applicant account is deleted', async () => {
      profile.getApplicantSnapshot.mockResolvedValue(null);
      prisma.mediaAsset.findUnique.mockResolvedValue({ storageKey: 'key-1' });
      const res = await service.getApplicationDetail('admin-1', APPLICATION_1);
      expect(res.profile).toBeNull();
    });
  });

  describe('shareJob', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('409s job_not_active when the job is not active', async () => {
      prisma.job.findFirst.mockResolvedValue({
        id: JOB_1,
        roleTitle: 'X',
        status: 'paused',
        urgency: 'normal',
        postedAt: new Date(),
        createdAt: new Date(),
      });
      await expect(
        service.shareJob('admin-1', COMPANY_A, JOB_1, { audience: 'everyone' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('creates a feed post via the real content barrel (share-as-post)', async () => {
      const res = await service.shareJob('admin-1', COMPANY_A, JOB_1, {
        audience: 'everyone',
      } as any);
      expect(content.createJobCard).toHaveBeenCalledWith(
        prisma,
        'admin-1',
        JOB_1,
        COMPANY_A,
        'everyone',
        null,
      );
      expect(res.feedPostId).toBe('post-1');
    });
  });

  describe('hiring-contact membership rule', () => {
    it('422s when the hiring contact is not a company member', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      members.isMember.mockResolvedValue(false);
      await expect(
        service.createJob('admin-1', COMPANY_A, { hiringContactId: 'not-a-member' } as any),
      ).rejects.toThrow(UnprocessableEntityException);
      expect(jobs.createJob).not.toHaveBeenCalled();
    });
  });
});
