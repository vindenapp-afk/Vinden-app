import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CommunitiesService } from './communities.service';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

// Admin and visibility rules of CommunitiesService. Role checks are delegated to
// MembershipService (covered in membership.service.spec.ts); here it is a double
// that either allows or refuses, so these tests pin what the service does with
// that answer: nothing is written or emitted when the actor lacks the role.
const C = 'community-1';
const U = 'user-1';

describe('CommunitiesService', () => {
  let prisma: any;
  let dispatcher: MockEventDispatcher;
  let membership: { assertCommunityRole: jest.Mock; join: jest.Mock };
  let service: CommunitiesService;

  beforeEach(() => {
    prisma = {
      community: { findFirst: jest.fn(), update: jest.fn() },
      mediaAsset: { findUnique: jest.fn() },
    };
    dispatcher = createMockEventDispatcher();
    membership = { assertCommunityRole: jest.fn().mockResolvedValue(undefined), join: jest.fn() };
    const storage = { getCdnUrl: jest.fn((k: string) => `https://cdn/${k}`) };
    service = new CommunitiesService(prisma, dispatcher as any, membership as any, storage as any);
  });

  describe('list bounds (API-AUDIT A3)', () => {
    // These lists are returned whole in v1; the cap keeps one request from
    // loading an unbounded table.
    beforeEach(() => {
      prisma.community.findMany = jest.fn().mockResolvedValue([]);
      prisma.communityMember = { findMany: jest.fn().mockResolvedValue([]) };
      prisma.mediaAsset.findMany = jest.fn().mockResolvedValue([]);
    });

    it('caps recommended communities at 100', async () => {
      await service.listRecommended(U);
      expect(prisma.community.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 100 }));
    });

    it('caps my communities at 500', async () => {
      await service.listMine(U);
      expect(prisma.communityMember.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 500 }));
    });
  });

  const refuseRole = () =>
    membership.assertCommunityRole.mockRejectedValue(new ForbiddenException('Requires admin role'));

  describe('assertFeedReadable', () => {
    it('404s for a missing or deleted community', async () => {
      prisma.community.findFirst.mockResolvedValue(null);
      await expect(service.assertFeedReadable(U, C)).rejects.toThrow(NotFoundException);
      expect(prisma.community.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: C, deletedAt: null } }),
      );
    });

    it('lets anyone read a public community feed', async () => {
      prisma.community.findFirst.mockResolvedValue({ visibility: 'public' });
      await expect(service.assertFeedReadable(U, C)).resolves.toBeUndefined();
      expect(membership.assertCommunityRole).not.toHaveBeenCalled();
    });

    it('requires active membership for a private community feed', async () => {
      prisma.community.findFirst.mockResolvedValue({ visibility: 'private' });
      await service.assertFeedReadable(U, C);
      expect(membership.assertCommunityRole).toHaveBeenCalledWith(C, U, 'member');
      refuseRole();
      await expect(service.assertFeedReadable(U, C)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    it('requires the admin role and writes nothing otherwise', async () => {
      refuseRole();
      await expect(service.update(U, C, { name: 'New' } as any)).rejects.toThrow(
        ForbiddenException,
      );
      expect(membership.assertCommunityRole).toHaveBeenCalledWith(C, U, 'admin');
      expect(prisma.community.update).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('updates only the provided fields and emits community.updated', async () => {
      prisma.community.findFirst.mockResolvedValue(null); // no duplicate name
      await expect(service.update(U, C, { description: 'About' } as any)).resolves.toEqual({
        ok: true,
      });
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { description: 'About' },
      });
      expect(dispatcher.emit.mock.calls.map(([e]: any[]) => e.type)).toEqual(['community.updated']);
    });

    it('warns, but still saves, when another live community has the same name', async () => {
      prisma.community.findFirst.mockResolvedValue({ id: 'other' });
      const res = await service.update(U, C, { name: 'Builders' } as any);
      expect(res).toEqual({ ok: true, warning: 'A community with this name already exists' });
      expect(prisma.community.update).toHaveBeenCalled();
    });

    it.each([
      ['not found', null],
      ['owned by someone else', { ownerUserId: 'other', status: 'ready', kind: 'community_icon' }],
      ['not ready', { ownerUserId: U, status: 'pending', kind: 'community_icon' }],
      ['of the wrong kind', { ownerUserId: U, status: 'ready', kind: 'community_cover' }],
    ])('rejects an icon that is %s', async (_label, asset) => {
      prisma.mediaAsset.findUnique.mockResolvedValue(asset);
      await expect(service.update(U, C, { profileMediaId: 'm1' } as any)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.community.update).not.toHaveBeenCalled();
    });

    it('accepts an owned, ready icon of the right kind', async () => {
      prisma.mediaAsset.findUnique.mockResolvedValue({
        ownerUserId: U,
        status: 'ready',
        kind: 'community_icon',
      });
      await service.update(U, C, { profileMediaId: 'm1' } as any);
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { profileMediaId: 'm1' },
      });
    });
  });

  describe('softDelete', () => {
    it('requires the admin role and deletes nothing otherwise', async () => {
      refuseRole();
      await expect(service.softDelete(U, C)).rejects.toThrow(ForbiddenException);
      expect(prisma.community.update).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('soft-deletes (sets deletedAt, never a hard delete) and emits community.deleted', async () => {
      await expect(service.softDelete(U, C)).resolves.toEqual({ ok: true });
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { deletedAt: expect.any(Date) },
      });
      expect(dispatcher.emit.mock.calls.map(([e]: any[]) => e.type)).toEqual(['community.deleted']);
    });
  });
});
