import { Prisma } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';

/**
 * Profile privacy audiences (Settings → Privacy & Visibility).
 *
 *   postsVisibility      everyone | communities | connections
 *   communityVisibility  everyone | communities | connections | no_one
 *
 * Meaning of each level, for a viewer V looking at an owner A:
 *   everyone     → anyone
 *   communities  → V is an accepted connection of A, OR V and A are both ACTIVE
 *                  members of at least one community
 *   connections  → V is an accepted connection of A
 *   no_one       → only A
 * The owner always passes. Blocks are handled by the callers' existing paths
 * (post visibility predicate, profile 404).
 *
 * Scope of enforcement today: a user's posts on their profile, the same posts in
 * search, and their activity timeline. Home/community feeds and direct reads by
 * post id are governed by each post's own `visibility` and are unchanged — see
 * docs/DECISIONS.md, open decision "Privacy audience on feeds".
 */
export type Audience = 'everyone' | 'communities' | 'connections' | 'no_one';

const connectedSql = (viewer: Prisma.Sql, owner: Prisma.Sql) => Prisma.sql`EXISTS (
  SELECT 1 FROM user_connections uc
  WHERE uc.state = 'accepted'
    AND ((uc.user_id = ${viewer} AND uc.connection_id = ${owner})
      OR (uc.user_id = ${owner} AND uc.connection_id = ${viewer}))
)`;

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
        AND (
          (ps.posts_visibility::text IN ('connections', 'communities')
            AND ${connectedSql(viewer, authorCol)})
          OR (ps.posts_visibility::text = 'communities'
            AND ${sharesCommunitySql(viewer, authorCol)})
        )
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
  const rows = await prisma.$queryRaw<{ connected: boolean; shared: boolean }[]>`
    SELECT ${connectedSql(viewer, owner)} AS connected,
           ${level === 'communities' ? sharesCommunitySql(viewer, owner) : Prisma.sql`false`} AS shared`;
  const r = rows[0];
  return !!r && (r.connected || r.shared);
}
