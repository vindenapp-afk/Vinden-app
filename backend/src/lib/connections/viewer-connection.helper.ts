import { Prisma } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';

/**
 * The one place the "what is the viewer's edge to this author?" projection is
 * defined. Feed cards need it so the client can hide the connect (+) affordance
 * on authors the viewer already has an edge with — a second request on any
 * existing row is a 409 (`ConnectionsService.requestConnection`), so a visible
 * + button there is a guaranteed error.
 *
 * `user_connections` stores ONE row per pair with no canonical direction, so
 * every lookup here is bidirectional — same predicate the profile read and the
 * visibility helper use.
 */

/** 'self' is derived (author === viewer); the rest mirror the ConnectionState enum. */
export type ViewerConnectionState = 'self' | 'none' | 'pending' | 'accepted' | 'blocked';

/**
 * Scalar-subquery select-list fragment. `authorIdCol` is the raw column
 * expression for the post's author (e.g. `Prisma.raw('p.author_id')`).
 * Returns NULL when no edge exists — `resolveViewerConnectionState` maps that
 * to 'none'.
 */
export const viewerConnectionStateSelect = (viewerId: string, authorIdCol: Prisma.Sql) =>
  Prisma.sql`(
    SELECT uc.state::text FROM user_connections uc
    WHERE (uc.user_id = ${viewerId}::uuid AND uc.connection_id = ${authorIdCol})
       OR (uc.user_id = ${authorIdCol} AND uc.connection_id = ${viewerId}::uuid)
    LIMIT 1
  ) AS viewer_connection_state`;

/** Row shape produced by `viewerConnectionStateSelect`. */
export interface ViewerConnectionRow {
  viewer_connection_state: string | null;
}

/** Raw state (or NULL) → the card DTO value, with the self case folded in. */
export function resolveViewerConnectionState(
  viewerId: string,
  authorId: string,
  rawState: string | null | undefined,
): ViewerConnectionState {
  if (authorId === viewerId) return 'self';
  return (rawState as ViewerConnectionState | null | undefined) ?? 'none';
}

/** Single-post variant (content read path) — same predicate, one round trip. */
export async function loadViewerConnectionState(
  prisma: PrismaService,
  viewerId: string,
  authorId: string,
): Promise<ViewerConnectionState> {
  if (authorId === viewerId) return 'self';
  const rows = await prisma.$queryRaw<{ state: string }[]>`
    SELECT state::text AS state FROM user_connections
    WHERE (user_id = ${viewerId}::uuid AND connection_id = ${authorId}::uuid)
       OR (user_id = ${authorId}::uuid AND connection_id = ${viewerId}::uuid)
    LIMIT 1`;
  return resolveViewerConnectionState(viewerId, authorId, rows[0]?.state ?? null);
}
