import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { ContentService } from '../content';
import { StorageService } from '../../lib/storage/storage.service';
import { ownVisibleStatusPredicate, postVisibilityPredicate } from '../../lib/content/visibility';
import { postsAudiencePredicate } from '../../lib/privacy/audience';
import { EVENT_CARD_SELECT, mapEventCard, EventCardRow } from '../../lib/events/event-card.helper';
import { buildWorkMeta, loadWorkMetaParts } from '../../lib/work-card/work-card.helper';
import {
  resolveViewerConnectionState,
  viewerConnectionStateSelect,
  ViewerConnectionRow,
} from '../../lib/connections/viewer-connection.helper';
import { HomeFeedQueryDto } from './schemas/feed.schema';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface FeedRow extends EventCardRow, ViewerConnectionRow {
  id: string;
  author_id: string;
  post_type: string;
  content_text: string | null;
  publication: { kind: string; title: string; url: string; subtitle?: string; durationMinutes?: number } | null;
  // Vinden V1: 'published' everywhere except the author's own profile feed,
  // which also carries their 'pending_verification' works.
  status: string;
  visibility: string;
  community_id: string | null;
  location: string | null;
  like_count: number;
  comment_count: number;
  repost_count: number;
  share_count: number;
  save_count: number;
  created_at: Date;
  edited_at: Date | null;
  is_repost_of: string | null;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  headline: string | null;
  is_verified: boolean;
  blog_title: string | null;
  blog_description: string | null;
  work_title: string | null;
  work_description: string | null;
  // Stage 9 — works-only denorm counters (null for non-work rows via the LEFT JOIN)
  work_vouch_count: number | null;
  work_view_count: number | null;
  sort_ts: Date; // home: p.created_at; community: COALESCE(share.created_at, p.created_at)
  topic_match: boolean;
}

/**
 * Stage 3 / WS6 — home feed read model. Cursor pagination only (keyset on
 * created_at + id); ordering is recency-first (stable for keyset). Author
 * affinity + topic match are surfaced per card as explainable signals — richer
 * learned ranking is V2 (the event stream is the seam). No writes here.
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly storage: StorageService,
  ) {}

  async home(viewerId: string, query: HomeFeedQueryDto) {
    const { limit } = query;
    const cursor = this.decodeCursor(query.cursor);

    const visibility = postVisibilityPredicate(
      viewerId,
      Prisma.raw('p.author_id'),
      Prisma.raw('p.visibility'),
      Prisma.raw('p.community_id'),
    );
    const keyset = cursor
      ? Prisma.sql`AND (p.created_at, p.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<FeedRow[]>`
      SELECT
        p.id, p.author_id, p.post_type, p.content_text, p.publication, p.status::text AS status, p.visibility, p.community_id,
        p.location, p.like_count, p.comment_count, p.repost_count, p.share_count,
        p.save_count, p.created_at, p.edited_at, p.is_repost_of,
        u.username, u.first_name, u.last_name, u.avatar_url, u.headline, u.is_verified,
        bl.title AS blog_title, bl.description AS blog_description,
        pf.title AS work_title, pf.short_description AS work_description,
        pf.vouch_count AS work_vouch_count, pf.view_count AS work_view_count,
        p.created_at AS sort_ts,
        ${EVENT_CARD_SELECT},
        ${viewerConnectionStateSelect(viewerId, Prisma.raw('p.author_id'))},
        EXISTS (
          SELECT 1 FROM post_tags pt
          JOIN user_topics ut ON lower(ut.topic_name) = lower(pt.tag)
          WHERE pt.post_id = p.id AND ut.user_id = ${viewerId}::uuid
        ) AS topic_match
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN blogs bl ON bl.post_id = p.id
      LEFT JOIN portfolios pf ON pf.post_id = p.id
      LEFT JOIN events ev ON ev.post_id = p.id
      WHERE p.status = 'published' AND p.deleted_at IS NULL
        AND ${visibility}
        ${keyset}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${limit + 1}`;

    return this.buildPage(viewerId, rows, limit);
  }

  /**
   * Stage 10 — profile "posts" tab. Same read model + card DTO as home(), but
   * filtered to a single author's own published content (all post types: text,
   * media, article, work, event, job cards). Community-scoped posts are excluded
   * (`community_id IS NULL`) so a profile visitor can't enumerate which
   * communities the user posts in — a work shared to a community still shows
   * because the work post itself is personal (the share is a separate row). The
   * shared visibility predicate still applies, so a recruiter/peer sees only what
   * they're allowed to (connections-only posts hidden from non-connections,
   * blocks/mutes respected); the author viewing their own profile sees everything.
   *
   * Vinden V1: this is also the author's "My Work" list, so it is the one feed
   * that carries `pending_verification` works — for their author only, tagged
   * with `status` so the client can badge them as not-yet-public.
   */
  async userProfileFeed(viewerId: string, authorId: string, query: HomeFeedQueryDto) {
    const { limit } = query;
    const cursor = this.decodeCursor(query.cursor);

    const visibility = postVisibilityPredicate(
      viewerId,
      Prisma.raw('p.author_id'),
      Prisma.raw('p.visibility'),
      Prisma.raw('p.community_id'),
    );
    const keyset = cursor
      ? Prisma.sql`AND (p.created_at, p.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<FeedRow[]>`
      SELECT
        p.id, p.author_id, p.post_type, p.content_text, p.publication, p.status::text AS status, p.visibility, p.community_id,
        p.location, p.like_count, p.comment_count, p.repost_count, p.share_count,
        p.save_count, p.created_at, p.edited_at, p.is_repost_of,
        u.username, u.first_name, u.last_name, u.avatar_url, u.headline, u.is_verified,
        bl.title AS blog_title, bl.description AS blog_description,
        pf.title AS work_title, pf.short_description AS work_description,
        pf.vouch_count AS work_vouch_count, pf.view_count AS work_view_count,
        p.created_at AS sort_ts,
        ${EVENT_CARD_SELECT},
        ${viewerConnectionStateSelect(viewerId, Prisma.raw('p.author_id'))},
        false AS topic_match
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN blogs bl ON bl.post_id = p.id
      LEFT JOIN portfolios pf ON pf.post_id = p.id
      LEFT JOIN events ev ON ev.post_id = p.id
      WHERE ${ownVisibleStatusPredicate(viewerId, Prisma.raw('p.author_id'), Prisma.raw('p.status'))}
        AND p.deleted_at IS NULL
        AND p.author_id = ${authorId}::uuid
        AND p.community_id IS NULL
        AND ${visibility}
        -- the author's own "who can see my posts" setting (profile surface)
        AND ${postsAudiencePredicate(viewerId, Prisma.raw('p.author_id'))}
        ${keyset}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${limit + 1}`;

    return this.buildPage(viewerId, rows, limit);
  }

  /**
   * Stage 5 (WS6.3) — community feed. Same read model as home() but filtered to
   * one community, with the same visibility predicate (author-level blocks/mutes
   * still apply inside a community) and card DTO. The controller does the
   * private-membership gate before delegating here.
   */
  async communityFeed(viewerId: string, communityId: string, query: HomeFeedQueryDto) {
    const { limit } = query;
    const cursor = this.decodeCursor(query.cursor);

    const visibility = postVisibilityPredicate(
      viewerId,
      Prisma.raw('p.author_id'),
      Prisma.raw('p.visibility'),
      Prisma.raw('p.community_id'),
    );
    // Stage 9: a work shared into this community enters the feed at SHARE time,
    // not its publish date — so the sort key is COALESCE(share.created_at,
    // p.created_at). The keyset uses the same sort_ts (cursor shape unchanged).
    const keyset = cursor
      ? Prisma.sql`AND (COALESCE(wcs.created_at, p.created_at), p.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<FeedRow[]>`
      SELECT
        p.id, p.author_id, p.post_type, p.content_text, p.publication, p.status::text AS status, p.visibility, p.community_id,
        p.location, p.like_count, p.comment_count, p.repost_count, p.share_count,
        p.save_count, p.created_at, p.edited_at, p.is_repost_of,
        u.username, u.first_name, u.last_name, u.avatar_url, u.headline, u.is_verified,
        bl.title AS blog_title, bl.description AS blog_description,
        pf.title AS work_title, pf.short_description AS work_description,
        pf.vouch_count AS work_vouch_count, pf.view_count AS work_view_count,
        COALESCE(wcs.created_at, p.created_at) AS sort_ts,
        ${EVENT_CARD_SELECT},
        ${viewerConnectionStateSelect(viewerId, Prisma.raw('p.author_id'))},
        false AS topic_match
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN blogs bl ON bl.post_id = p.id
      LEFT JOIN portfolios pf ON pf.post_id = p.id
      LEFT JOIN events ev ON ev.post_id = p.id
      LEFT JOIN work_community_shares wcs
        ON wcs.post_id = p.id AND wcs.community_id = ${communityId}::uuid
      WHERE p.status = 'published' AND p.deleted_at IS NULL
        AND (p.community_id = ${communityId}::uuid OR wcs.post_id IS NOT NULL)
        AND ${visibility}
        ${keyset}
      ORDER BY COALESCE(wcs.created_at, p.created_at) DESC, p.id DESC
      LIMIT ${limit + 1}`;

    return this.buildPage(viewerId, rows, limit);
  }

  /** Shared row→card-DTO hydration for home + community feeds. */
  private async buildPage(viewerId: string, rows: FeedRow[], limit: number) {
    let nextCursor: string | undefined;
    if (rows.length > limit) {
      const last = rows[limit - 1];
      // Cursor rides the sort key (sort_ts): p.created_at on home, the
      // COALESCE(share.created_at, p.created_at) key on the community feed.
      nextCursor = this.encodeCursor(last.sort_ts, last.id);
      rows.length = limit;
    }

    const flags = await this.content.viewerFlags(
      viewerId,
      rows.map((r) => r.id),
    );
    const media = await this.mediaFor(rows.filter((r) => ['media', 'podcast', 'product'].includes(r.post_type)).map((r) => r.id));
    // Stage 9 — batch-load work-card metadata for the page's work rows.
    const workMetaParts = await loadWorkMetaParts(
      this.prisma,
      viewerId,
      rows.filter((r) => r.post_type === 'work').map((r) => r.id),
    );

    const items = rows.map((r) => {
      const isWork = r.post_type === 'work';
      // The viewer's edge to the author: drives whether the client offers the
      // connect (+) affordance at all. 'accepted' is also the fromConnection
      // ranking signal, so both come off the one subquery.
      const connectionState = resolveViewerConnectionState(
        viewerId,
        r.author_id,
        r.viewer_connection_state,
      );
      // Work cards surface vouches, not likes: drop like_count from counts and
      // myReaction from the viewer flags; save/repost still apply to works.
      const f = flags[r.id];
      const flagsForCard = isWork ? { isSaved: f.isSaved, isReposted: f.isReposted } : f;
      const counts = isWork
        ? {
            comment: r.comment_count,
            repost: r.repost_count,
            share: r.share_count,
            save: r.save_count,
          }
        : {
            like: r.like_count,
            comment: r.comment_count,
            repost: r.repost_count,
            share: r.share_count,
            save: r.save_count,
          };

      return {
        id: r.id,
        postType: r.post_type,
        author: {
          id: r.author_id,
          username: r.username,
          firstName: r.first_name,
          lastName: r.last_name,
          avatarUrl: r.avatar_url,
          headline: r.headline,
          isVerified: r.is_verified,
        },
        contentText: r.content_text,
        publication: r.publication ?? null,
        // Always 'published' except on the author's own profile feed, where a
        // work awaiting verification comes back as 'pending_verification'.
        status: r.status,
        title: r.blog_title ?? r.work_title ?? r.publication?.title ?? null,
        summary: r.blog_description ?? r.work_description ?? r.publication?.subtitle ?? null,
        visibility: r.visibility,
        communityId: r.community_id,
        location: r.location,
        isRepostOf: r.is_repost_of,
        media: media[r.id] ?? [],
        event: mapEventCard(r), // non-null iff post_type='event'
        // non-null iff post_type='work' (skills/intents/vouchCount/viewCount/myVouchedSkills)
        workMeta: isWork
          ? buildWorkMeta(workMetaParts[r.id], r.work_vouch_count ?? 0, r.work_view_count ?? 0)
          : undefined,
        counts,
        connectionState,
        signals: { fromConnection: connectionState === 'accepted', topicMatch: r.topic_match },
        createdAt: r.created_at,
        editedAt: r.edited_at,
        ...flagsForCard,
      };
    });

    return { items, nextCursor, isEmpty: items.length === 0 };
  }

  private async mediaFor(
    postIds: string[],
  ): Promise<Record<string, { mediaId: string; ordinal: number; url: string | null }[]>> {
    const out: Record<string, { mediaId: string; ordinal: number; url: string | null }[]> = {};
    if (postIds.length === 0) return out;
    const rows = await this.prisma.postMedia.findMany({
      where: { postId: { in: postIds } },
      orderBy: { ordinal: 'asc' },
      select: { postId: true, mediaId: true, ordinal: true },
    });
    // post_media has no FK relation to media_assets (mediaId is a bare column),
    // so resolve the display url in a second batched lookup (never N+1).
    const urlById = await this.mediaUrls(rows.map((r) => r.mediaId));
    for (const m of rows) {
      (out[m.postId] ??= []).push({
        mediaId: m.mediaId,
        ordinal: m.ordinal,
        url: urlById.get(m.mediaId) ?? null,
      });
    }
    return out;
  }

  private async mediaUrls(mediaIds: string[]): Promise<Map<string, string | null>> {
    if (mediaIds.length === 0) return new Map();
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true, storageKey: true },
    });
    // Derive from storage_key rather than trusting the stored cdn_url: that
    // column is frozen at presign time, so it rots whenever the origin host
    // changes — in local dev the MinIO endpoint is the machine's DHCP LAN IP,
    // so every asset uploaded under a previous lease points at an address that
    // no longer answers and the image silently fails to load. getCdnUrl() reads
    // current config, and in production (CLOUDFRONT_DOMAIN set) it reproduces
    // the stored URL exactly.
    return new Map(assets.map((a) => [a.id, this.storage.getCdnUrl(a.storageKey)]));
  }

  private encodeCursor(createdAt: Date, id: string): string {
    return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
  }

  private decodeCursor(raw: string | undefined): { createdAt: string; id: string } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep === -1) throw new BadRequestException('Invalid cursor');
    const createdAt = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    // Both halves are cast in SQL (::timestamptz, ::uuid); a malformed value
    // must be a 400 here, not a database error (an invalid timestamp is not one
    // of the malformed-input codes the exception filter maps).
    if (!createdAt || Number.isNaN(Date.parse(createdAt)) || !UUID.test(id)) {
      throw new BadRequestException('Invalid cursor');
    }
    return { createdAt, id };
  }
}
