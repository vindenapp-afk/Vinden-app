/**
 * Events — list (discover / mine + chips), detail, RSVP, save — wired to the backend
 * (src/modules/events). Maps API DTOs to the UI shapes used by the Events tab + detail.
 * `scope` = Discover / My Events; `chip` = All / Live / Upcoming / Past / Saved (1:1 with the API).
 * Posters aren't shown (the DTO carries a mediaId with no URL) — cards use a colour placeholder.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type EventScope = 'discover' | 'mine';
export type EventChip = 'all' | 'live' | 'upcoming' | 'past' | 'saved';
export const EVENT_CHIPS: EventChip[] = ['all', 'live', 'upcoming', 'past', 'saved'];
export const EVENT_CATEGORIES = ['technology', 'business', 'design', 'marketing', 'career', 'education', 'networking', 'other'] as const;
export const EVENT_TYPES = ['mega_event', 'cohort', 'ama', 'workshop', 'career', 'other'] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  technology: 'Technology',
  business: 'Business',
  design: 'Design',
  marketing: 'Marketing',
  career: 'Career',
  education: 'Education',
  networking: 'Networking',
  other: 'Other',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  mega_event: 'Mega Event',
  cohort: 'Cohort',
  ama: 'AMA',
  workshop: 'Workshop',
  career: 'Career',
  other: 'Other',
};

/** POST /events body — mirrors createEventSchema (eventBase + communityId + status). */
export type CreateEventBody = {
  title: string;
  description?: string;
  startAt: string; // ISO
  endAt: string; // ISO
  timezone: string;
  venue?: string;
  meetingUrl?: string;
  language?: string;
  category: EventCategory;
  eventType: EventType;
  priceType: 'free' | 'paid';
  capacity?: number;
  posterMediaId?: string;
  tags?: string[];
  speakers?: { name: string; company?: string; designation?: string; intro?: string }[];
  guidelines?: string[];
  communityId?: string;
  status?: 'draft' | 'published';
};

/**
 * Mirrors the server's assertCanCreateCommunityEvent so the Events tab can hide the
 * create CTA instead of 403-ing on submit: events enabled + active member, and when
 * eventAccess is `admins` only admins/moderators qualify.
 */
export function canCreateCommunityEvent(detail: {
  eventsEnabled?: boolean;
  eventAccess?: 'everyone' | 'admins';
  myMembership: { role: string; status: string } | null;
}): boolean {
  if (!detail.eventsEnabled) return false;
  const m = detail.myMembership;
  if (!m || m.status !== 'active') return false;
  if (detail.eventAccess === 'admins' && m.role !== 'admin' && m.role !== 'moderator') return false;
  return true;
}

export type ApiEventCard = {
  eventId: string;
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
  venue: string | null;
  priceType: string; // 'free' | 'paid'
  posterMediaId: string | null;
  status: string; // 'live' | 'upcoming' | 'past' | 'cancelled'
  isFull: boolean;
  attendeeCount: number;
  capacity: number | null;
  communityId: string | null;
  isAttending: boolean;
  isSaved: boolean;
};

export type ApiEventDetail = ApiEventCard & {
  id: string;
  description: string | null;
  language: string | null;
  meetingUrl: string | null;
  category: string | null;
  eventType: string | null;
  speakers: { name: string; company?: string | null; designation?: string | null; intro?: string | null }[];
  guidelines: string[];
  tags: string[];
  creator: { id: string; username: string | null; firstName: string | null; lastName: string | null; avatarUrl: string | null } | null;
  community: { id: string; name: string; profileMediaId: string | null } | null;
  attendeePreview: { id: string; firstName: string | null; lastName: string | null; avatarUrl: string | null }[];
  canEdit?: boolean;
};

export type EventCardVM = {
  id: string;
  title: string;
  dateLabel: string; // "Wed, 8 Nov"
  timeLabel: string; // "7:00 – 8:00 PM"
  badgeDate: string; // "8 Nov"
  badgeTime: string; // "7:00 PM"
  venue: string;
  isFree: boolean;
  status: string;
  attendeeCount: number;
  capacity: number | null;
  communityId: string | null; // null → a Hatch (platform) event; set → a community event
  isSaved: boolean;
  isAttending: boolean;
  accent: 'success' | 'error' | 'warning' | 'accent';
};

const ACCENTS: EventCardVM['accent'][] = ['success', 'error', 'warning', 'accent'];
function accentFor(id: string): EventCardVM['accent'] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

function d(iso: string): Date {
  return new Date(iso);
}
export function fmtDate(iso: string): string {
  return d(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
export function fmtTime(iso: string): string {
  return d(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function fmtBadgeDate(iso: string): string {
  return d(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
/** Compact one-line label for compact event cards — "Wed, 29 Oct · 6:30 PM". */
export function eventDateLabel(iso: string): string {
  return `${fmtDate(iso)} · ${fmtTime(iso)}`;
}

export function mapEventCard(e: ApiEventCard): EventCardVM {
  return {
    id: e.eventId,
    title: e.title,
    dateLabel: fmtDate(e.startAt),
    timeLabel: `${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    badgeDate: fmtBadgeDate(e.startAt),
    badgeTime: fmtTime(e.startAt),
    venue: e.venue ?? 'Online',
    isFree: e.priceType === 'free',
    status: e.status,
    attendeeCount: e.attendeeCount,
    capacity: e.capacity,
    communityId: e.communityId,
    isSaved: e.isSaved,
    isAttending: e.isAttending,
    accent: accentFor(e.eventId),
  };
}

export type EventDetailVM = {
  id: string;
  title: string;
  description: string;
  dateLabel: string;
  timeLabel: string;
  durationLabel: string; // "90 mins" / "2h 30m"
  venue: string;
  meetingUrl: string;
  isFree: boolean;
  status: string;
  category: string | null;
  eventType: string | null;
  attendeeCount: number;
  capacity: number | null;
  seatsLeft: number | null;
  speakers: { name: string; role: string }[];
  guidelines: string[];
  tags: string[];
  hostName: string;
  communityName: string | null;
  attendeeNames: string[];
  isAttending: boolean;
  isSaved: boolean;
  canEdit: boolean;
  // Raw values for the edit form prefill.
  startAtISO: string;
  endAtISO: string;
  accent: EventCardVM['accent'];
};

function personName(p: { firstName: string | null; lastName: string | null; username?: string | null } | null): string {
  if (!p) return 'Someone';
  const full = [p.firstName, p.lastName].filter(Boolean).join(' ').trim();
  return full || p.username || 'Someone';
}

/** "90 mins" / "2h 30m" from the start/end pair. */
export function fmtDuration(startISO: string, endISO: string): string {
  const mins = Math.max(0, Math.round((d(endISO).getTime() - d(startISO).getTime()) / 60000));
  if (!mins) return '';
  if (mins < 60) return `${mins} mins`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function mapEventDetail(e: ApiEventDetail): EventDetailVM {
  const capacity = e.capacity;
  return {
    id: e.id ?? e.eventId,
    title: e.title,
    description: e.description ?? '',
    dateLabel: fmtDate(e.startAt),
    timeLabel: `${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    durationLabel: fmtDuration(e.startAt, e.endAt),
    venue: e.venue ?? 'Online',
    meetingUrl: e.meetingUrl ?? '',
    isFree: e.priceType === 'free',
    status: e.status,
    category: e.category,
    eventType: e.eventType,
    attendeeCount: e.attendeeCount,
    capacity,
    seatsLeft: capacity != null ? Math.max(0, capacity - e.attendeeCount) : null,
    speakers: e.speakers.map((s) => ({
      name: s.name,
      role: [s.designation, s.company].filter(Boolean).join(' · '),
    })),
    guidelines: e.guidelines ?? [],
    tags: e.tags ?? [],
    hostName: personName(e.creator),
    communityName: e.community?.name ?? null,
    attendeeNames: (e.attendeePreview ?? []).map((a) => personName(a)),
    isAttending: e.isAttending,
    isSaved: e.isSaved,
    canEdit: !!e.canEdit,
    startAtISO: e.startAt,
    endAtISO: e.endAt,
    accent: accentFor(e.id ?? e.eventId),
  };
}

export type UpdateEventBody = Partial<CreateEventBody>;

/** GET /events/:id/attendees row — carries the username, so rows open profiles. */
export type ApiAttendee = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  headline: string | null;
  isVerified: boolean;
};

export function useEvents() {
  const { get, post, patch, delete: del, getText } = useApiClient();

  const listEvents = useCallback(
    (params: {
      scope: EventScope;
      chip: EventChip;
      category?: string;
      eventType?: string;
      priceType?: string;
      /** Filter to one community — the filter sheet's Community tab. */
      communityId?: string;
    }): Promise<{ items: ApiEventCard[]; nextCursor?: string; recommendations?: ApiEventCard[] }> => {
      const q = new URLSearchParams({ scope: params.scope, chip: params.chip });
      if (params.category) q.set('category', params.category);
      if (params.eventType) q.set('eventType', params.eventType);
      if (params.priceType) q.set('priceType', params.priceType);
      if (params.communityId) q.set('communityId', params.communityId);
      return get(`/events?${q.toString()}`);
    },
    [get],
  );
  /** Events belonging to one community (community detail → Events tab). */
  const listByCommunity = useCallback(
    (communityId: string): Promise<{ items: ApiEventCard[]; nextCursor?: string }> =>
      get(`/events?communityId=${encodeURIComponent(communityId)}`),
    [get],
  );
  const getEventDetail = useCallback((id: string): Promise<ApiEventDetail> => get(`/events/${id}`), [get]);
  const rsvp = useCallback((id: string): Promise<unknown> => post(`/events/${id}/rsvp`), [post]);
  const unrsvp = useCallback((id: string): Promise<unknown> => del(`/events/${id}/rsvp`), [del]);
  /** Alias of `rsvp` — reads better at compact call sites (community event cards). */
  const attend = rsvp;
  const toggleSave = useCallback((id: string): Promise<{ saved: boolean }> => post(`/events/${id}/save`), [post]);
  const create = useCallback(
    (body: CreateEventBody): Promise<{ eventId: string }> => post('/events', body),
    [post],
  );
  const update = useCallback((id: string, body: UpdateEventBody): Promise<unknown> => patch(`/events/${id}`, body), [patch]);
  const publish = useCallback((id: string): Promise<unknown> => post(`/events/${id}/publish`), [post]);
  const cancel = useCallback((id: string): Promise<unknown> => post(`/events/${id}/cancel`), [post]);

  /** Discover rails, five per event type, with a total for each — the "browse" view. */
  const sections = useCallback(
    (): Promise<{ sections: { eventType: EventType; total: number; items: ApiEventCard[] }[] }> =>
      get('/events/sections'),
    [get],
  );
  const attendees = useCallback(
    (id: string, cursor?: string): Promise<{ attendees: ApiAttendee[]; nextCursor?: string }> =>
      get(`/events/${id}/attendees${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
    [get],
  );
  /**
   * The .ics body as text. The route sets a `text/calendar` content type, so the
   * shared JSON client would choke — this one goes through fetch directly.
   */
  const calendarIcs = useCallback((id: string): Promise<string> => getText(`/events/${id}/calendar.ics`), [getText]);
  const report = useCallback(
    (id: string, reason: string, detail?: string): Promise<unknown> =>
      post(`/events/${id}/report`, detail ? { reason, detail } : { reason }),
    [post],
  );

  return {
    listEvents,
    listByCommunity,
    getEventDetail,
    rsvp,
    unrsvp,
    attend,
    toggleSave,
    create,
    update,
    publish,
    cancel,
    sections,
    attendees,
    calendarIcs,
    report,
  };
}
