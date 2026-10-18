import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { DomainException } from '../../common/exceptions/domain.exception';
import { assertCanPostInCommunity, getActiveCommunityRole } from '../../lib/community/membership';
import { ShareWorkDto } from './schemas/share.schema';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_LISTED_SHARES = 200;

type ShareStatus = 'shared' | 'already_shared' | 'forbidden' | 'not_found';

/**
 * Stage 9 (WS5) — community sharing via share-rows (one work post surfaced
 * everywhere; no card-post projections). Owner-only, membership-gated,
 * per-community results (non-atomic — the Stage-8 share pattern). Only
 * `everyone`-visibility works are shareable (a connections-only work leaking to
 * non-connection members would break the visibility model — C#10).
 */
@Injectable()
export class SharesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  async share(userId: string, postId: string, dto: ShareWorkDto) {
    const post = await this.requireShareableOwnedWork(userId, postId);

    const results: { communityId: string; status: ShareStatus }[] = [];
    for (const communityId of dedupe(dto.communityIds)) {
      results.push({ communityId, status: await this.shareToOne(userId, post.id, communityId) });
    }
    return { results };
  }

  async unshare(userId: string, postId: string, communityId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      select: { authorId: true },
    });
    // Idempotent: nothing to remove from a missing/deleted work.
    if (!post) return { removed: false };

    if (post.authorId !== userId) {
      // Community admins/moderators may curate their feed by unsharing.
      const role = await getActiveCommunityRole(this.prisma, communityId, userId);
      if (role !== 'admin' && role !== 'moderator') {
        throw new ForbiddenException('Only the owner or a community moderator can unshare');
      }
    }

    const deleted = await this.prisma.workCommunityShare.deleteMany({
      where: { postId, communityId },
    });
    return { removed: deleted.count > 0 };
  }

  async listShares(userId: string, postId: string) {
    await this.requireOwnedWork(userId, postId);
    const shares = await this.prisma.workCommunityShare.findMany({
      where: { postId },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_SHARES,
      include: { community: { select: { id: true, name: true } } },
    });
    return {
      shares: shares.map((s) => ({
        communityId: s.communityId,
        communityName: s.community?.name ?? null,
        sharedAt: s.createdAt,
      })),
    };
  }

  // ---- Helpers ------------------------------------------------------------

  private async shareToOne(
    userId: string,
    postId: string,
    communityId: string,
  ): Promise<ShareStatus> {
    try {
      await assertCanPostInCommunity(this.prisma, communityId, userId);
    } catch (err) {
      if (err instanceof NotFoundException) return 'not_found';
      if (err instanceof ForbiddenException) return 'forbidden';
      throw err;
    }

    try {
      await this.prisma.workCommunityShare.create({
        data: { postId, communityId, sharedBy: userId },
      });
    } catch (err) {
      if (isUniqueViolation(err)) return 'already_shared';
      throw err;
    }

    await this.dispatcher.emit(
      createDomainEvent('work.shared_to_community', 'post', postId, userId, { communityId }),
    );
    return 'shared';
  }

  private async requireShareableOwnedWork(userId: string, postId: string) {
    const post = await this.requireOwnedWork(userId, postId);
    if (post.visibility !== 'everyone') {
      throw new DomainException(
        'work_not_shareable',
        'Only public (everyone-visible) works can be shared to a community',
        422,
      );
    }
    return post;
  }

  private async requireOwnedWork(userId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'work', deletedAt: null },
      select: { id: true, authorId: true, visibility: true, status: true },
    });
    if (!post) throw new NotFoundException('Work not found');
    if (post.authorId !== userId) {
      throw new ForbiddenException('You can only share your own work');
    }
    // Vinden V1: sharing pushes a work into other people's feeds, so it needs
    // the same gate as any other public surface — and the owner deserves the
    // real reason rather than a 404 on their own work.
    if (post.status !== 'published') {
      throw new DomainException(
        'work_not_published',
        'This work is not published yet — it goes live once verification passes',
        422,
      );
    }
    return post;
  }
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
