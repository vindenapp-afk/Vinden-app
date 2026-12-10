import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { assertAdmin, assertRecruiter } from '../../domain/company-access';
import { AddMemberDto, ListQueryDto, UpdateMemberDto } from './schemas/company.schema';

/**
 * Stage 8 (WS3.3) — the §15.2 authz data. Admin-managed, minimal: no
 * self-service join/invite/accept in V1. Every write guards the last-admin
 * invariant so a company can never be left unrecruitable.
 */
@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin-panel member list (recruiter-gated; the public view is People tab). */
  async list(userId: string, companyId: string, dto: ListQueryDto) {
    await this.assertLive(companyId);
    await assertRecruiter(this.prisma, companyId, userId);
    const cursor = decodeCursor(dto.cursor);

    const rows = await this.prisma.companyMember.findMany({
      where: {
        companyId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.ts } },
                { createdAt: cursor.ts, userId: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { userId: 'desc' }],
      take: dto.limit + 1,
      select: {
        userId: true,
        role: true,
        title: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true, avatarUrl: true, headline: true } },
      },
    });

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      const last = rows[dto.limit - 1];
      nextCursor = encodeCursor(last.createdAt, last.userId);
      rows.length = dto.limit;
    }

    return {
      items: rows.map((r) => ({
        userId: r.userId,
        role: r.role,
        title: r.title,
        name: [r.user.firstName, r.user.lastName].filter(Boolean).join(' ').trim() || null,
        avatarUrl: r.user.avatarUrl,
        headline: r.user.headline,
      })),
      nextCursor,
    };
  }

  async add(userId: string, companyId: string, dto: AddMemberDto) {
    await this.assertLive(companyId);
    await assertAdmin(this.prisma, companyId, userId);

    const target = await this.prisma.user.findFirst({
      where: { id: dto.userId, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new UnprocessableEntityException('user_not_found');

    try {
      await this.prisma.companyMember.create({
        data: { companyId, userId: dto.userId, role: dto.role, title: dto.title ?? null },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('already_member');
      }
      throw err;
    }
    return { success: true };
  }

  async update(userId: string, companyId: string, targetUserId: string, dto: UpdateMemberDto) {
    await this.assertLive(companyId);
    await assertAdmin(this.prisma, companyId, userId);

    const member = await this.prisma.companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: targetUserId } },
      select: { role: true },
    });
    if (!member) throw new NotFoundException('member_not_found');

    // Demoting the last admin would leave the company unrecruitable.
    if (dto.role !== undefined && member.role === 'admin' && dto.role !== 'admin') {
      await this.assertNotLastAdmin(companyId);
    }

    await this.prisma.companyMember.update({
      where: { companyId_userId: { companyId, userId: targetUserId } },
      data: {
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.title !== undefined ? { title: dto.title } : {}),
      },
    });
    return { success: true };
  }

  async remove(userId: string, companyId: string, targetUserId: string) {
    await this.assertLive(companyId);
    await assertAdmin(this.prisma, companyId, userId);

    const member = await this.prisma.companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: targetUserId } },
      select: { role: true },
    });
    if (!member) throw new NotFoundException('member_not_found');
    if (member.role === 'admin') await this.assertNotLastAdmin(companyId);

    await this.prisma.companyMember.delete({
      where: { companyId_userId: { companyId, userId: targetUserId } },
    });
    return { success: true };
  }

  /** True if the user is a member (any role) of the company — hiring-contact gate. */
  async isMember(companyId: string, userId: string): Promise<boolean> {
    const member = await this.prisma.companyMember.findUnique({
      where: { companyId_userId: { companyId, userId } },
      select: { userId: true },
    });
    return !!member;
  }

  private async assertNotLastAdmin(companyId: string) {
    const admins = await this.prisma.companyMember.count({
      where: { companyId, role: 'admin' },
    });
    if (admins <= 1) throw new UnprocessableEntityException('last_admin');
  }

  private async assertLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('company_not_found');
  }
}

function encodeCursor(ts: Date, id: string): string {
  return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
}

function decodeCursor(raw: string | undefined): { ts: Date; id: string } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.lastIndexOf('|');
  if (sep === -1) return null;
  const ts = decoded.slice(0, sep);
  const id = decoded.slice(sep + 1);
  if (!ts || !id) return null;
  return { ts: new Date(ts), id };
}
