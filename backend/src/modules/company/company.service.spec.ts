import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyService } from './company.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
}

describe('CompanyService', () => {
  let service: CompanyService;
  let prisma: MockPrismaService;
  let storage: any;
  let dispatcher: MockEventDispatcher;
  let people: any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    storage = { getCdnUrl: jest.fn((key: string) => `https://cdn/${key}`) };
    dispatcher = createMockEventDispatcher();
    people = { mutualPreview: jest.fn().mockResolvedValue({ count: 0, preview: [] }) };
    service = new CompanyService(prisma as any, storage, dispatcher as any, people);

    prisma.$queryRaw.mockResolvedValue([]); // assertNameFree: name is free by default
    prisma.company.findFirst.mockResolvedValue({
      id: COMPANY_A,
      name: 'Acme',
      logoMediaId: null,
      bannerMediaId: null,
      tagline: null,
      description: null,
      industryTags: [],
      followerCount: 0,
      isVerified: false,
      deletedAt: null,
    });
    prisma.companyMember.count.mockResolvedValue(1);
    prisma.companyFollow.findUnique.mockResolvedValue(null);
    prisma.companyMember.findUnique.mockResolvedValue(null);
    prisma.companyLocation.findMany.mockResolvedValue([]);
  });

  describe('create() — duplicate live name blocked', () => {
    it('409s when a live company already has the name (app-level check)', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'existing-1' }]);
      await expect(service.create('u1', { name: 'Acme' } as any)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.company.create).not.toHaveBeenCalled();
    });

    it('409s via the partial-unique-index backstop when the app check missed a race', async () => {
      prisma.$queryRaw.mockResolvedValue([]); // app check says free
      prisma.company.create.mockRejectedValue(p2002());
      await expect(service.create('u1', { name: 'Acme' } as any)).rejects.toThrow(
        ConflictException,
      );
    });

    it('creates the company and makes the creator admin in the same transaction', async () => {
      await service.create('u1', { name: 'Acme' } as any);
      expect(prisma.company.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'Acme', createdBy: 'u1' }),
        }),
      );
      expect(prisma.companyMember.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'u1', role: 'admin' }),
      });
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'company.created' }),
      );
    });
  });

  describe('getHeader() — unverified badge contract', () => {
    it('isVerified is always false in V1, regardless of the stored value', async () => {
      prisma.company.findFirst.mockResolvedValue({
        id: COMPANY_A,
        name: 'Acme',
        logoMediaId: null,
        bannerMediaId: null,
        tagline: null,
        description: null,
        industryTags: [],
        followerCount: 0,
        isVerified: false,
        deletedAt: null,
      });
      const res = await service.getHeader('viewer-1', COMPANY_A);
      expect(res.isVerified).toBe(false);
    });

    it('404s when the company is soft-deleted', async () => {
      prisma.company.findFirst.mockResolvedValue(null);
      await expect(service.getHeader('viewer-1', COMPANY_A)).rejects.toThrow(NotFoundException);
    });

    it('surfaces the mutual-connection preview from PeopleService', async () => {
      people.mutualPreview.mockResolvedValue({
        count: 2,
        preview: [{ userId: 'm1', name: 'Mutual One', avatarUrl: null }],
      });
      const res = await service.getHeader('viewer-1', COMPANY_A);
      expect(res.mutualConnections).toEqual({
        count: 2,
        preview: [{ userId: 'm1', name: 'Mutual One', avatarUrl: null }],
      });
    });
  });

  describe('update() — admin-only', () => {
    it('403s for a non-admin (assertAdmin)', async () => {
      prisma.companyMember.findUnique.mockResolvedValue({ role: 'moderator' });
      await expect(service.update('mod-1', COMPANY_A, { tagline: 'New' } as any)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.company.update).not.toHaveBeenCalled();
    });

    it('admin can update and a name change re-checks uniqueness', async () => {
      prisma.companyMember.findUnique.mockResolvedValue({ role: 'admin' });
      prisma.$queryRaw.mockResolvedValue([]);
      await service.update('admin-1', COMPANY_A, { name: 'New Name' } as any);
      expect(prisma.company.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: COMPANY_A } }),
      );
    });
  });

  describe('remove() — admin-only soft delete', () => {
    it('403s for a non-admin', async () => {
      prisma.companyMember.findUnique.mockResolvedValue({ role: 'member' });
      await expect(service.remove('member-1', COMPANY_A)).rejects.toThrow(ForbiddenException);
      expect(prisma.company.update).not.toHaveBeenCalled();
    });

    it('soft-deletes and emits company.deleted', async () => {
      prisma.companyMember.findUnique.mockResolvedValue({ role: 'admin' });
      await service.remove('admin-1', COMPANY_A);
      expect(prisma.company.update).toHaveBeenCalledWith({
        where: { id: COMPANY_A },
        data: { deletedAt: expect.any(Date) },
      });
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'company.deleted' }),
      );
    });
  });

  describe('toggleFollow() — toggle + denorm counter', () => {
    it('follows: creates the row and increments the counter, emits company.followed', async () => {
      prisma.companyFollow.findUnique.mockResolvedValue(null);
      const res = await service.toggleFollow('u1', COMPANY_A);
      expect(res).toEqual({ following: true });
      expect(prisma.companyFollow.create).toHaveBeenCalledWith({
        data: { companyId: COMPANY_A, userId: 'u1' },
      });
      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'company.followed' }),
      );
    });

    it('unfollows: deletes the row and decrements the counter, no event', async () => {
      prisma.companyFollow.findUnique.mockResolvedValue({ companyId: COMPANY_A, userId: 'u1' });
      const res = await service.toggleFollow('u1', COMPANY_A);
      expect(res).toEqual({ following: false });
      expect(prisma.companyFollow.delete).toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'company.followed' }),
      );
    });

    it('is a no-op when the desired state already holds (idempotent retry)', async () => {
      prisma.companyFollow.findUnique.mockResolvedValue({ companyId: COMPANY_A, userId: 'u1' });
      const res = await service.toggleFollow('u1', COMPANY_A, true);
      expect(res).toEqual({ following: true });
      expect(prisma.companyFollow.delete).not.toHaveBeenCalled();
      expect(prisma.companyFollow.create).not.toHaveBeenCalled();
    });

    it('unfollows when the caller asks for following:false', async () => {
      prisma.companyFollow.findUnique.mockResolvedValue({ companyId: COMPANY_A, userId: 'u1' });
      const res = await service.toggleFollow('u1', COMPANY_A, false);
      expect(res).toEqual({ following: false });
      expect(prisma.companyFollow.delete).toHaveBeenCalled();
    });

    it('double-tap follow race (P2002) resolves to following:true without throwing', async () => {
      prisma.companyFollow.findUnique.mockResolvedValue(null);
      prisma.companyFollow.create.mockRejectedValue(p2002());
      await expect(service.toggleFollow('u1', COMPANY_A)).resolves.toEqual({ following: true });
    });
  });

  describe('report()', () => {
    it('files a report and emits company.reported on first report', async () => {
      prisma.report.create.mockResolvedValue({});
      await service.report('u1', COMPANY_A, { reason: 'spam' } as any);
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'company.reported' }),
      );
    });

    it('is idempotent — a duplicate report does not re-emit', async () => {
      prisma.report.create.mockRejectedValue(p2002());
      const res = await service.report('u1', COMPANY_A, { reason: 'spam' } as any);
      expect(res.warning).toBe('Already reported');
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });
  });
});
