/**
 * Events — discover / my-events lists, detail, RSVP, save, create / edit,
 * publish / cancel, attendees, .ics export. Ported from the Expo app's
 * `lib/events.ts` and reconciled against the live backend
 * (`backend/src/modules/events` — `events.controller`).
 *
 *   GET    /events?scope=&chip=&category=&eventType=&priceType=&communityId=&cursor=
 *   GET    /events/sections                       → { sections: [{eventType,total,items}] }
 *   GET    /events/:id                            → detail
 *   GET    /events/:id/attendees?cursor=          → { attendees, nextCursor }
 *   GET    /events/:id/calendar.ics               → text/calendar (getText)
 *   POST   /events            { …CreateEventBody } → { eventId }
 *   PATCH  /events/:id        { …UpdateEventBody }
 *   POST   /events/:id/publish
 *   POST   /events/:id/cancel
 *   POST   /events/:id/rsvp                       → { attending, attendeeCount }
 *   DELETE /events/:id/rsvp                       → { attending, attendeeCount }
 *   POST   /events/:id/save                       → { saved }
 *   POST   /events/:id/report  { reason, detail? }
 *
 * `client` is the object from `useApi()`.
 */

export const EVENT_CHIPS = ['all', 'live', 'upcoming', 'past', 'saved']
export const EVENT_CHIP_LABELS = {
  all: 'All',
  live: 'Live',
  upcoming: 'Upcoming',
  past: 'Past',
  saved: 'Saved',
}

export const EVENT_CATEGORIES = [
  'technology', 'business', 'design', 'marketing', 'career', 'education', 'networking', 'other',
]
export const EVENT_CATEGORY_LABELS = {
  technology: 'Technology', business: 'Business', design: 'Design', marketing: 'Marketing',
  career: 'Career', education: 'Education', networking: 'Networking', other: 'Other',
}

export const EVENT_TYPES = ['mega_event', 'cohort', 'ama', 'workshop', 'career', 'other']
export const EVENT_TYPE_LABELS = {
  mega_event: 'Mega Event', cohort: 'Cohort', ama: 'AMA', workshop: 'Workshop',
  career: 'Career', other: 'Other',
}

// No poster URL on the DTO — derive a stable gradient from the id.
const POSTERS = [
  'linear-gradient(135deg,#6366F1,#8B5CF6)',
  'linear-gradient(135deg,#F43F5E,#F97316)',
  'linear-gradient(135deg,#0EA5E9,#22C55E)',
  'linear-gradient(135deg,#F59E0B,#EAB308)',
  'linear-gradient(135deg,#8B5CF6,#EC4899)',
  'linear-gradient(135deg,#14B8A6,#0EA5E9)',
]
export function posterFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return POSTERS[h % POSTERS.length]
}

const dt = (iso) => new Date(iso)
export const fmtDate = (iso) => dt(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
export const fmtTime = (iso) => dt(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
export const fmtBadgeDate = (iso) => dt(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function fmtDuration(startISO, endISO) {
  const mins = Math.max(0, Math.round((dt(endISO).getTime() - dt(startISO).getTime()) / 60000))
  if (!mins) return ''
  if (mins < 60) return `${mins} mins`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

function personName(p) {
  if (!p) return 'Someone'
  const full = [p.firstName, p.lastName].filter(Boolean).join(' ').trim()
  return full || p.username || 'Someone'
}

function seatsLabel(capacity, attendeeCount, isFull) {
  if (capacity == null) return 'Open capacity'
  if (isFull) return 'Event full'
  return `${Math.max(0, capacity - attendeeCount)} seats left`
}

/** ApiEventCard → the props the web `EventCard` component already renders. */
export function mapEventCard(e) {
  const isCommunity = e.communityId != null
  return {
    id: e.eventId,
    title: e.title,
    section: isCommunity ? 'community' : 'hatch',
    poster: posterFor(e.eventId),
    posterHeadline: e.title,
    posterKicker: null,
    posterDateBadge: fmtBadgeDate(e.startAt),
    posterTimeBadge: fmtTime(e.startAt),
    dateLine: `${fmtDate(e.startAt)} · ${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    venue: e.venue ?? 'Online',
    isFree: e.priceType === 'free',
    status: e.status,
    isFull: e.isFull ?? false,
    attendeeCount: e.attendeeCount ?? 0,
    capacity: e.capacity ?? null,
    attendeesLabel: e.capacity != null ? `${e.attendeeCount}/${e.capacity} going` : `${e.attendeeCount} going`,
    communityId: e.communityId ?? null,
    isAttending: e.isAttending ?? false,
    isSaved: e.isSaved ?? false,
    host: { name: '', role: '' }, // list DTO has no creator; filled on detail
  }
}

/** ApiEventDetail → detail view-model. */
export function mapEventDetail(e) {
  const capacity = e.capacity ?? null
  const attendeeCount = e.attendeeCount ?? 0
  const isFull = e.isFull ?? (capacity != null && attendeeCount >= capacity)
  return {
    id: e.id ?? e.eventId,
    title: e.title,
    description: e.description ?? '',
    poster: posterFor(e.id ?? e.eventId),
    dateLabel: fmtDate(e.startAt),
    timeLabel: `${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    fullDateTime: `${fmtDate(e.startAt)}, ${fmtTime(e.startAt)} – ${fmtTime(e.endAt)}`,
    posterDateBadge: fmtBadgeDate(e.startAt),
    posterTimeBadge: fmtTime(e.startAt),
    durationLabel: fmtDuration(e.startAt, e.endAt),
    venue: e.venue ?? 'Online',
    meetingUrl: e.meetingUrl ?? '',
    isFree: e.priceType === 'free',
    priceType: e.priceType ?? 'free',
    status: e.status,
    category: e.category ?? null,
    eventType: e.eventType ?? null,
    language: e.language ?? null,
    attendeeCount,
    capacity,
    isFull,
    seatsLeft: capacity != null ? Math.max(0, capacity - attendeeCount) : null,
    seatsLabel: seatsLabel(capacity, attendeeCount, isFull),
    speakers: (e.speakers ?? []).map((s) => ({
      name: s.name,
      role: [s.designation, s.company].filter(Boolean).join(' · '),
      intro: s.intro ?? '',
    })),
    guidelines: e.guidelines ?? [],
    tags: e.tags ?? [],
    hostName: personName(e.creator),
    hostUsername: e.creator?.username ?? null,
    communityName: e.community?.name ?? null,
    communityId: e.community?.id ?? e.communityId ?? null,
    attendeeNames: (e.attendeePreview ?? []).map(personName),
    isAttending: e.isAttending ?? false,
    isSaved: e.isSaved ?? false,
    canEdit: !!e.canEdit,
    startAtISO: e.startAt,
    endAtISO: e.endAt,
    timezone: e.timezone ?? 'UTC',
  }
}

// ---- requests ------------------------------------------------------------

export function listEvents(client, { scope = 'discover', chip = 'all', category, eventType, priceType, communityId, cursor } = {}) {
  const q = new URLSearchParams({ scope, chip })
  if (category) q.set('category', category)
  if (eventType) q.set('eventType', eventType)
  if (priceType) q.set('priceType', priceType)
  if (communityId) q.set('communityId', communityId)
  if (cursor) q.set('cursor', cursor)
  return client.get(`/events?${q.toString()}`)
}

export const eventSections = (client) => client.get('/events/sections')
export const getEventDetail = (client, id) => client.get(`/events/${id}`)
export const listAttendees = (client, id, cursor) =>
  client.get(`/events/${id}/attendees${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
export const calendarIcs = (client, id) => client.getText(`/events/${id}/calendar.ics`)

export const rsvpEvent = (client, id) => client.post(`/events/${id}/rsvp`, {})
export const unrsvpEvent = (client, id) => client.del(`/events/${id}/rsvp`)
export const toggleSaveEvent = (client, id) => client.post(`/events/${id}/save`, {})
export const createEvent = (client, body) => client.post('/events', body)
export const updateEvent = (client, id, body) => client.patch(`/events/${id}`, body)
export const publishEvent = (client, id) => client.post(`/events/${id}/publish`, {})
export const cancelEvent = (client, id) => client.post(`/events/${id}/cancel`, {})
export const reportEvent = (client, id, reason, detail) =>
  client.post(`/events/${id}/report`, detail ? { reason, detail } : { reason })

/** The viewer's IANA timezone, for the create form's default. */
export function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}
