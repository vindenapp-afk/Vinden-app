import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import {
  ownVisibleStatusPredicate,
  postVisibilityPredicate,
} from '../../domain/content/visibility';

/**
 * Stage 9 — loads a work post that is live, non-deleted, and VISIBLE to the
 * viewer (blocks/mutes/suspension/only-me visibility via the shared
 * predicate). Any failure collapses to 404 (never reveal existence of an
 * invisible work). Returns the author id (needed for own-work / self-view gates).
 *
 * Vinden V1: "live" means `published`, which a work only reaches by passing
 * verification. Its author additionally reaches it while it sits in
 * `pending_verification` — that is how they read their own report, analytics
 * and Work-tab entry before the world can see any of it.
 */
export async function loadVisibleWorkOr404(
  prisma: PrismaService,
  viewerId: string,
  postId: string,
): Promise<{ authorId: string; status: string }> {
  const rows = await prisma.$queryRaw<{ author_id: string; status: string }[]>`
    SELECT p.author_id, p.status::text AS status
    FROM posts p
    WHERE p.id = ${postId}::uuid
      AND p.post_type = 'work'
      AND ${ownVisibleStatusPredicate(viewerId, Prisma.raw('p.author_id'), Prisma.raw('p.status'))}
      AND p.deleted_at IS NULL
      AND ${postVisibilityPredicate(
        viewerId,
        Prisma.raw('p.author_id'),
        Prisma.raw('p.visibility'),
        Prisma.raw('p.community_id'),
      )}
    LIMIT 1`;
  if (!rows[0]) throw new NotFoundException('Work not found');
  return { authorId: rows[0].author_id, status: rows[0].status };
}

/** The author and any portfolio contributor may not vouch / are self-views. */
export async function isAuthorOrContributor(
  prisma: PrismaService,
  postId: string,
  authorId: string,
  userId: string,
): Promise<boolean> {
  if (userId === authorId) return true;
  const contributor = await prisma.portfolioContributor.findUnique({
    where: { portfolioId_userId: { portfolioId: postId, userId } },
    select: { userId: true },
  });
  return !!contributor;
}
