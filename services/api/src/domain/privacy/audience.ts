import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';

/**
 * Profile privacy audiences (Settings → Privacy & Visibility).
 *
 *   postsVisibility      everyone | communities
 *   communityVisibility  everyone | communities | no_one
 *
 * Meaning of each level, for a viewer V looking at an owner A:
 *   everyone     → anyone
 *   communities  → V and A are both ACTIVE members of at least one community
 *   no_one       → only A
 * The owner always passes. Blocks are handled by the callers' existing paths
 * (post visibility predicate, profile 404).
 */
export type Audience = 'everyone' | 'communities' | 'no_one';

const sharesCommunitySql = (viewer: Prisma.Sql, owner: Prisma.Sql) => Prisma.sql`EXISTS (
  SELECT 1
  FROM community_members mv
  JOIN community_members mo ON mo.community_id = mv.community_id
  WHERE mv.user_id = ${viewer} AND mv.status = 'active'
    AND mo.user_id = ${owner}  AND mo.status = 'active'
)`;

/**
 * SQL fragment: "the viewer is within the author's postsVisibility audience".
 * `authorCol` is a trusted identifier fragment (e.g. `Prisma.raw('p.author_id')`).
 * An author with no settings row is treated as `everyone`.
 */
export function postsAudiencePredicate(viewerId: string, authorCol: Prisma.Sql): Prisma.Sql {
  const viewer = Prisma.sql`${viewerId}::uuid`;
  return Prisma.sql`(
    ${authorCol} = ${viewer}
    OR NOT EXISTS (
      SELECT 1 FROM user_privacy_settings ps
      WHERE ps.user_id = ${authorCol} AND ps.posts_visibility::text <> 'everyone'
    )
    OR EXISTS (
      SELECT 1 FROM user_privacy_settings ps
      WHERE ps.user_id = ${authorCol}
        AND ps.posts_visibility::text = 'communities'
        AND ${sharesCommunitySql(viewer, authorCol)}
    )
  )`;
}

/** Does `viewerId` fall within `level` of `ownerId`? (single round trip) */
export async function viewerWithinAudience(
  prisma: Pick<PrismaService, '$queryRaw'>,
  ownerId: string,
  viewerId: string,
  level: Audience,
): Promise<boolean> {
  if (ownerId === viewerId || level === 'everyone') return true;
  if (level === 'no_one') return false;

  const owner = Prisma.sql`${ownerId}::uuid`;
  const viewer = Prisma.sql`${viewerId}::uuid`;
  const rows = await prisma.$queryRaw<{ shared: boolean }[]>`
    SELECT ${sharesCommunitySql(viewer, owner)} AS shared`;
  return !!rows[0]?.shared;
}
