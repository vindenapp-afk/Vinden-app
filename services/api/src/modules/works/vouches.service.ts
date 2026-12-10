import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { DomainException } from '../../common/exceptions/domain.exception';
import { loadVisibleWorkOr404, isAuthorOrContributor } from './work-access.helper';
import { CreateVouchDto, ListVouchesDto } from './schemas/vouch.schema';

const VOUCHER_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  headline: true,
  isVerified: true,
} satisfies Prisma.UserSelect;

/**
 * Stage 9 (WS3) — the vouch system. A vouch validates a *specific skill* a work
 * demonstrates; it replaces Like on works only. One vouch per (voucher, work,
 * skill) enforced at the DB unique constraint; duplicates are idempotent no-ops.
 * Vouches are public data (no viewer-blind gating on the summaries).
 */
@Injectable()
export class VouchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  async vouch(voucherId: string, postId: string, dto: CreateVouchDto) {
    const { authorId } = await loadVisibleWorkOr404(this.prisma, voucherId, postId);

    if (await isAuthorOrContributor(this.prisma, postId, authorId, voucherId)) {
      throw new DomainException('cannot_vouch_own_work', 'You cannot vouch for your own work', 403);
    }

    const onWork = await this.prisma.workSkill.findUnique({
      where: { postId_skill: { postId, skill: dto.skill } },
      select: { skill: true },
    });
    if (!onWork) {
      throw new DomainException('skill_not_on_work', 'That skill is not listed on this work', 422);
    }

    let created = true;
    try {
      await this.prisma.workVouch.create({
        data: {
          id: generateId(),
          postId,
          voucherId,
          skill: dto.skill,
          weight: 1,
          note: dto.note ?? null,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      created = false; // idempotent: duplicate (post, voucher, skill) — note NOT updated (C#9)
    }

    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('work.vouched', 'post', postId, voucherId, {
          targetUserId: authorId,
          skill: dto.skill,
        }),
      );
    }

    return { vouched: true, vouchCount: await this.liveVouchCount(postId) };
  }

  async withdraw(voucherId: string, postId: string, skill: string) {
    const normalized = skill.trim().toLowerCase();
    if (!normalized) throw new BadRequestException('skill is required');
    // No visibility gate on withdraw — a user may always clean up their own vouch.
    const deleted = await this.prisma.workVouch.deleteMany({
      where: { postId, voucherId, skill: normalized },
    });
    if (deleted.count > 0) {
      await this.dispatcher.emit(
        createDomainEvent('work.vouch_withdrawn', 'post', postId, voucherId, {
          skill: normalized,
        }),
      );
    }
    return { removed: deleted.count > 0 };
  }

  async list(viewerId: string, postId: string, query: ListVouchesDto) {
    await loadVisibleWorkOr404(this.prisma, viewerId, postId);
    const cursor = decodeCursor(query.cursor);
    const rows = await this.prisma.workVouch.findMany({
      where: {
        postId,
        ...(query.skill ? { skill: query.skill } : {}),
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: { voucher: { select: VOUCHER_SELECT } },
    });

    let nextCursor: string | undefined;
    if (rows.length > query.limit) {
      const last = rows[query.limit - 1];
      nextCursor = encodeCursor(last.createdAt, last.id);
      rows.length = query.limit;
    }

    return {
      items: rows.map((v) => ({
        id: v.id,
        skill: v.skill,
        note: v.note,
        createdAt: v.createdAt,
        voucher: v.voucher,
      })),
      nextCursor,
      isEmpty: rows.length === 0,
    };
  }

  /**
   * Micro-reference summary — per-skill vouch counts across a user's works.
   * Public (vouches are public); soft-deleted works excluded. Used by
   * GET /users/:id/vouches-received and (top-5) the profile detail embed.
   */
  async vouchSummaryForUser(userId: string, limit?: number) {
    const rows = await this.prisma.$queryRaw<
      { skill: string; vouch_count: bigint; voucher_count: bigint }[]
    >`
      SELECT v.skill,
             COUNT(*) AS vouch_count,
             COUNT(DISTINCT v.voucher_id) AS voucher_count
      FROM work_vouches v
      JOIN posts p ON p.id = v.post_id
      WHERE p.author_id = ${userId}::uuid AND p.deleted_at IS NULL
      GROUP BY v.skill
      ORDER BY vouch_count DESC, v.skill ASC
      ${limit ? Prisma.sql`LIMIT ${limit}` : Prisma.empty}`;
    return rows.map((r) => ({
      skill: r.skill,
      vouchCount: Number(r.vouch_count),
      voucherCount: Number(r.voucher_count),
    }));
  }

  private async liveVouchCount(postId: string): Promise<number> {
    return this.prisma.workVouch.count({ where: { postId } });
  }
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

function decodeCursor(raw: string | undefined): { createdAt: Date; id: string } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.lastIndexOf('|');
  if (sep === -1) throw new BadRequestException('Invalid cursor');
  const createdAt = new Date(decoded.slice(0, sep));
  const id = decoded.slice(sep + 1);
  if (isNaN(createdAt.getTime()) || !id) throw new BadRequestException('Invalid cursor');
  return { createdAt, id };
}
