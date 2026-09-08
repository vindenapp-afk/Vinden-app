import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { postVisibilityPredicate } from '../../lib/content/visibility';
import { scoreWork } from '../../lib/work-feed/scoring';
import { buildWorkMeta, loadWorkMetaParts, WorkMeta } from '../../lib/work-card/work-card.helper';
import { WorkFeedQueryDto } from './schemas/work-feed.schema';

const POOL_SIZE = 500;
const DIVERSIFY_WINDOW = 20;
const MAX_PER_AUTHOR_IN_WINDOW = 3;

type Scope = 'discover' | 'following' | 'communities';

interface PoolRow {
  id: string;
  author_id: string;
  created_at: Date;
  comment_count: number;
  vouch_count: number;
  view_count: number;
  link_clicks: number;
  is_connection: boolean;
  shared_community: boolean;
}

interface KeysetRow {
  id: string;
  author_id: string;
  created_at: Date;
  vouch_count: number;
}

/**
 * Stage 9 (WS7) — the ranked work feed. Scopes (discover / following /
 * communities) × sorts (recommended / newest / most_vouched). `newest` and
 * `most_vouched` are deterministic SQL keysets; `recommended` ranks a bounded
 * 500-row pool with the pure-TS scorer + a diversification pass, paginated by a
 * `{t0, offset}` cursor. Empty following/communities scopes fall back to
 * discover with `fallback: true` (cold start).
 */
@Injectable()
export class WorkFeedService {
  constructor(private readonly prisma: PrismaService) {}

  async feed(viewerId: string, query: WorkFeedQueryDto) {
    let result = await this.runScope(viewerId, query.scope, query);
    // Cold start: an empty following/communities first page falls back to discover.
    if (query.scope !== 'discover' && !query.cursor && result.items.length === 0) {
      result = await this.runScope(viewerId, 'discover', query);
      return { ...result, fallback: true };
    }
    return result;
  }

  private runScope(viewerId: string, scope: Scope, query: WorkFeedQueryDto) {
    if (query.sort === 'newest' || query.sort === 'most_vouched') {
      return this.keysetFeed(viewerId, scope, query);
    }
    return this.recommendedFeed(viewerId, scope, query);
  }

  // ---- recommended: bounded pool + TS scorer + diversify ------------------

  private async recommendedFeed(viewerId: string, scope: Scope, query: WorkFeedQueryDto) {
    const cursor = decodeRecommendedCursor(query.cursor);
    const t0 = cursor ? cursor.t0 : new Date();
    const offset = cursor ? cursor.offset : 0;

    const pool = await this.prisma.$queryRaw<PoolRow[]>`
      SELECT p.id, p.author_id, p.created_at, p.comment_count,
             pf.vouch_count, pf.view_count,
             COALESCE((SELECT COUNT(*) FROM work_link_clicks lc WHERE lc.post_id = p.id), 0)::int
               AS link_clicks,
             ${this.connectionExpr(viewerId)} AS is_connection,
             ${this.sharedCommunityExpr(viewerId)} AS shared_community
      FROM posts p
      JOIN portfolios pf ON pf.post_id = p.id
      WHERE ${this.baseScopeWhere(viewerId, scope)}
        AND p.created_at <= ${t0}::timestamptz
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${POOL_SIZE}`;

    if (pool.length === 0) return { items: [], nextCursor: undefined, isEmpty: true };

    const viewerSkills = await this.viewerSkillSet(viewerId);
    const workSkills = await this.skillsByPost(pool.map((r) => r.id));

    const scored = pool
      .map((r) => ({
        row: r,
        score: scoreWork({
          vouchCount: r.vouch_count,
          commentCount: r.comment_count,
          viewCount: r.view_count,
          linkClicks: r.link_clicks,
          createdAt: r.created_at,
          anchor: t0,
          isConnection: r.is_connection,
          sharedCommunity: r.shared_community,
          skillOverlap: overlap(viewerSkills, workSkills[r.id]),
        }),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.row.created_at.getTime() - a.row.created_at.getTime() ||
          (a.row.id < b.row.id ? 1 : -1),
      );

    const ranked = diversify(scored.map((s) => s.row));
    const pageRows = ranked.slice(offset, offset + query.limit);
    const hasMore = ranked.length > offset + query.limit;

    const items = await this.hydrate(
      viewerId,
      pageRows.map((r) => r.id),
    );
    const nextCursor = hasMore ? encodeRecommendedCursor(t0, offset + query.limit) : undefined;
    return { items, nextCursor, isEmpty: items.length === 0 };
  }

  // ---- newest / most_vouched: SQL keysets ---------------------------------

  private async keysetFeed(viewerId: string, scope: Scope, query: WorkFeedQueryDto) {
    const mostVouched = query.sort === 'most_vouched';
    const cursor = decodeKeysetCursor(query.cursor, mostVouched);

    const keyset = cursor
      ? mostVouched
        ? Prisma.sql`AND (pf.vouch_count, p.created_at, p.id) < (${cursor.vouchCount}, ${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
        : Prisma.sql`AND (p.created_at, p.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const orderBy = mostVouched
      ? Prisma.sql`ORDER BY pf.vouch_count DESC, p.created_at DESC, p.id DESC`
      : Prisma.sql`ORDER BY p.created_at DESC, p.id DESC`;

    const rows = await this.prisma.$queryRaw<KeysetRow[]>`
      SELECT p.id, p.author_id, p.created_at, pf.vouch_count
      FROM posts p
      JOIN portfolios pf ON pf.post_id = p.id
      WHERE ${this.baseScopeWhere(viewerId, scope)}
        ${keyset}
      ${orderBy}
      LIMIT ${query.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > query.limit) {
      const last = rows[query.limit - 1];
      nextCursor = mostVouched
        ? encodeKeysetCursor(last.created_at, last.id, last.vouch_count)
        : encodeKeysetCursor(last.created_at, last.id);
      rows.length = query.limit;
    }

    const items = await this.hydrate(
      viewerId,
      rows.map((r) => r.id),
    );
    return { items, nextCursor, isEmpty: items.length === 0 };
  }

  // ---- shared SQL fragments ----------------------------------------------

  /** Base predicate: published, non-deleted work, not the viewer's own, visible. */
  private baseScopeWhere(viewerId: string, scope: Scope): Prisma.Sql {
    const visibility = postVisibilityPredicate(
      viewerId,
      Prisma.raw('p.author_id'),
      Prisma.raw('p.visibility'),
      Prisma.raw('p.community_id'),
    );
    const base = Prisma.sql`
      p.post_type = 'work' AND p.status = 'published' AND p.deleted_at IS NULL
      AND p.author_id <> ${viewerId}::uuid
      AND ${visibility}`;
    if (scope === 'following') {
      return Prisma.sql`${base} AND ${this.connectionExpr(viewerId)}`;
    }
    if (scope === 'communities') {
      return Prisma.sql`${base} AND ${this.sharedCommunityExpr(viewerId)}`;
    }
    return base;
  }

  private connectionExpr(viewerId: string): Prisma.Sql {
    return Prisma.sql`EXISTS (
      SELECT 1 FROM user_connections uc
      WHERE uc.state = 'accepted'
        AND ((uc.user_id = ${viewerId}::uuid AND uc.connection_id = p.author_id)
          OR (uc.user_id = p.author_id AND uc.connection_id = ${viewerId}::uuid))
    )`;
  }

  /** Work is posted in — or shared to — one of the viewer's active communities. */
  private sharedCommunityExpr(viewerId: string): Prisma.Sql {
    return Prisma.sql`(
      p.community_id IN (
        SELECT cm.community_id FROM community_members cm
        WHERE cm.user_id = ${viewerId}::uuid AND cm.status = 'active'
      )
      OR EXISTS (
        SELECT 1 FROM work_community_shares wcs
        JOIN community_members cm2 ON cm2.community_id = wcs.community_id
          AND cm2.user_id = ${viewerId}::uuid AND cm2.status = 'active'
        WHERE wcs.post_id = p.id
      )
    )`;
  }

  private async viewerSkillSet(viewerId: string): Promise<Set<string>> {
    const rows = await this.prisma.userSkill.findMany({
      where: { userId: viewerId },
      select: { skill: true },
    });
    return new Set(rows.map((r) => r.skill.toLowerCase()));
  }

  private async skillsByPost(postIds: string[]): Promise<Record<string, string[]>> {
    const out: Record<string, string[]> = {};
    if (postIds.length === 0) return out;
    const rows = await this.prisma.workSkill.findMany({
      where: { postId: { in: postIds } },
      select: { postId: true, skill: true },
    });
    for (const r of rows) (out[r.postId] ??= []).push(r.skill);
    return out;
  }

  /** Fetch + hydrate work cards for an ordered list of post ids (preserves order). */
  private async hydrate(viewerId: string, postIds: string[]) {
    if (postIds.length === 0) return [];
    const posts = await this.prisma.post.findMany({
      where: { id: { in: postIds } },
      select: {
        id: true,
        createdAt: true,
        editedAt: true,
        visibility: true,
        communityId: true,
        commentCount: true,
        author: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            headline: true,
            isVerified: true,
          },
        },
        portfolio: {
          select: {
            title: true,
            shortDescription: true,
            workType: true,
            coverMediaId: true,
            vouchCount: true,
            viewCount: true,
          },
        },
      },
    });
    const byId = new Map(posts.map((p) => [p.id, p]));
    const metaParts = await loadWorkMetaParts(this.prisma, viewerId, postIds);

    return postIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p && !!p.portfolio)
      .map((p) => {
        const pf = p.portfolio!;
        const workMeta: WorkMeta = buildWorkMeta(metaParts[p.id], pf.vouchCount, pf.viewCount);
        return {
          id: p.id,
          postType: 'work' as const,
          author: p.author,
          title: pf.title,
          summary: pf.shortDescription,
          workType: pf.workType,
          coverMediaId: pf.coverMediaId,
          visibility: p.visibility,
          communityId: p.communityId,
          // Work cards surface vouches, not likes (the like fields are dropped).
          workMeta,
          counts: { comment: p.commentCount },
          createdAt: p.createdAt,
          editedAt: p.editedAt,
        };
      });
  }
}

// ---- diversification -------------------------------------------------------

/** Max 3 works per author within the top 20; excess demoted after, order kept. */
function diversify(rows: PoolRow[]): PoolRow[] {
  const kept: PoolRow[] = [];
  const demoted: PoolRow[] = [];
  const perAuthor: Record<string, number> = {};
  for (const row of rows) {
    if (
      kept.length < DIVERSIFY_WINDOW &&
      (perAuthor[row.author_id] ?? 0) >= MAX_PER_AUTHOR_IN_WINDOW
    ) {
      demoted.push(row);
      continue;
    }
    kept.push(row);
    perAuthor[row.author_id] = (perAuthor[row.author_id] ?? 0) + 1;
  }
  return [...kept, ...demoted];
}

function overlap(viewerSkills: Set<string>, workSkills: string[] | undefined): number {
  if (!workSkills || viewerSkills.size === 0) return 0;
  let n = 0;
  for (const s of workSkills) if (viewerSkills.has(s.toLowerCase())) n++;
  return n;
}

// ---- cursors ---------------------------------------------------------------

function encodeRecommendedCursor(t0: Date, offset: number): string {
  return Buffer.from(JSON.stringify({ t: t0.toISOString(), o: offset })).toString('base64url');
}

function decodeRecommendedCursor(raw: string | undefined): { t0: Date; offset: number } | null {
  if (!raw) return null;
  try {
    const { t, o } = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const t0 = new Date(t);
    if (isNaN(t0.getTime()) || typeof o !== 'number' || o < 0) throw new Error('bad');
    return { t0, offset: o };
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

function encodeKeysetCursor(createdAt: Date, id: string, vouchCount?: number): string {
  const parts =
    vouchCount === undefined
      ? [createdAt.toISOString(), id]
      : [String(vouchCount), createdAt.toISOString(), id];
  return Buffer.from(parts.join('|')).toString('base64url');
}

function decodeKeysetCursor(
  raw: string | undefined,
  mostVouched: boolean,
): { createdAt: Date; id: string; vouchCount: number } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  if (mostVouched) {
    if (decoded.length !== 3) throw new BadRequestException('Invalid cursor');
    const [vc, ts, id] = decoded;
    const createdAt = new Date(ts);
    if (isNaN(createdAt.getTime()) || !id) throw new BadRequestException('Invalid cursor');
    return { createdAt, id, vouchCount: Number(vc) };
  }
  if (decoded.length !== 2) throw new BadRequestException('Invalid cursor');
  const [ts, id] = decoded;
  const createdAt = new Date(ts);
  if (isNaN(createdAt.getTime()) || !id) throw new BadRequestException('Invalid cursor');
  return { createdAt, id, vouchCount: 0 };
}
