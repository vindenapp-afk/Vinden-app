import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { fileReport } from '../../lib/reports/report.helper';
import { eventVisibilityPredicate } from '../../lib/events/visibility';
import { mapEventCardEntity, EventCardEntity } from '../../lib/events/event-card.helper';
import { buildIcs } from '../../lib/events/ics';
import { getActiveCommunityRole, isActiveCommunityMember } from '../../lib/community/membership';
import { ListEventsDto, AttendeesQueryDto } from './schemas/event.schema';

const USER_SUMMARY = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  headline: true,
  isVerified: true,
} satisfies Prisma.UserSelect;

/** Columns aliased to the `EventCardEntity` camelCase shape for the card mapper. */
const CARD_COLS = Prisma.sql`
  e.id AS "id", e.title AS "title", e.start_at AS "startAt", e.end_at AS "endAt",
  e.timezone AS "timezone", e.venue AS "venue", e.price_type AS "priceType",
  e.poster_media_id AS "posterMediaId", e.status AS "status",
  e.attendee_count AS "attendeeCount", e.capacity AS "capacity",
  e.community_id AS "communityId"`;

type CardQueryRow = EventCardEntity;

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  // ---- List: the two filter planes (WS6.2) -------------------------------

  async list(viewerId: string, dto: ListEventsDto) {
    if (dto.communityId) {
      await this.assertCommunityVisible(viewerId, dto.communityId);
    }
    const now = new Date();
    const cursor = this.decodeCursor(dto.cursor);
    const desc = dto.chip === 'past' || dto.chip === 'saved';

    const filters = this.filter1(dto);
    const scopeAndChip =
      dto.scope === 'mine'
        ? this.mineScope(viewerId, dto.chip, now)
        : this.discoverScope(viewerId, dto.chip, now);

    const keyset = cursor
      ? desc
        ? Prisma.sql`AND (e.start_at, e.id) < (${cursor.startAt}::timestamptz, ${cursor.id}::uuid)`
        : Prisma.sql`AND (e.start_at, e.id) > (${cursor.startAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;
    const order = desc
      ? Prisma.sql`ORDER BY e.start_at DESC, e.id DESC`
      : Prisma.sql`ORDER BY e.start_at ASC, e.id ASC`;

    const rows = await this.prisma.$queryRaw<CardQueryRow[]>`
      SELECT ${CARD_COLS}
      FROM events e
      WHERE ${scopeAndChip}
        ${filters}
        ${keyset}
      ${order}
      LIMIT ${dto.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      const last = rows[dto.limit - 1];
      nextCursor = this.encodeCursor(last.startAt, last.id);
      rows.length = dto.limit;
    }

    const items = await this.hydrateCards(viewerId, rows, now);

    // No-match → recommendations (discover + page 1 + ≥1 Filter-1 param).
    if (
      items.length === 0 &&
      !dto.cursor &&
      dto.scope === 'discover' &&
      (dto.category || dto.eventType || dto.priceType || dto.communityId)
    ) {
      const recommendations = await this.recommendations(viewerId, now);
      return { items, nextCursor: undefined, recommendations };
    }

    return { items, nextCursor };
  }

  private filter1(dto: ListEventsDto): Prisma.Sql {
    const parts: Prisma.Sql[] = [];
    if (dto.category) parts.push(Prisma.sql`AND e.category = ${dto.category}::event_category`);
    if (dto.eventType) parts.push(Prisma.sql`AND e.event_type = ${dto.eventType}::event_type`);
    if (dto.priceType)
      parts.push(Prisma.sql`AND e.price_type = ${dto.priceType}::event_price_type`);
    if (dto.communityId) parts.push(Prisma.sql`AND e.community_id = ${dto.communityId}::uuid`);
    if (dto.companyId) parts.push(Prisma.sql`AND e.company_id = ${dto.companyId}::uuid`); // Stage 8
    return parts.length ? Prisma.join(parts, ' ') : Prisma.empty;
  }

  /** Discover: visibility + not cancelled + chip time-predicate (never the stored status). */
  private discoverScope(viewerId: string, chip: string, now: Date): Prisma.Sql {
    const vis = this.visibilitySql(viewerId);
    if (chip === 'saved') {
      // Saved is a bookmark: any time, cancelled included; visibility still applies.
      return Prisma.sql`${vis}
        AND EXISTS (SELECT 1 FROM event_saves s WHERE s.event_id = e.id AND s.user_id = ${viewerId}::uuid)`;
    }
    const time = this.chipTime(chip, now);
    return Prisma.sql`${vis} AND e.status <> 'cancelled' ${time}`;
  }

  /** My Events: attending ∪ created (drafts creator-only, cancelled included). */
  private mineScope(viewerId: string, chip: string, now: Date): Prisma.Sql {
    const mine = Prisma.sql`(
      e.deleted_at IS NULL
      AND (
        e.creator_id = ${viewerId}::uuid
        OR EXISTS (
          SELECT 1 FROM event_attendees a
          WHERE a.event_id = e.id AND a.user_id = ${viewerId}::uuid AND a.state = 'attending'
        )
      )
    )`;
    if (chip === 'saved') {
      return Prisma.sql`${mine}
        AND EXISTS (SELECT 1 FROM event_saves s WHERE s.event_id = e.id AND s.user_id = ${viewerId}::uuid)`;
    }
    return Prisma.sql`${mine} ${this.chipTime(chip, now)}`;
  }

  private chipTime(chip: string, now: Date): Prisma.Sql {
    switch (chip) {
      case 'live':
        return Prisma.sql`AND e.start_at <= ${now} AND e.end_at > ${now}`;
      case 'upcoming':
        return Prisma.sql`AND e.start_at > ${now}`;
      case 'past':
        return Prisma.sql`AND e.end_at <= ${now}`;
      case 'all':
      default:
        return Prisma.sql`AND e.end_at > ${now}`; // upcoming + live (past excluded)
    }
  }

  private visibilitySql(viewerId: string): Prisma.Sql {
    return eventVisibilityPredicate(
      viewerId,
      Prisma.raw('e.creator_id'),
      Prisma.raw('e.status'),
      Prisma.raw('e.community_id'),
      Prisma.raw('e.deleted_at'),
    );
  }

  private async recommendations(viewerId: string, now: Date) {
    const rows = await this.prisma.$queryRaw<CardQueryRow[]>`
      SELECT ${CARD_COLS}
      FROM events e
      WHERE ${this.visibilitySql(viewerId)}
        AND e.status <> 'cancelled'
        AND e.start_at > ${now}
      ORDER BY e.start_at ASC, e.id ASC
      LIMIT 10`;
    return this.hydrateCards(viewerId, rows, now);
  }

  // ---- Sections (WS6.4) --------------------------------------------------

  async sections(viewerId: string) {
    const now = new Date();
    const buckets = ['mega_event', 'cohort', 'ama', 'workshop', 'career'] as const;
    const rows = await this.prisma.$queryRaw<(CardQueryRow & { event_type: string; rn: number })[]>`
      SELECT * FROM (
        SELECT ${CARD_COLS}, e.event_type AS "event_type",
          ROW_NUMBER() OVER (PARTITION BY e.event_type ORDER BY e.start_at ASC, e.id ASC) AS rn
        FROM events e
        WHERE ${this.visibilitySql(viewerId)}
          AND e.status <> 'cancelled'
          AND e.end_at > ${now}
          AND e.event_type IN ('mega_event','cohort','ama','workshop','career')
      ) ranked
      WHERE rn <= 5
      ORDER BY "event_type", rn`;

    const totalsRaw = await this.prisma.$queryRaw<{ event_type: string; total: bigint }[]>`
      SELECT e.event_type AS "event_type", count(*) AS total
      FROM events e
      WHERE ${this.visibilitySql(viewerId)}
        AND e.status <> 'cancelled'
        AND e.end_at > ${now}
        AND e.event_type IN ('mega_event','cohort','ama','workshop','career')
      GROUP BY e.event_type`;
    const totals = new Map(totalsRaw.map((t) => [t.event_type, Number(t.total)]));

    const cards = await this.hydrateCards(viewerId, rows, now);
    const byType = new Map<string, typeof cards>();
    rows.forEach((r, i) => {
      const list = byType.get(r.event_type) ?? [];
      list.push(cards[i]);
      byType.set(r.event_type, list);
    });

    return {
      sections: buckets.map((eventType) => ({
        eventType,
        total: totals.get(eventType) ?? 0,
        items: byType.get(eventType) ?? [],
      })),
    };
  }

  // ---- Detail (WS6.3) ----------------------------------------------------

  async getDetail(viewerId: string, eventId: string) {
    const event = await this.loadVisibleEvent(viewerId, eventId, {
      speakers: { orderBy: { ordinal: 'asc' } },
      guidelines: { orderBy: { ordinal: 'asc' } },
      tags: true,
    });
    const now = new Date();

    const [creator, community, attendeePreview, flags, canEdit] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: event.creatorId }, select: USER_SUMMARY }),
      event.communityId
        ? this.prisma.community.findUnique({
            where: { id: event.communityId },
            select: { id: true, name: true, profileMediaId: true },
          })
        : Promise.resolve(null),
      this.attendeePreview(eventId),
      this.viewerFlags(viewerId, [eventId]),
      this.canEdit(viewerId, event),
    ]);

    const card = mapEventCardEntity(event, now);
    return {
      ...card,
      description: event.description,
      language: event.language,
      meetingUrl: event.meetingUrl,
      category: event.category,
      eventType: event.eventType,
      speakers: event.speakers.map((s: any) => ({
        name: s.name,
        company: s.company,
        designation: s.designation,
        intro: s.intro,
      })),
      guidelines: event.guidelines.map((g: any) => g.text),
      tags: event.tags.map((t: any) => t.tag),
      creator,
      community,
      attendeePreview: attendeePreview.preview,
      isAttending: flags[eventId].isAttending,
      isSaved: flags[eventId].isSaved,
      canEdit,
      shareUrl: `hatch://events/${eventId}`,
    };
  }

  // ---- Attendees (WS4.3) -------------------------------------------------

  async attendees(viewerId: string, eventId: string, query: AttendeesQueryDto) {
    await this.loadVisibleEvent(viewerId, eventId);
    const cursor = this.decodeCursor(query.cursor);
    const keyset = cursor
      ? Prisma.sql`AND (a.created_at, a.user_id) > (${cursor.startAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        username: string | null;
        firstName: string | null;
        lastName: string | null;
        avatarUrl: string | null;
        headline: string | null;
        isVerified: boolean;
        createdAt: Date;
        userId: string;
      }[]
    >`
      SELECT u.id, u.username, u.first_name AS "firstName", u.last_name AS "lastName",
             u.avatar_url AS "avatarUrl", u.headline, u.is_verified AS "isVerified",
             a.created_at AS "createdAt", a.user_id AS "userId"
      FROM event_attendees a
      JOIN users u ON u.id = a.user_id
      WHERE a.event_id = ${eventId}::uuid AND a.state = 'attending'
        ${keyset}
      ORDER BY a.created_at ASC, a.user_id ASC
      LIMIT ${query.limit + 1}`;

    let nextCursor: string | undefined;
    if (rows.length > query.limit) {
      const last = rows[query.limit - 1];
      nextCursor = this.encodeCursor(last.createdAt, last.userId);
      rows.length = query.limit;
    }
    const attendees = rows.map((r) => ({
      id: r.id,
      username: r.username,
      firstName: r.firstName,
      lastName: r.lastName,
      avatarUrl: r.avatarUrl,
      headline: r.headline,
      isVerified: r.isVerified,
    }));
    return { attendees, nextCursor };
  }

  // ---- .ics export (WS7.2) ----------------------------------------------

  async ics(viewerId: string, eventId: string): Promise<string> {
    const event = await this.loadVisibleEvent(viewerId, eventId);
    return buildIcs({
      id: event.id,
      title: event.title,
      description: event.description,
      startAt: event.startAt,
      endAt: event.endAt,
      location: event.venue || event.meetingUrl || null,
      cancelled: event.status === 'cancelled',
    });
  }

  // ---- Report (WS7.4) ----------------------------------------------------

  async report(viewerId: string, eventId: string, dto: { reason: string; detail?: string }) {
    const event = await this.loadVisibleEvent(viewerId, eventId);
    const { created } = await fileReport(this.prisma, {
      reporterId: viewerId,
      entityType: 'event',
      entityId: eventId,
      communityId: event.communityId,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('event.reported', 'event', eventId, viewerId, {
          eventId,
          communityId: event.communityId,
          reason: dto.reason,
        }),
      );
    }
    return { success: true, ...(created ? {} : { warning: 'Already reported' }) };
  }

  // ---- Shared visibility helpers ----------------------------------------

  /** Load an event the viewer may see (creator sees drafts), else 404. */
  private async loadVisibleEvent(viewerId: string, eventId: string, include?: Prisma.EventInclude) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      include,
    });
    if (!event) throw new NotFoundException('Event not found');
    if (event.creatorId !== viewerId) {
      const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
        SELECT ${this.visibilitySql(viewerId)} AS ok
        FROM events e WHERE e.id = ${eventId}::uuid`;
      if (!row?.ok) throw new NotFoundException('Event not found');
    }
    return event as any;
  }

  /** Filter-1 communityId gate: viewer must be able to see that community. */
  private async assertCommunityVisible(viewerId: string, communityId: string): Promise<void> {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { visibility: true },
    });
    if (!community) throw new NotFoundException('Community not found');
    if (community.visibility === 'public') return;
    if (await isActiveCommunityMember(this.prisma, communityId, viewerId)) return;
    throw new ForbiddenException('You cannot view events in this community');
  }

  private async canEdit(viewerId: string, event: any): Promise<boolean> {
    if (event.creatorId === viewerId) return true;
    if (event.communityId) {
      const role = await getActiveCommunityRole(this.prisma, event.communityId, viewerId);
      return role === 'admin';
    }
    return false;
  }

  private async attendeePreview(eventId: string) {
    const rows = await this.prisma.eventAttendee.findMany({
      where: { eventId, state: 'attending' },
      orderBy: { createdAt: 'asc' },
      take: 3,
      include: { user: { select: USER_SUMMARY } },
    });
    return { preview: rows.map((r) => r.user) };
  }

  private async viewerFlags(
    viewerId: string,
    eventIds: string[],
  ): Promise<Record<string, { isAttending: boolean; isSaved: boolean }>> {
    const out: Record<string, { isAttending: boolean; isSaved: boolean }> = {};
    for (const id of eventIds) out[id] = { isAttending: false, isSaved: false };
    if (eventIds.length === 0) return out;
    const [attending, saved] = await Promise.all([
      this.prisma.eventAttendee.findMany({
        where: { eventId: { in: eventIds }, userId: viewerId, state: 'attending' },
        select: { eventId: true },
      }),
      this.prisma.eventSave.findMany({
        where: { eventId: { in: eventIds }, userId: viewerId },
        select: { eventId: true },
      }),
    ]);
    for (const a of attending) out[a.eventId].isAttending = true;
    for (const s of saved) out[s.eventId].isSaved = true;
    return out;
  }

  private async hydrateCards(viewerId: string, rows: CardQueryRow[], now: Date) {
    const flags = await this.viewerFlags(
      viewerId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => ({
      ...mapEventCardEntity(r, now),
      isAttending: flags[r.id].isAttending,
      isSaved: flags[r.id].isSaved,
    }));
  }

  // ---- Cursor (keyset on start_at + id / created_at + user_id) ----------

  private encodeCursor(ts: Date, id: string): string {
    return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
  }

  private decodeCursor(raw: string | undefined): { startAt: string; id: string } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep === -1) throw new BadRequestException('Invalid cursor');
    const startAt = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    if (!startAt || !id) throw new BadRequestException('Invalid cursor');
    return { startAt, id };
  }
}
