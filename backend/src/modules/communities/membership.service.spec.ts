import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MembershipService, ROLE_RANK } from './membership.service';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

// Community membership rules: who may act (role rank), joining public vs private
// communities, and the last-admin guards. A local Prisma double keeps this spec
// independent of the shared factory; $transaction runs the callback against the
// same object, so `tx.*` and top-level calls are the same jest.fn().
function prismaDouble() {
  const p: any = {
    community: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    communityMember: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    communityJoinRequest: { findFirst: jest.fn(), create: jest.fn() },
    $executeRaw: jest.fn().mockResolvedValue(1), // advisory roles lock
  };
  p.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(p));
  return p;
}

const C = 'community-1';
const U = 'user-1';
const publicCommunity = { id: C, name: 'Builders', visibility: 'public', deletedAt: null };
const privateCommunity = { ...publicCommunity, visibility: 'private' };
const member = (role: string, status = 'active') => ({ communityId: C, userId: U, role, status });

describe('MembershipService', () => {
  let prisma: any;
  let dispatcher: MockEventDispatcher;
  let service: MembershipService;

  beforeEach(() => {
    prisma = prismaDouble();
    dispatcher = createMockEventDispatcher();
    service = new MembershipService(prisma, dispatcher as any);
  });

  const emittedTypes = () => dispatcher.emit.mock.calls.map(([e]: any[]) => e.type);

  describe('assertCommunityRole', () => {
    it('orders roles admin > moderator > analyst > member', () => {
      expect(ROLE_RANK.admin).toBeGreaterThan(ROLE_RANK.moderator);
      expect(ROLE_RANK.moderator).toBeGreaterThan(ROLE_RANK.analyst);
      expect(ROLE_RANK.analyst).toBeGreaterThan(ROLE_RANK.member);
    });

    it('allows a role at or above the required rank', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('admin'));
      await expect(service.assertCommunityRole(C, U, 'moderator')).resolves.toBeUndefined();
      prisma.communityMember.findUnique.mockResolvedValue(member('moderator'));
      await expect(service.assertCommunityRole(C, U, 'moderator')).resolves.toBeUndefined();
    });

    it('rejects a role below the required rank', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('analyst'));
      await expect(service.assertCommunityRole(C, U, 'moderator')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects non-members and banned members, whatever their stored role', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(null);
      await expect(service.assertCommunityRole(C, U, 'member')).rejects.toThrow(ForbiddenException);
      prisma.communityMember.findUnique.mockResolvedValue(member('admin', 'banned'));
      await expect(service.assertCommunityRole(C, U, 'member')).rejects.toThrow(ForbiddenException);
    });
  });

  describe('join', () => {
    it('404s for a missing or deleted community', async () => {
      prisma.community.findFirst.mockResolvedValue(null);
      await expect(service.join(U, C)).rejects.toThrow(NotFoundException);
    });

    it('refuses a banned user', async () => {
      prisma.community.findFirst.mockResolvedValue(publicCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(member('member', 'banned'));
      await expect(service.join(U, C)).rejects.toThrow(ForbiddenException);
      expect(prisma.communityMember.create).not.toHaveBeenCalled();
    });

    it('is a no-op for an active member', async () => {
      prisma.community.findFirst.mockResolvedValue(publicCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(member('member'));
      await expect(service.join(U, C)).resolves.toEqual({ status: 'already_member' });
      expect(prisma.communityMember.create).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('joins a public community as an active member and counts it once', async () => {
      prisma.community.findFirst.mockResolvedValue(publicCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(null);
      await expect(service.join(U, C)).resolves.toEqual({ status: 'joined' });
      expect(prisma.communityMember.create).toHaveBeenCalledWith({
        data: { communityId: C, userId: U, role: 'member', status: 'active' },
      });
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { memberCount: { increment: 1 } },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(emittedTypes()).toEqual(['community.joined']);
    });

    it('turns a private join into a pending request and notifies the admins', async () => {
      prisma.community.findFirst.mockResolvedValue(privateCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(null);
      prisma.communityJoinRequest.findFirst.mockResolvedValue(null);
      prisma.communityMember.findMany.mockResolvedValue([{ userId: 'admin-1' }]);
      await expect(service.join(U, C)).resolves.toEqual({ status: 'requested' });
      expect(prisma.communityMember.create).not.toHaveBeenCalled();
      expect(prisma.communityJoinRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ communityId: C, userId: U, status: 'pending' }),
      });
      expect(emittedTypes()).toEqual(['community.join_requested']);
    });

    it('does not duplicate a pending request (retry is idempotent)', async () => {
      prisma.community.findFirst.mockResolvedValue(privateCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(null);
      prisma.communityJoinRequest.findFirst.mockResolvedValue({ id: 'req-1', status: 'pending' });
      await expect(service.join(U, C)).resolves.toEqual({ status: 'requested' });
      expect(prisma.communityJoinRequest.create).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('treats a concurrent duplicate request (unique violation) as already requested', async () => {
      prisma.community.findFirst.mockResolvedValue(privateCommunity);
      prisma.communityMember.findUnique.mockResolvedValue(null);
      prisma.communityJoinRequest.findFirst.mockResolvedValue(null);
      prisma.communityJoinRequest.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
      );
      await expect(service.join(U, C)).resolves.toEqual({ status: 'requested' });
    });
  });

  describe('leave', () => {
    beforeEach(() => prisma.community.findFirst.mockResolvedValue(publicCommunity));

    it('rejects someone who is not an active member', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(null);
      await expect(service.leave(U, C)).rejects.toThrow(BadRequestException);
    });

    it('removes a member, decrements the count and emits community.left', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('member'));
      await service.leave(U, C);
      expect(prisma.communityMember.delete).toHaveBeenCalled();
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { memberCount: { decrement: 1 } },
      });
      expect(emittedTypes()).toEqual(['community.left']);
    });

    it('stops the last admin leaving a community that still has members', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('admin'));
      prisma.communityMember.groupBy.mockResolvedValue([
        { role: 'admin', _count: { _all: 1 } },
        { role: 'member', _count: { _all: 4 } },
      ]);
      await expect(service.leave(U, C)).rejects.toThrow(
        new ConflictException('must_transfer_admin'),
      );
      expect(prisma.communityMember.delete).not.toHaveBeenCalled();
    });

    it('tells a sole remaining admin to delete the community instead', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('admin'));
      prisma.communityMember.groupBy.mockResolvedValue([{ role: 'admin', _count: { _all: 1 } }]);
      await expect(service.leave(U, C)).rejects.toThrow(
        new ConflictException('must_delete_community'),
      );
    });

    it('lets an admin leave when another admin remains', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('admin'));
      prisma.communityMember.groupBy.mockResolvedValue([{ role: 'admin', _count: { _all: 2 } }]);
      await service.leave(U, C);
      expect(prisma.communityMember.delete).toHaveBeenCalled();
    });
  });

  describe('ban / remove / unban', () => {
    const T = 'target-1';
    beforeEach(() => {
      prisma.community.findFirst.mockResolvedValue(publicCommunity);
      prisma.community.findUnique.mockResolvedValue({ name: 'Builders' });
    });

    it('bans an active member: keeps the row as banned, demotes to member, decrements the count', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('moderator'));
      await service.ban('actor', C, T);
      expect(prisma.communityMember.update).toHaveBeenCalledWith({
        where: { communityId_userId: { communityId: C, userId: T } },
        data: { status: 'banned', role: 'member' },
      });
      expect(prisma.communityMember.delete).not.toHaveBeenCalled();
      expect(prisma.community.update).toHaveBeenCalledWith({
        where: { id: C },
        data: { memberCount: { decrement: 1 } },
      });
      expect(emittedTypes()).toEqual(['community.member_banned']);
    });

    it('removes an active member by deleting the row', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('member'));
      await service.remove('actor', C, T);
      expect(prisma.communityMember.delete).toHaveBeenCalled();
      expect(emittedTypes()).toEqual(['community.member_removed']);
    });

    it('cannot ban or remove someone who is not an active member', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('member', 'banned'));
      await expect(service.ban('actor', C, T)).rejects.toThrow(BadRequestException);
      prisma.communityMember.findUnique.mockResolvedValue(null);
      await expect(service.remove('actor', C, T)).rejects.toThrow(BadRequestException);
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('protects the last admin from being banned or removed', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('admin'));
      prisma.communityMember.count.mockResolvedValue(1);
      await expect(service.ban('actor', C, T)).rejects.toThrow(ConflictException);
      await expect(service.remove('actor', C, T)).rejects.toThrow(ConflictException);
      expect(prisma.communityMember.update).not.toHaveBeenCalled();
      expect(prisma.communityMember.delete).not.toHaveBeenCalled();
    });

    it('only unbans a banned user, and lets them rejoin normally afterwards', async () => {
      prisma.communityMember.findUnique.mockResolvedValue(member('member'));
      await expect(service.unban('actor', C, T)).rejects.toThrow(BadRequestException);
      prisma.communityMember.findUnique.mockResolvedValue(member('member', 'banned'));
      await service.unban('actor', C, T);
      expect(prisma.communityMember.delete).toHaveBeenCalledWith({
        where: { communityId_userId: { communityId: C, userId: T } },
      });
      expect(emittedTypes()).toEqual(['community.member_unbanned']);
    });
  });
});
