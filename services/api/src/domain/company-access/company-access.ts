import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';

/**
 * Stage 8 (§15.2) — the one shared reader of `company_members` for contextual
 * authorization. A `lib`, not a module: plain functions taking a Prisma handle,
 * no Nest providers, no writes. CompanyModule uses these internally; EventsModule
 * uses them for company-event authz **without importing CompanyModule** (which
 * would cycle, since CompanyModule imports the events barrel for the Overview
 * rail). Writes to `company_members` stay CompanyModule-only.
 */

export type CompanyRole = 'admin' | 'moderator' | 'member';

/** Returns the viewer's role in the company, or null if not a member. */
export async function getCompanyRole(
  prisma: PrismaService,
  companyId: string,
  userId: string,
): Promise<CompanyRole | null> {
  const member = await prisma.companyMember.findUnique({
    where: { companyId_userId: { companyId, userId } },
    select: { role: true },
  });
  return (member?.role as CompanyRole | undefined) ?? null;
}

/** admin|moderator ⇒ pass (returns the role); anything else ⇒ 403. */
export async function assertRecruiter(
  prisma: PrismaService,
  companyId: string,
  userId: string,
): Promise<CompanyRole> {
  const role = await getCompanyRole(prisma, companyId, userId);
  if (role !== 'admin' && role !== 'moderator') {
    throw new ForbiddenException('not_company_recruiter');
  }
  return role;
}

/** admin ⇒ pass; anything else ⇒ 403. */
export async function assertAdmin(
  prisma: PrismaService,
  companyId: string,
  userId: string,
): Promise<void> {
  const role = await getCompanyRole(prisma, companyId, userId);
  if (role !== 'admin') {
    throw new ForbiddenException('not_company_admin');
  }
}
