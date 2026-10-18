import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { generateId } from '../../lib/db/id.helper';
import { postVisibilityPredicate } from '../../lib/content/visibility';
import { postsAudiencePredicate } from '../../lib/privacy/audience';
import { eventVisibilityPredicate } from '../../lib/events/visibility';
import { mapEventCardEntity, EventCardEntity } from '../../lib/events/event-card.helper';
import { SearchQueryDto } from './schemas/search.schema';

const PAGE = 20;
const BUCKET = 5; // per-type results in a `type=all` search
const RECENT_CAP = 10;
// Deepest result offset served (10 pages). OFFSET cost grows with depth, so
// the cursor is bounded: no cursor is issued past it, and a forged deeper one
// is rejected like any other invalid cursor.
const MAX_OFFSET = PAGE * 9;

/**
 * Stage 3 / WS8.2 — unified search. Content (posts/blogs/portfolios) hits the
 * FTS projection (`search_documents.tsv`) and is visibility-filtered for the
 * caller with the shared predicate; people/communities use pg_trgm similarity.
 *
 * Ranked FTS/similarity results don't keyset cleanly, so pagination uses a
 * bounded offset cursor (base64 integer) — acceptable for search's shallow
 * result depth, and swappable when OpenSearch lands (V2).
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(viewerId: string, dto: SearchQueryDto) {
    const q = dto.q;
    const offset = this.decodeCursor(dto.cursor);
    await this.recordRecent(viewerId, q);

    if (dto.type === 'all') {
      const [posts, people, communities, events] = await Promise.all([
        this.searchContent(viewerId, q, ['post', 'blog', 'portfolio'], BUCKET, 0),
        this.searchPeople(viewerId, q, BUCKET, 0),
        this.searchCommunities(q, BUCKET, 0),
        this.searchEvents(viewerId, q, BUCKET, 0),
      ]);
      return { type: 'all', posts, people, communities, events };
    }

    if (dto.type === 'people') {
      const results = await this.searchPeople(viewerId, q, PAGE, offset);
      return this.paged('people', results, offset);
    }
    if (dto.type === 'communities') {
      const results = await this.searchCommunities(q, PAGE, offset);
      return this.paged('communities', results, offset);
    }
    if (dto.type === 'events') {
      const results = await this.searchEvents(viewerId, q, PAGE, offset);
      return this.paged('events', results, offset);
    }
    if (dto.type === 'company') {
      const results = await this.searchCompanies(q, PAGE, offset);
      return this.paged('company', results, offset);
    }
    if (dto.type === 'job') {
      const results = await this.searchJobs(q, PAGE, offset);
      return this.paged('job', results, offset);
    }

    const entityTypes = dto.type === 'blogs' ? ['blog'] : ['post', 'portfolio'];
    const results = await this.searchContent(viewerId, q, entityTypes, PAGE, offset);
    return this.paged(dto.type, results, offset);
  }

  // ---- Query buckets ------------------------------------------------------

  private async searchContent(
    viewerId: string,
    q: string,
    entityTypes: string[],
    limit: number,
    offset: number,
  ) {
    const visibility = postVisibilityPredicate(
      viewerId,
      Prisma.raw('p.author_id'),
      Prisma.raw('p.visibility'),
      Prisma.raw('p.community_id'),
    );
    return this.prisma.$queryRaw<
      {
        entityType: string;
        entityId: string;
        title: string | null;
        body: string | null;
        authorId: string | null;
      }[]
    >`
      SELECT sd.entity_type AS "entityType", sd.entity_id AS "entityId",
             sd.title, sd.body, p.author_id AS "authorId"
      FROM search_documents sd
      -- The async index may lag a privacy change or deletion. Always authorize
      -- against the current source row before returning indexed text.
      JOIN posts p ON p.id = sd.entity_id
      WHERE sd.entity_type IN (${Prisma.join(entityTypes)})
        AND p.deleted_at IS NULL AND p.status = 'published'
        AND sd.tsv @@ websearch_to_tsquery('english', ${q})
        AND ${visibility}
        AND ${postsAudiencePredicate(viewerId, Prisma.raw('p.author_id'))}
      ORDER BY ts_rank(sd.tsv, websearch_to_tsquery('english', ${q})) DESC, sd.entity_id DESC
      LIMIT ${limit} OFFSET ${offset}`;
  }

  private async searchPeople(viewerId: string, q: string, limit: number, offset: number) {
    // Trigram handles fuzzy/typo matches; ILIKE guarantees short-prefix and
    // substring matches (e.g. "grac" → "Grace") that fall below the trgm floor.
    const prefix = `${q}%`;
    const substr = `%${q}%`;
    return this.prisma.$queryRaw<
      {
        id: string;
        username: string | null;
        firstName: string | null;
        lastName: string | null;
        avatarUrl: string | null;
        headline: string | null;
        isVerified: boolean;
      }[]
    >`
      SELECT u.id, u.username, u.first_name AS "firstName", u.last_name AS "lastName",
             u.avatar_url AS "avatarUrl", u.headline, u.is_verified AS "isVerified"
      FROM users u
      WHERE u.deleted_at IS NULL
        AND u.account_status <> 'suspended'
        AND u.id <> ${viewerId}::uuid
        AND (u.username::text % ${q}
          OR u.username::text ILIKE ${prefix}
          OR (coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')) % ${q}
          OR (coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')) ILIKE ${substr})
        AND NOT EXISTS (
          SELECT 1 FROM user_connections b WHERE b.state = 'blocked'
            AND ((b.user_id = ${viewerId}::uuid AND b.connection_id = u.id)
              OR (b.user_id = u.id AND b.connection_id = ${viewerId}::uuid))
        )
      ORDER BY GREATEST(
        similarity(coalesce(u.username::text, ''), ${q}),
        similarity(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, ''), ${q})
      ) DESC, u.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
  }

  /**
   * Stage 6 — events bucket. FTS over `entity_type='event'` docs, joined back to
   * `events` for the visibility predicate + discover-time filter (`end_at > now`,
   * not cancelled). Rows are hydrated to the shared event card DTO.
   */
  private async searchEvents(viewerId: string, q: string, limit: number, offset: number) {
    const visibility = eventVisibilityPredicate(
      viewerId,
      Prisma.raw('e.creator_id'),
      Prisma.raw('e.status'),
      Prisma.raw('e.community_id'),
      Prisma.raw('e.deleted_at'),
    );
    const rows = await this.prisma.$queryRaw<EventCardEntity[]>`
      SELECT e.id AS "id", e.title AS "title", e.start_at AS "startAt", e.end_at AS "endAt",
             e.timezone AS "timezone", e.venue AS "venue", e.price_type AS "priceType",
             e.poster_media_id AS "posterMediaId", e.status AS "status",
             e.attendee_count AS "attendeeCount", e.capacity AS "capacity",
             e.community_id AS "communityId"
      FROM search_documents sd
      JOIN events e ON e.id = sd.entity_id
      WHERE sd.entity_type = 'event'
        AND sd.tsv @@ websearch_to_tsquery('english', ${q})
        AND ${visibility}
        AND e.status <> 'cancelled'
        AND e.end_at > now()
      ORDER BY ts_rank(sd.tsv, websearch_to_tsquery('english', ${q})) DESC, e.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
    return rows.map((r) => mapEventCardEntity(r));
  }

  /**
   * Stage 8 — company bucket. All docs are live (dropped on delete); JOIN back to
   * `companies` re-verifies liveness (belt over the doc-drop suspenders).
   */
  private async searchCompanies(q: string, limit: number, offset: number) {
    return this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        tagline: string | null;
        logoMediaId: string | null;
        followerCount: number;
      }[]
    >`
      SELECT c.id, c.name, c.tagline, c.logo_media_id AS "logoMediaId",
             c.follower_count AS "followerCount"
      FROM search_documents sd
      JOIN companies c ON c.id = sd.entity_id
      WHERE sd.entity_type = 'company'
        AND sd.tsv @@ websearch_to_tsquery('english', ${q})
        AND c.deleted_at IS NULL
      ORDER BY ts_rank(sd.tsv, websearch_to_tsquery('english', ${q})) DESC, c.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
  }

  /**
   * Stage 8 — job bucket. Docs exist only while a job is active (WS8.1 is the
   * visibility filter); JOIN back to `jobs` re-verifies active + live company.
   */
  private async searchJobs(q: string, limit: number, offset: number) {
    return this.prisma.$queryRaw<
      { id: string; roleTitle: string; companyId: string; companyName: string }[]
    >`
      SELECT j.id, j.role_title AS "roleTitle", c.id AS "companyId", c.name AS "companyName"
      FROM search_documents sd
      JOIN jobs j ON j.id = sd.entity_id
      JOIN companies c ON c.id = j.company_id
      WHERE sd.entity_type = 'job'
        AND sd.tsv @@ websearch_to_tsquery('english', ${q})
        AND j.deleted_at IS NULL AND j.status = 'active' AND c.deleted_at IS NULL
      ORDER BY ts_rank(sd.tsv, websearch_to_tsquery('english', ${q})) DESC, j.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
  }

  private async searchCommunities(q: string, limit: number, offset: number) {
    return this.prisma.$queryRaw<
      { id: string; name: string; description: string | null; memberCount: number }[]
    >`
      SELECT c.id, c.name, c.description, c.member_count AS "memberCount"
      FROM communities c
      WHERE c.deleted_at IS NULL AND c.name % ${q}
      ORDER BY similarity(c.name, ${q}) DESC, c.id DESC
      LIMIT ${limit} OFFSET ${offset}`;
  }

  // ---- Recent searches ----------------------------------------------------

  async getRecent(userId: string) {
    const rows = await this.prisma.userRecentSearch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: RECENT_CAP,
      select: { query: true, createdAt: true },
    });
    return { recent: rows };
  }

  async clearRecent(userId: string) {
    await this.prisma.userRecentSearch.deleteMany({ where: { userId } });
    return { success: true };
  }

  private async recordRecent(userId: string, query: string) {
    await this.prisma.userRecentSearch.upsert({
      where: { userId_query: { userId, query } },
      create: { id: generateId(), userId, query },
      update: { createdAt: new Date() },
    });
    // Cap to the 10 most recent; drop the overflow.
    const overflow = await this.prisma.userRecentSearch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip: RECENT_CAP,
      select: { id: true },
    });
    if (overflow.length > 0) {
      await this.prisma.userRecentSearch.deleteMany({
        where: { id: { in: overflow.map((r) => r.id) } },
      });
    }
  }

  // ---- Cursor -------------------------------------------------------------

  private paged(type: string, results: unknown[], offset: number) {
    const nextCursor =
      results.length === PAGE && offset + PAGE <= MAX_OFFSET ? this.encodeCursor(offset + PAGE) : undefined;
    return { type, results, nextCursor };
  }

  private encodeCursor(offset: number): string {
    return Buffer.from(String(offset)).toString('base64url');
  }

  private decodeCursor(raw: string | undefined): number {
    if (!raw) return 0;
    const n = Number(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Number.isInteger(n) || n < 0 || n > MAX_OFFSET) throw new BadRequestException('Invalid cursor');
    return n;
  }
}
