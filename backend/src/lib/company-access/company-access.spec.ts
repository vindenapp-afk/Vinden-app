import { ForbiddenException } from '@nestjs/common';
import { createMockPrismaService } from '../../../test/factories/prisma-mock.factory';
import { getCompanyRole, assertRecruiter, assertAdmin } from './company-access';

describe('company-access (§15.2)', () => {
  let prisma: any;
  beforeEach(() => {
    prisma = createMockPrismaService();
  });

  const withRole = (role: string | null) =>
    prisma.companyMember.findUnique.mockResolvedValue(role ? { role } : null);

  it('getCompanyRole returns the stored role or null', async () => {
    withRole('moderator');
    expect(await getCompanyRole(prisma, 'c1', 'u1')).toBe('moderator');
    withRole(null);
    expect(await getCompanyRole(prisma, 'c1', 'u2')).toBeNull();
  });

  it('assertRecruiter passes for admin and moderator', async () => {
    withRole('admin');
    await expect(assertRecruiter(prisma, 'c1', 'u1')).resolves.toBe('admin');
    withRole('moderator');
    await expect(assertRecruiter(prisma, 'c1', 'u1')).resolves.toBe('moderator');
  });

  it('assertRecruiter throws 403 for plain member and non-member', async () => {
    withRole('member');
    await expect(assertRecruiter(prisma, 'c1', 'u1')).rejects.toThrow(ForbiddenException);
    withRole(null);
    await expect(assertRecruiter(prisma, 'c1', 'u1')).rejects.toThrow('not_company_recruiter');
  });

  it('assertAdmin passes only for admin', async () => {
    withRole('admin');
    await expect(assertAdmin(prisma, 'c1', 'u1')).resolves.toBeUndefined();
    withRole('moderator');
    await expect(assertAdmin(prisma, 'c1', 'u1')).rejects.toThrow('not_company_admin');
  });

  it('assertAdmin throws a ForbiddenException (not just a matching message) for moderator/member/non-member', async () => {
    for (const role of ['moderator', 'member', null]) {
      withRole(role);
      await expect(assertAdmin(prisma, 'c1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('role is scoped per company — being admin of one company does not grant admin/recruiter of another', async () => {
    prisma.companyMember.findUnique.mockImplementation(async ({ where }: any) => {
      const { companyId, userId } = where.companyId_userId;
      return companyId === 'company-a' && userId === 'admin-of-a' ? { role: 'admin' } : null;
    });
    await expect(assertRecruiter(prisma, 'company-a', 'admin-of-a')).resolves.toBe('admin');
    await expect(assertRecruiter(prisma, 'company-b', 'admin-of-a')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(assertAdmin(prisma, 'company-b', 'admin-of-a')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
