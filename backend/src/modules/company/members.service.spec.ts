import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MembersService } from './members.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';
const COMPANY_B = '22222222-2222-4222-8222-2222222222b1';

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
}

describe('MembersService', () => {
  let service: MembersService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new MembersService(prisma as any);
    prisma.company.findFirst.mockResolvedValue({ id: COMPANY_A });
  });

  function roleMapFor(companyId: string, userId: string, role: string | null) {
    prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
      const key = where.companyId_userId;
      if (key.companyId === companyId && key.userId === userId) {
        return role ? { role } : null;
      }
      return null;
    });
  }

  // ---- WS9.5 item 2 — admin-only writes; moderator/member/foreign-admin 403 --

  const NON_ADMIN_CASES: [string, string, () => void][] = [
    ['non-member', 'seeker-1', () => roleMapFor(COMPANY_A, 'seeker-1', null)],
    ['plain member', 'member-1', () => roleMapFor(COMPANY_A, 'member-1', 'member')],
    [
      'moderator (recruiter but not admin)',
      'mod-1',
      () => roleMapFor(COMPANY_A, 'mod-1', 'moderator'),
    ],
    ["another company's admin", 'admin-of-b', () => roleMapFor(COMPANY_B, 'admin-of-b', 'admin')],
  ];

  describe.each(NON_ADMIN_CASES)('admin-only 403 matrix — %s', (_label, userId, setup) => {
    it('add() 403s', async () => {
      setup();
      await expect(
        service.add(userId, COMPANY_A, { userId: 'new-1', role: 'member' } as any),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.companyMember.create).not.toHaveBeenCalled();
    });

    it('update() 403s', async () => {
      setup();
      await expect(
        service.update(userId, COMPANY_A, 'target-1', { role: 'moderator' } as any),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.companyMember.update).not.toHaveBeenCalled();
    });

    it('remove() 403s', async () => {
      setup();
      await expect(service.remove(userId, COMPANY_A, 'target-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.companyMember.delete).not.toHaveBeenCalled();
    });
  });

  // list() is recruiter-gated (admin OR moderator), not admin-only — the doc
  // comment calls it "the admin-panel member list (recruiter-gated; the public
  // view is People tab)". Moderators must pass; only non-recruiters 403.
  const NON_RECRUITER_CASES: [string, string, () => void][] = [
    ['non-member', 'seeker-1', () => roleMapFor(COMPANY_A, 'seeker-1', null)],
    ['plain member', 'member-1', () => roleMapFor(COMPANY_A, 'member-1', 'member')],
    ["another company's admin", 'admin-of-b', () => roleMapFor(COMPANY_B, 'admin-of-b', 'admin')],
  ];

  describe.each(NON_RECRUITER_CASES)(
    'list() recruiter-gated 403 matrix — %s',
    (_label, userId, setup) => {
      it('403s', async () => {
        setup();
        await expect(service.list(userId, COMPANY_A, { limit: 20 } as any)).rejects.toThrow(
          ForbiddenException,
        );
      });
    },
  );

  it('list() passes for a moderator (recruiter, not just admin)', async () => {
    roleMapFor(COMPANY_A, 'mod-1', 'moderator');
    prisma.companyMember.findMany.mockResolvedValue([]);
    await expect(service.list('mod-1', COMPANY_A, { limit: 20 } as any)).resolves.toEqual({
      items: [],
      nextCursor: undefined,
    });
  });

  describe('add()', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('creates a member for an admin caller', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'new-1' });
      await service.add('admin-1', COMPANY_A, { userId: 'new-1', role: 'member' } as any);
      expect(prisma.companyMember.create).toHaveBeenCalledWith({
        data: { companyId: COMPANY_A, userId: 'new-1', role: 'member', title: null },
      });
    });

    it('422s when the target user does not exist', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.add('admin-1', COMPANY_A, { userId: 'ghost', role: 'member' } as any),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('409s already_member on the unique-constraint violation', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'new-1' });
      prisma.companyMember.create.mockRejectedValue(p2002());
      await expect(
        service.add('admin-1', COMPANY_A, { userId: 'new-1', role: 'member' } as any),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('last-admin invariant', () => {
    beforeEach(() => roleMapFor(COMPANY_A, 'admin-1', 'admin'));

    it('blocks demoting the last admin', async () => {
      prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.companyId_userId.userId === 'admin-1') return { role: 'admin' };
        if (where.companyId_userId.userId === 'target-1') return { role: 'admin' };
        return null;
      });
      prisma.companyMember.count.mockResolvedValue(1);
      await expect(
        service.update('admin-1', COMPANY_A, 'target-1', { role: 'member' } as any),
      ).rejects.toThrow(UnprocessableEntityException);
      expect(prisma.companyMember.update).not.toHaveBeenCalled();
    });

    it('allows demoting an admin when another admin remains', async () => {
      prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.companyId_userId.userId === 'admin-1') return { role: 'admin' };
        if (where.companyId_userId.userId === 'target-1') return { role: 'admin' };
        return null;
      });
      prisma.companyMember.count.mockResolvedValue(2);
      await service.update('admin-1', COMPANY_A, 'target-1', { role: 'member' } as any);
      expect(prisma.companyMember.update).toHaveBeenCalled();
    });

    it('blocks removing the last admin', async () => {
      prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
        if (where.companyId_userId.userId === 'admin-1') return { role: 'admin' };
        if (where.companyId_userId.userId === 'target-1') return { role: 'admin' };
        return null;
      });
      prisma.companyMember.count.mockResolvedValue(1);
      await expect(service.remove('admin-1', COMPANY_A, 'target-1')).rejects.toThrow(
        UnprocessableEntityException,
      );
      expect(prisma.companyMember.delete).not.toHaveBeenCalled();
    });

    it('404s when the target is not a member', async () => {
      roleMapFor(COMPANY_A, 'admin-1', 'admin');
      await expect(service.remove('admin-1', COMPANY_A, 'ghost')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('isMember()', () => {
    it('returns true when a membership row exists', async () => {
      prisma.companyMember.findUnique.mockResolvedValue({ userId: 'u1' });
      await expect(service.isMember(COMPANY_A, 'u1')).resolves.toBe(true);
    });

    it('returns false when there is no membership row', async () => {
      prisma.companyMember.findUnique.mockResolvedValue(null);
      await expect(service.isMember(COMPANY_A, 'u1')).resolves.toBe(false);
    });
  });
});
