import { Prisma } from '@prisma/client';

/**
 * Shared post-visibility predicate (arch §4.6), reused by the home feed (WS6),
 * single-post read (WS3.4), and search (WS8.2). Kept in `lib/` — not inside a
 * module — so content, feed, and search can all depend on it without a module
 * import cycle.
 *
 * A post authored by A is visible to viewer V when:
 *   - visibility = 'everyone', OR
 *   - A = V (own posts always visible, any scope incl. only_me), OR
 *   - visibility = 'connections' AND V is an accepted connection of A
 * …and is hidden when:
 *   - V and A have a `blocked` edge in either direction, OR
 *   - V has muted A (post_author_mutes), OR
 *   - A's account is suspended.
 *
 * `authorCol` / `visCol` are trusted SQL identifier fragments supplied by the
 * calling query (e.g. `Prisma.raw('p.author_id')`), never user input. Callers
 * are responsible for the `status='published'` / `deleted_at IS NULL` filters.
 */
/**
 * Vinden V1 — publish-state predicate for read paths that must ALSO show the
 * author their own not-yet-verified works.
 *
 * A work the author submitted sits in `pending_verification` until the
 * verification report clears the confidence threshold; only then does
 * VerificationWorker flip it to `published`. Public surfaces (home feed, work
 * feed, community feed, search, shares, job matching) keep their plain
 * `status = 'published'` filter — this helper is only for the author-facing
 * reads (their Work tab, their own work detail, the verification report).
 *
 * Drafts and scheduled posts stay excluded either way: those are pre-submission
 * states, not "awaiting the gate".
 */
export function ownVisibleStatusPredicate(
  viewerId: string,
  authorCol: Prisma.Sql,
  statusCol: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`(
    ${statusCol} = 'published'
    OR (${statusCol} = 'pending_verification' AND ${authorCol} = ${viewerId}::uuid)
  )`;
}

export function postVisibilityPredicate(
  viewerId: string,
  authorCol: Prisma.Sql,
  visCol: Prisma.Sql,
  communityCol: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`(
    ${visCol} = 'everyone'
    OR ${authorCol} = ${viewerId}::uuid
    OR (${visCol} = 'connections' AND EXISTS (
      SELECT 1 FROM user_connections uc
      WHERE uc.state = 'accepted'
        AND ((uc.user_id = ${viewerId}::uuid AND uc.connection_id = ${authorCol})
          OR (uc.user_id = ${authorCol} AND uc.connection_id = ${viewerId}::uuid))
    ))
  )
  AND NOT EXISTS (
    SELECT 1 FROM user_connections b
    WHERE b.state = 'blocked'
      AND ((b.user_id = ${viewerId}::uuid AND b.connection_id = ${authorCol})
        OR (b.user_id = ${authorCol} AND b.connection_id = ${viewerId}::uuid))
  )
  AND NOT EXISTS (
    SELECT 1 FROM post_author_mutes m
    WHERE m.muter_id = ${viewerId}::uuid AND m.muted_author_id = ${authorCol}
  )
  AND NOT EXISTS (
    SELECT 1 FROM users au
    WHERE au.id = ${authorCol} AND au.account_status = 'suspended'
  )
  -- Stage 5: community-scoped posts are visible only when the community is
  -- live AND (public OR the viewer is an active member). Applies retroactively
  -- when an admin flips a community public→private. Non-community posts pass.
  AND (
    ${communityCol} IS NULL
    OR EXISTS (
      SELECT 1 FROM communities c
      WHERE c.id = ${communityCol} AND c.deleted_at IS NULL
        AND (
          c.visibility = 'public'
          OR EXISTS (
            SELECT 1 FROM community_members cm
            WHERE cm.community_id = c.id
              AND cm.user_id = ${viewerId}::uuid
              AND cm.status = 'active'
          )
        )
    )
  )`;
}
