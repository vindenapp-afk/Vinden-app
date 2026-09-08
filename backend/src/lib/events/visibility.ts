import { Prisma } from '@prisma/client';

/**
 * Stage 6 — shared event helpers. Kept in `lib/` (not the events module) so
 * feed, content single-post read, and search can derive event state and
 * visibility without importing EventsModule (module-boundary rule; mirrors
 * `lib/content/visibility.ts`).
 */

export type EffectiveEventStatus = 'draft' | 'upcoming' | 'live' | 'past' | 'cancelled';

interface EventTimes {
  status: string; // stored status enum
  startAt: Date;
  endAt: Date;
}

/**
 * WS5.3 — reads NEVER trust the materialized `status` column. `cancelled`/`draft`
 * are verbatim (terminal / pre-publish); every other state is derived from the
 * clock so a late/lost lifecycle job can't surface a stale value:
 *   - `past`     when end_at ≤ now
 *   - `live`     when start_at ≤ now < end_at
 *   - `upcoming` otherwise
 */
export function effectiveStatus(event: EventTimes, now: Date = new Date()): EffectiveEventStatus {
  if (event.status === 'cancelled') return 'cancelled';
  if (event.status === 'draft') return 'draft';
  const t = now.getTime();
  if (event.endAt.getTime() <= t) return 'past';
  if (event.startAt.getTime() <= t) return 'live';
  return 'upcoming';
}

/** `full` is never stored — always derived (arch §13.3, §0). */
export function isFull(capacity: number | null | undefined, attendeeCount: number): boolean {
  return capacity != null && attendeeCount >= capacity;
}

/**
 * WS6.1 — composable SQL visibility predicate (raw, like `postVisibilityPredicate`).
 * An event is visible to viewer V when:
 *   - it is not soft-deleted, AND
 *   - it is not a draft (unless V is the creator), AND
 *   - it is standalone (community_id IS NULL) OR its community is live AND
 *     (public OR V is an active member).
 *
 * Column args are trusted SQL identifier fragments supplied by the caller
 * (e.g. `Prisma.raw('e.creator_id')`), never user input. Cancelled events stay
 * *visible* (they render "Cancelled"); discover excludes them via the chip
 * time-predicates, not here.
 */
export function eventVisibilityPredicate(
  viewerId: string,
  creatorCol: Prisma.Sql,
  statusCol: Prisma.Sql,
  communityCol: Prisma.Sql,
  deletedAtCol: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`(
    ${deletedAtCol} IS NULL
    AND (${statusCol} <> 'draft' OR ${creatorCol} = ${viewerId}::uuid)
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
    )
  )`;
}
