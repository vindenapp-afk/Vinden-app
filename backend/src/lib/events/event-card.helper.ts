import { Prisma } from '@prisma/client';
import { effectiveStatus, isFull, EffectiveEventStatus } from './visibility';

/**
 * Stage 6 (WS7.1) — the one place the event-card DTO shape is defined. Feed's
 * raw queries add `LEFT JOIN events ev ON ev.post_id = p.id` and splice in
 * `EVENT_CARD_SELECT`; content single-post read and search hydrate via
 * `mapEventCard`. Poster is returned as a media id (the client resolves the CDN
 * URL, exactly like post media) so this stays a pure fragment + mapper with no
 * service dependency.
 */

/** SQL select-list fragment for the feed LEFT JOIN (alias `ev`). */
export const EVENT_CARD_SELECT = Prisma.sql`
  ev.id              AS event_id,
  ev.title           AS event_title,
  ev.start_at        AS event_start_at,
  ev.end_at          AS event_end_at,
  ev.timezone        AS event_timezone,
  ev.venue           AS event_venue,
  ev.price_type      AS event_price_type,
  ev.poster_media_id AS event_poster_media_id,
  ev.status          AS event_status,
  ev.attendee_count  AS event_attendee_count,
  ev.capacity        AS event_capacity,
  ev.community_id    AS event_community_id`;

/** Row shape produced by `EVENT_CARD_SELECT` (all nullable — LEFT JOIN). */
export interface EventCardRow {
  event_id: string | null;
  event_title: string | null;
  event_start_at: Date | null;
  event_end_at: Date | null;
  event_timezone: string | null;
  event_venue: string | null;
  event_price_type: string | null;
  event_poster_media_id: string | null;
  event_status: string | null;
  event_attendee_count: number | null;
  event_capacity: number | null;
  event_community_id: string | null;
}

export interface EventCardDto {
  eventId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  venue: string | null;
  priceType: string;
  posterMediaId: string | null;
  status: EffectiveEventStatus;
  isFull: boolean;
  attendeeCount: number;
  capacity: number | null;
  communityId: string | null;
}

/** Fields a Prisma `event` row must carry to build a card (camelCase). */
export interface EventCardEntity {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  venue: string | null;
  priceType: string;
  posterMediaId: string | null;
  status: string;
  attendeeCount: number;
  capacity: number | null;
  communityId: string | null;
}

/** Entity → card DTO — the single-post-read / search hydration path. */
export function mapEventCardEntity(ev: EventCardEntity, now: Date = new Date()): EventCardDto {
  return {
    eventId: ev.id,
    title: ev.title,
    startAt: ev.startAt,
    endAt: ev.endAt,
    timezone: ev.timezone,
    venue: ev.venue,
    priceType: ev.priceType,
    posterMediaId: ev.posterMediaId,
    status: effectiveStatus(ev, now),
    isFull: isFull(ev.capacity, ev.attendeeCount),
    attendeeCount: ev.attendeeCount,
    capacity: ev.capacity,
    communityId: ev.communityId,
  };
}

/** Row → card DTO. Returns null when the LEFT JOIN produced no event. */
export function mapEventCard(row: EventCardRow, now: Date = new Date()): EventCardDto | null {
  if (!row.event_id || !row.event_start_at || !row.event_end_at) return null;
  const attendeeCount = row.event_attendee_count ?? 0;
  const capacity = row.event_capacity ?? null;
  return {
    eventId: row.event_id,
    title: row.event_title ?? '',
    startAt: row.event_start_at,
    endAt: row.event_end_at,
    timezone: row.event_timezone ?? 'UTC',
    venue: row.event_venue,
    priceType: row.event_price_type ?? 'free',
    posterMediaId: row.event_poster_media_id,
    status: effectiveStatus(
      {
        status: row.event_status ?? 'upcoming',
        startAt: row.event_start_at,
        endAt: row.event_end_at,
      },
      now,
    ),
    isFull: isFull(capacity, attendeeCount),
    attendeeCount,
    capacity,
    communityId: row.event_community_id,
  };
}
