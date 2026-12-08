import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../infra/db/prisma.service';
import { CACHE_REDIS } from '../../infra/redis/redis.provider';
import { generateId } from '../../infra/db/id.helper';
import { WORK_VIEW_DEDUPE_SECONDS } from '../../domain/work/work.constants';
import { loadVisibleWorkOr404, isAuthorOrContributor } from './work-access.helper';
import { RecordViewDto, RecordLinkClickDto } from './schemas/engagement.schema';

/**
 * Stage 9 (WS6) — engagement capture. Views + link-clicks are inserted DIRECTLY
 * into the raw tables (no domain event — high write volume, and the only reader
 * is the nightly rollup / the analytics endpoints; §0 capture row). Views are
 * deduped one-per-(viewer, work)-per-6h via Redis SET NX; self-views
 * (author/contributors) and within-window repeats are not stored (the caller
 * maps `counted:false` → 204). `is_recruiter` is captured AT VIEW TIME.
 */
@Injectable()
export class WorkEngagementService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
  ) {}

  async recordView(
    viewerId: string,
    postId: string,
    dto: RecordViewDto,
  ): Promise<{ counted: boolean; viewCount?: number }> {
    const { authorId } = await loadVisibleWorkOr404(this.prisma, viewerId, postId);

    // Self-views (author/contributors) never count.
    if (await isAuthorOrContributor(this.prisma, postId, authorId, viewerId)) {
      return { counted: false };
    }

    // One counted view per (viewer, work) per 6h.
    const dedupeKey = `workview:${postId}:${viewerId}`;
    const isNew = await this.redis.set(dedupeKey, '1', 'EX', WORK_VIEW_DEDUPE_SECONDS, 'NX');
    if (isNew !== 'OK') return { counted: false };

    const isRecruiter = await this.isRecruiter(viewerId);

    // Insert the raw view + increment the denorm in ONE tx (the documented
    // in-path counter exception; nightly reconcile = COUNT(*) of work_views).
    const viewCount = await this.prisma.$transaction(async (tx) => {
      await tx.workView.create({
        data: {
          id: generateId(),
          postId,
          viewerId,
          isRecruiter,
          dwellSeconds: dto.dwellSeconds ?? null,
          source: dto.source,
          communityId: dto.communityId ?? null,
        },
      });
      const [row] = await tx.$queryRaw<{ view_count: number }[]>`
        UPDATE "portfolios" SET "view_count" = "view_count" + 1
        WHERE "post_id" = ${postId}::uuid
        RETURNING "view_count"`;
      return row?.view_count ?? 0;
    });

    return { counted: true, viewCount };
  }

  async recordLinkClick(
    clickerId: string,
    postId: string,
    dto: RecordLinkClickDto,
  ): Promise<{ counted: boolean }> {
    const { authorId } = await loadVisibleWorkOr404(this.prisma, clickerId, postId);
    if (await isAuthorOrContributor(this.prisma, postId, authorId, clickerId)) {
      return { counted: false };
    }
    // No dedupe — repeat clicks on a link are meaningful signal.
    await this.prisma.workLinkClick.create({
      data: { id: generateId(), postId, clickerId, linkType: dto.linkType },
    });
    return { counted: true };
  }

  /** Recruiter = admin|moderator in any live company (Stage-8 company_members; §0). */
  private async isRecruiter(userId: string): Promise<boolean> {
    const [row] = await this.prisma.$queryRaw<{ is_recruiter: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM company_members cm
        JOIN companies c ON c.id = cm.company_id
        WHERE cm.user_id = ${userId}::uuid
          AND cm.role IN ('admin', 'moderator')
          AND c.deleted_at IS NULL
      ) AS is_recruiter`;
    return !!row?.is_recruiter;
  }
}
