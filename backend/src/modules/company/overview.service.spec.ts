import { NotFoundException } from '@nestjs/common';
import { OverviewService } from './overview.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';

function postRow(overrides: any = {}) {
  return {
    id: 'post-1',
    postType: 'job',
    contentText: null,
    jobId: 'job-1',
    companyId: COMPANY_A,
    createdAt: new Date(),
    ...overrides,
  };
}

describe('OverviewService', () => {
  let service: OverviewService;
  let prisma: MockPrismaService;
  let storage: any;
  let content: any;
  let events: any;
  let recruiterJobs: any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    storage = { getCdnUrl: jest.fn((key: string) => `https://cdn/${key}`) };
    content = { listCompanyRail: jest.fn().mockResolvedValue([]) };
    events = { listUpcomingByCompany: jest.fn().mockResolvedValue([]) };
    recruiterJobs = { listActiveByCompany: jest.fn().mockResolvedValue({ items: [] }) };
    service = new OverviewService(prisma as any, storage, content, events, recruiterJobs);
    prisma.company.findFirst.mockResolvedValue({ id: COMPANY_A });
  });

  describe('overview() — README rail assembly', () => {
    it('assembles highlights/posts/blogs/events from the relevant module barrels', async () => {
      await service.overview('viewer-1', COMPANY_A);
      expect(content.listCompanyRail).toHaveBeenCalledWith(COMPANY_A, 'highlight', 10);
      expect(content.listCompanyRail).toHaveBeenCalledWith(COMPANY_A, 'post', 10);
      expect(content.listCompanyRail).toHaveBeenCalledWith(COMPANY_A, 'blog', 10);
      expect(events.listUpcomingByCompany).toHaveBeenCalledWith(COMPANY_A, 10);
    });

    it('communities rail is always an empty array (deferred, no company↔community link)', async () => {
      const res = await service.overview('viewer-1', COMPANY_A);
      expect(res.communities).toEqual([]);
    });

    it('404s when the company is not live', async () => {
      prisma.company.findFirst.mockResolvedValue(null);
      await expect(service.overview('viewer-1', COMPANY_A)).rejects.toThrow(NotFoundException);
    });
  });

  describe('hydrateRail() job-card degradation (via overview())', () => {
    it('an active, non-deleted job card is available', async () => {
      content.listCompanyRail.mockImplementation(async (_c: string, kind: string) =>
        kind === 'post' ? [postRow()] : [],
      );
      prisma.job.findMany.mockResolvedValue([
        { id: 'job-1', roleTitle: 'Backend Engineer', status: 'active', deletedAt: null },
      ]);
      const res = await service.overview('viewer-1', COMPANY_A);
      expect(res.posts[0].job).toEqual({
        jobId: 'job-1',
        roleTitle: 'Backend Engineer',
        status: 'active',
        available: true,
      });
    });

    it('a closed job degrades the card to unavailable', async () => {
      content.listCompanyRail.mockImplementation(async (_c: string, kind: string) =>
        kind === 'post' ? [postRow()] : [],
      );
      prisma.job.findMany.mockResolvedValue([
        { id: 'job-1', roleTitle: 'Backend Engineer', status: 'closed', deletedAt: null },
      ]);
      const res = await service.overview('viewer-1', COMPANY_A);
      expect((res.posts[0].job as any).available).toBe(false);
    });

    it('a deleted job (row gone) degrades to { jobId, available: false }', async () => {
      content.listCompanyRail.mockImplementation(async (_c: string, kind: string) =>
        kind === 'post' ? [postRow()] : [],
      );
      prisma.job.findMany.mockResolvedValue([]); // job row no longer exists
      const res = await service.overview('viewer-1', COMPANY_A);
      expect(res.posts[0].job).toEqual({ jobId: 'job-1', available: false });
    });

    it('a plain (non-job) post carries a null job field', async () => {
      content.listCompanyRail.mockImplementation(async (_c: string, kind: string) =>
        kind === 'post' ? [postRow({ postType: 'text', jobId: null, contentText: 'Hello' })] : [],
      );
      const res = await service.overview('viewer-1', COMPANY_A);
      expect(res.posts[0].job).toBeNull();
    });
  });

  describe('about() tab', () => {
    it('404s when the company is not live', async () => {
      prisma.company.findFirst.mockResolvedValue(null);
      await expect(service.about('viewer-1', COMPANY_A)).rejects.toThrow(NotFoundException);
    });

    it('assembles locations/socialLinks/benefits/cultureMedia with CDN urls', async () => {
      prisma.company.findFirst.mockResolvedValue({
        id: COMPANY_A,
        description: 'We build things.',
        industryTags: ['fintech'],
        size: 's10_20',
        companyType: 'startup',
        investmentStage: 'seed',
        websiteUrl: 'https://acme.example',
        followerCount: 5,
        locations: [{ location: 'Remote' }],
        socialLinks: [{ platform: 'linkedin', url: 'https://linkedin.com/acme' }],
        benefits: [{ benefit: 'Health insurance' }],
        cultureMedia: [{ mediaId: 'media-1', ordinal: 0 }],
        _count: { members: 12 },
      });
      prisma.mediaAsset.findMany.mockResolvedValue([
        { id: 'media-1', cdnUrl: null, storageKey: 'key-1' },
      ]);
      const res = await service.about('viewer-1', COMPANY_A);
      expect(res.locations).toEqual(['Remote']);
      expect(res.benefits).toEqual(['Health insurance']);
      expect(res.memberCount).toBe(12);
      expect(res.cultureMedia).toEqual([{ mediaId: 'media-1', url: 'https://cdn/key-1' }]);
    });
  });

  describe('jobsTab()', () => {
    it('delegates to the public Jobs-tab barrel read', async () => {
      await service.jobsTab('viewer-1', COMPANY_A, { limit: 20 } as any);
      expect(recruiterJobs.listActiveByCompany).toHaveBeenCalledWith('viewer-1', COMPANY_A, {
        limit: 20,
      });
    });

    it('404s when the company is not live', async () => {
      prisma.company.findFirst.mockResolvedValue(null);
      await expect(service.jobsTab('viewer-1', COMPANY_A, { limit: 20 } as any)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
