## Stage 6 — Events

### Event lifecycle

An event's externally-visible `status` is **always re-derived at read time** from the stored `status` column plus the clock — reads never trust a possibly-stale materialized value. Possible values of the derived status:

- `draft` — stored verbatim. Only the creator can see a draft (in list/sections/detail/attendees/ics); it is invisible to everyone else and cannot be RSVP'd, saved, or reported.
- `upcoming` — stored status is `upcoming` and `now < startAt`.
- `live` — stored status is `upcoming` (never re-written by clients) and `startAt <= now < endAt`. Materialized to `live` in the DB by a scheduled job at `startAt`, but reads re-derive it independent of whether that job has run yet.
- `past` — `endAt <= now`. Materialized to `past` by a scheduled job at `endAt`; reads re-derive it regardless.
- `cancelled` — stored verbatim and terminal. Set only by `POST /events/:id/cancel` (or moderator removal). A cancelled event remains visible (renders as "Cancelled") but is excluded from default discovery chips.

`isFull` is a **separate derived boolean**, never a status value: `capacity != null && attendeeCount >= capacity`. An event can be `upcoming`/`live` and simultaneously `isFull: true`.

Server-side scheduled jobs (creator-transparent, no client action needed):

- At `startAt`: status flips `upcoming → live`.
- At `endAt`: status flips `upcoming|live → past`.
- At `startAt − 24h`: an `event.reminder` notification event fires to attendees (skipped if the event is cancelled, a draft, or already started).

Editing `startAt`/`endAt` on a non-draft event reschedules these jobs; cancelling cancels them.

---

### Discovery

#### `GET /api/v1/events/sections`

**Auth:** Bearer required (default).

Curated discover-tab rails, one per fixed event type bucket, each capped at 5 items ordered by soonest start time. Backing filter: visible to viewer, not cancelled, not yet ended (`endAt > now`).

**Query params:** none.

**Response `200`:**

```json
{
  "sections": [
    {
      "eventType": "mega_event",
      "total": 12,
      "items": [
        {
          "eventId": "018f2f3a-...",
          "title": "Hatch Founders Summit",
          "startAt": "2026-08-01T09:00:00.000Z",
          "endAt": "2026-08-01T17:00:00.000Z",
          "timezone": "Asia/Kolkata",
          "venue": "Bangalore International Centre",
          "priceType": "paid",
          "posterMediaId": "018f2f3b-...",
          "status": "upcoming",
          "isFull": false,
          "attendeeCount": 340,
          "capacity": 500,
          "communityId": null,
          "isAttending": false,
          "isSaved": true
        }
      ]
    },
    { "eventType": "cohort", "total": 0, "items": [] },
    { "eventType": "ama", "total": 3, "items": [] },
    { "eventType": "workshop", "total": 7, "items": [] },
    { "eventType": "career", "total": 1, "items": [] }
  ]
}
```

`eventType` bucket order is fixed: `mega_event, cohort, ama, workshop, career` (note: `other` is a valid event type at creation time but never gets its own section rail).

**Errors:** none beyond the standard 401.

---

#### `GET /api/v1/events`

**Auth:** Bearer required (default).

Main discovery/list endpoint. Two independent filter planes apply together: **scope+chip** (which events, by time/ownership) and the **Filter-1 params** (category/type/price/community/company). Cursor pagination (opaque base64url keyset on `(startAt, id)`, or `(startAt DESC, id DESC)` when the chip sorts descending).

**Query params:**

| Param         | Type                                               | Notes                                                                                                                                                                                                                                                                                                           |
| ------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scope`       | `discover` \| `mine`                               | Default `discover`. `discover` = all visible events matching the chip's time window, excluding drafts (unless you're the creator) and cancelled events. `mine` = events you created **or** are actively attending, drafts included when you're the creator, cancelled included.                                 |
| `chip`        | `all` \| `live` \| `upcoming` \| `past` \| `saved` | Default `all`. `all` = `endAt > now` (upcoming + live, sorted ascending). `live` = `startAt <= now < endAt`. `upcoming` = `startAt > now`. `past` = `endAt <= now` (sorted **descending**, most recently ended first). `saved` = bookmarked by viewer, any time/status, cancelled included (sorted descending). |
| `category`    | one of `EVENT_CATEGORIES` (below)                  | optional                                                                                                                                                                                                                                                                                                        |
| `eventType`   | one of `EVENT_TYPES` (below)                       | optional                                                                                                                                                                                                                                                                                                        |
| `priceType`   | `free` \| `paid`                                   | optional                                                                                                                                                                                                                                                                                                        |
| `communityId` | uuid                                               | optional. Viewer must be able to see that community (public, or an active member if private) or `403`/`404`.                                                                                                                                                                                                    |
| `companyId`   | uuid                                               | optional (Stage 8 company-events tab)                                                                                                                                                                                                                                                                           |
| `cursor`      | opaque string                                      | omit for page 1                                                                                                                                                                                                                                                                                                 |
| `limit`       | int 1–50                                           | default 20                                                                                                                                                                                                                                                                                                      |

`EVENT_CATEGORIES`: `technology, business, design, marketing, career, education, networking, other`
`EVENT_TYPES`: `mega_event, cohort, ama, workshop, career, other`

**Response `200`:**

```json
{
  "items": [
    {
      "eventId": "018f2f3a-...",
      "title": "React Native Deep-Dive Workshop",
      "startAt": "2026-07-20T10:00:00.000Z",
      "endAt": "2026-07-20T13:00:00.000Z",
      "timezone": "Asia/Kolkata",
      "venue": null,
      "priceType": "free",
      "posterMediaId": null,
      "status": "upcoming",
      "isFull": false,
      "attendeeCount": 48,
      "capacity": 100,
      "communityId": "018f2a11-...",
      "isAttending": true,
      "isSaved": false
    }
  ],
  "nextCursor": "MjAyNi0wNy0yMFQxMDowMDowMC4wMDBafDAxOGYyZjNhLS4uLg"
}
```

When `nextCursor` is absent there is no further page.

**No-match fallback:** if `scope=discover`, it's page 1 (no `cursor`), at least one Filter-1 param (`category`/`eventType`/`priceType`/`communityId`) was supplied, and zero items matched, the response instead includes a `recommendations` array (up to 10 upcoming visible events, ignoring the Filter-1 params) alongside an empty `items`:

```json
{ "items": [], "nextCursor": null, "recommendations": [/* up to 10 event cards */] }
```

**Errors:**

- `404` — `communityId` given but that community doesn't exist / is soft-deleted
- `403` — `communityId` given but it's a private community and viewer isn't an active member
- `422` — invalid `cursor`, or an invalid enum value for `category`/`eventType`/`priceType`/`chip`/`scope`

---

### Event Detail & Attendees

#### `GET /api/v1/events/:id`

**Auth:** Bearer required (default). Creator can view their own draft; everyone else gets `404` on a draft.

Full event detail: card fields + description/speakers/guidelines/tags/creator/community/attendee preview/viewer flags/edit permission/share link.

**Path params:** `id` — event UUID.

**Response `200`:**

```json
{
  "eventId": "018f2f3a-...",
  "title": "React Native Deep-Dive Workshop",
  "startAt": "2026-07-20T10:00:00.000Z",
  "endAt": "2026-07-20T13:00:00.000Z",
  "timezone": "Asia/Kolkata",
  "venue": null,
  "priceType": "free",
  "posterMediaId": null,
  "status": "upcoming",
  "isFull": false,
  "attendeeCount": 48,
  "capacity": 100,
  "communityId": "018f2a11-...",
  "description": "Hands-on session covering Expo Router, Reanimated 3 and offline-first patterns.",
  "language": "English",
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "category": "technology",
  "eventType": "workshop",
  "speakers": [
    {
      "name": "Aditi Rao",
      "company": "Hatch",
      "designation": "Staff Engineer",
      "intro": "RN performance specialist"
    }
  ],
  "guidelines": ["Camera on for breakout rooms", "Bring a laptop with Node 22 installed"],
  "tags": ["react-native", "mobile", "workshop"],
  "creator": {
    "id": "018f1a00-...",
    "username": "aditirao",
    "firstName": "Aditi",
    "lastName": "Rao",
    "avatarUrl": "https://cdn.hatch.app/avatars/....jpg",
    "headline": "Staff Engineer @ Hatch",
    "isVerified": true
  },
  "community": {
    "id": "018f2a11-...",
    "name": "Mobile Devs India",
    "profileMediaId": "018f2a12-..."
  },
  "attendeePreview": [
    {
      "id": "018f...",
      "username": "priyaS",
      "firstName": "Priya",
      "lastName": "S",
      "avatarUrl": null,
      "headline": "iOS Dev",
      "isVerified": false
    }
  ],
  "isAttending": true,
  "isSaved": false,
  "canEdit": false,
  "shareUrl": "hatch://events/018f2f3a-..."
}
```

`community` is `null` for standalone events. `attendeePreview` is up to 3 earliest-joined attendees. `canEdit` is `true` for the creator, or for a community admin when the event belongs to a community.

**Errors:**

- `404` — event doesn't exist, is soft-deleted, is a draft you don't own, or belongs to a private community you can't see

---

#### `GET /api/v1/events/:id/attendees`

**Auth:** Bearer required (default). Same visibility rule as detail (draft only visible to creator).

Paginated list of attendees currently in `attending` state (withdrawn RSVPs excluded), ordered by RSVP time ascending. Cursor pagination on `(createdAt, userId)`.

**Path params:** `id` — event UUID.
**Query params:** `cursor` (opaque, optional), `limit` (int 1–50, default 20).

**Response `200`:**

```json
{
  "attendees": [
    {
      "id": "018f9a10-...",
      "username": "priyaS",
      "firstName": "Priya",
      "lastName": "S",
      "avatarUrl": "https://cdn.hatch.app/avatars/....jpg",
      "headline": "iOS Developer",
      "isVerified": false
    }
  ],
  "nextCursor": "MjAyNi0wNy0xMlQwOTozMDowMC4wMDBafDAxOGY5YTEwLS4uLg"
}
```

**Errors:**

- `404` — event not found / not visible

---

#### `GET /api/v1/events/:id/calendar.ics`

**Auth:** Bearer required (default). Same visibility rule as detail.

Returns a single-event RFC-5545 `.ics` calendar file as a **direct file download**, not JSON. Response headers: `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="event.ics"`. Body is raw ICS text (`BEGIN:VCALENDAR ... END:VCALENDAR`), CRLF line endings, `STATUS:CANCELLED` when the event is cancelled. Location line uses venue if set, else the meeting URL.

**Path params:** `id` — event UUID.
**Query params:** none.

**Response `200`** (`Content-Type: text/calendar; charset=utf-8`):

```
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Hatch//Events//EN
CALSCALE:GREGORIAN
BEGIN:VEVENT
UID:018f2f3a-...@hatch.app
DTSTAMP:20260711T120000Z
DTSTART:20260720T100000Z
DTEND:20260720T130000Z
SUMMARY:React Native Deep-Dive Workshop
DESCRIPTION:Hands-on session covering Expo Router\, Reanimated 3 and offline-first patterns.
LOCATION:https://meet.google.com/abc-defg-hij
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR
```

**Errors:**

- `404` — event not found / not visible

---

### Create, Edit, Publish, Cancel

#### `POST /api/v1/events`

**Auth:** Bearer required (default). If `communityId` is given, viewer must be an active member of that community with events enabled (and `admins`-only event access requires admin/moderator role). If `companyId` is given, viewer must be an admin/moderator of that (live) company (Stage 8, recruiter-gated).

Creates an event. `status: 'published'` (default) creates it directly as `upcoming`, generates a feed post card for it, emits `event.created` (fans out to notifications/community feed), and schedules the go-live/go-past/reminder jobs. `status: 'draft'` creates it silently — no card, no event, no scheduled jobs — until it's published.

**Request body:** `createEventSchema` (`CreateEventDto`)

```json
{
  "title": "React Native Deep-Dive Workshop",
  "description": "Hands-on session covering Expo Router, Reanimated 3 and offline-first patterns.",
  "startAt": "2026-07-20T10:00:00.000Z",
  "endAt": "2026-07-20T13:00:00.000Z",
  "timezone": "Asia/Kolkata",
  "venue": null,
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "language": "English",
  "category": "technology",
  "eventType": "workshop",
  "priceType": "free",
  "capacity": 100,
  "posterMediaId": "018f2f3b-...",
  "communityId": "018f2a11-...",
  "tags": ["react-native", "mobile", "workshop"],
  "speakers": [
    {
      "name": "Aditi Rao",
      "company": "Hatch",
      "designation": "Staff Engineer",
      "intro": "RN performance specialist"
    }
  ],
  "guidelines": ["Camera on for breakout rooms", "Bring a laptop with Node 22 installed"],
  "status": "published"
}
```

Field notes:

- `title` required, 1–120 chars. `description` optional, ≤1000 chars.
- `startAt`/`endAt` required ISO 8601 datetimes; `endAt` must be after `startAt`; `startAt` must be in the future.
- `timezone` required IANA zone string (validated via `Intl`), display metadata only.
- At least one of `venue` (≤300 chars) or `meetingUrl` (must be `https://`, ≤500 chars) is required.
- `category` required enum (`EVENT_CATEGORIES`), `eventType` required enum (`EVENT_TYPES`).
- `priceType` defaults to `free` (`paid` is display-only in this version — no checkout).
- `capacity` optional positive int; omit/`null` = unlimited.
- `posterMediaId` optional uuid — must be a `ready` media asset of kind `event_poster` owned by the caller.
- `tags` ≤10 items (deduplicated), `speakers` ≤10 items, `guidelines` ≤10 items (each ≤100 chars).
- `communityId` optional uuid — makes this a community event.
- `companyId` optional uuid (Stage 8) — makes this a company event; requires recruiter role.
- `status`: `draft` or `published`, default `published`.

**Response `201`:** same shape as `GET /api/v1/events/:id` detail (see above), reflecting the event as just created.

**Errors:**

- `422` — Zod validation failure (missing venue and meetingUrl, endAt ≤ startAt, startAt in the past, bad timezone, non-https meetingUrl, etc.)
- `404` — `communityId` given but community doesn't exist; `companyId` given but company doesn't exist/is not live (`company_not_found`)
- `403` — events disabled in that community, caller not an active member, or `admins`-only event access and caller isn't admin/moderator; or caller isn't an admin/moderator of the given company; or `posterMediaId` isn't owned by the caller
- `422` — `posterMediaId` is not an `event_poster` kind, or its upload isn't `ready` yet

---

#### `POST /api/v1/events/:id/publish`

**Auth:** Creator only (community admins cannot publish someone else's draft).

Publishes a `draft` event: creates its feed post card, flips status to `upcoming`, emits `event.created`, and schedules lifecycle jobs. No-op-safe only from `draft` — calling it again is an error, not idempotent.

**Path params:** `id` — event UUID.
**Request body:** none.

**Response `200`:** full event detail (see `GET /api/v1/events/:id`), now `status: "upcoming"`.

**Errors:**

- `404` — event not found
- `403` — caller is not the creator
- `409` — event is not in `draft` status ("Only draft events can be published")
- `400` — event's `startAt` is no longer in the future

---

#### `PATCH /api/v1/events/:id`

**Auth:** Creator, or a community admin if the event belongs to a community.

Partial update. All fields optional; `communityId` and `status` cannot be changed here. Editing `startAt`, `endAt`, `venue`, or `meetingUrl` on a **non-draft** event is a "major change": it notifies attendees via `event.updated` (payload includes `changedFields`) and reschedules the go-live/go-past/reminder jobs. Edits to a draft never emit events or schedule jobs. `speakers`/`guidelines`/`tags` arrays are full-replace (send the complete list, not a diff) — omit a field entirely to leave it untouched.

**Path params:** `id` — event UUID.
**Request body:** `updateEventSchema` (`UpdateEventDto`) — any subset of:

```json
{
  "startAt": "2026-07-20T11:00:00.000Z",
  "venue": "WeWork Koramangala, Bangalore",
  "capacity": 150,
  "tags": ["react-native", "mobile"]
}
```

Other allowed fields: `title`, `description` (nullable), `endAt`, `timezone`, `meetingUrl` (nullable), `language` (nullable), `category`, `eventType`, `priceType`, `capacity` (nullable), `posterMediaId` (nullable), `companyId` (nullable, Stage 8), `speakers`, `guidelines`.

**Response `200`:** full event detail, reflecting the update.

**Errors:**

- `404` — event not found
- `403` — caller can't manage this event (not creator, not community admin); or event is past (`effectiveStatus === 'past'`, "A past event cannot be edited"); or `posterMediaId` not owned by caller; or caller isn't a recruiter for the given `companyId`
- `409` — event is `cancelled` ("A cancelled event cannot be edited")
- `422` — resulting `endAt` ≤ `startAt`; or `capacity` set below the current `attendeeCount` (`capacity_below_attendance`); or Zod validation failure; or `posterMediaId` not a `ready` `event_poster`; or `companyId` company not found

---

#### `POST /api/v1/events/:id/cancel`

**Auth:** Creator, or a community admin if the event belongs to a community.

Cancels the event (terminal). **Idempotent**: calling it again on an already-cancelled event just returns the current detail with no side effects. On the first cancellation of a non-draft event, emits `event.cancelled` (notifies attendees) and cancels all scheduled lifecycle jobs (draft events cancel silently — no notification, since nothing was ever announced).

**Path params:** `id` — event UUID.
**Request body:** none.

**Response `200`:** full event detail, `status: "cancelled"`.

**Errors:**

- `404` — event not found
- `403` — caller can't manage this event

---

### RSVP

Both RSVP endpoints serialize on a row-level lock (`SELECT ... FOR UPDATE`) on the event so concurrent RSVPs for the _same_ event can never overbook capacity (different events don't contend with each other). The `(eventId, userId)` pair is unique at the DB level, so a double-RSVP can never create two rows. An `Idempotency-Key` header is honored on both if you want request-level dedup on network retries, but the endpoints are already safely idempotent on their own: re-attending while already attending, or withdrawing while not attending, is a silent no-op success (same `attendeeCount`, no new event emitted).

#### `POST /api/v1/events/:id/rsvp`

**Auth:** Bearer required (default). Community events additionally require the same visibility as reading the event (public community, or an active member of a private one) — failing this returns `404`, not `403`, so private-community existence isn't leaked.

Attempts to RSVP the caller as attending. Capacity is checked against the row-locked live count, so a slot freed by a concurrent withdrawal becomes claimable by the next waiting request. On a genuinely new RSVP (not already attending), emits `event.rsvp` to the event creator (skipped if the creator is RSVPing to their own event).

**Path params:** `id` — event UUID.
**Request body:** none.

**Response `200`:**

```json
{ "attending": true, "attendeeCount": 49 }
```

**Errors:**

- `404` — event not found, is a draft, or (for a community event) isn't visible to the caller
- `409` — event is `cancelled` (detail: `"Event is cancelled"`)
- `409` — event has already ended, i.e. `effectiveStatus === 'past'` (detail: `"Event has ended"`)
- `409` — event is at capacity: thrown as `ConflictException('event_full')` → `status: 409`, `detail: "event_full"`. **This is the capacity-safe path the frontend should key off of to show a "Sold out" / "Event full" state.**

---

#### `DELETE /api/v1/events/:id/rsvp`

**Auth:** Bearer required (default). (Unlike `attend`, `withdraw` does not re-check community visibility — only the cancelled/past/draft guards apply.)

Withdraws the caller's RSVP. Decrements `attendeeCount` and emits `event.withdrawn` only if the caller was actually in `attending` state; withdrawing when not attending is a silent no-op.

**Path params:** `id` — event UUID.
**Request body:** none.

**Response `200`:**

```json
{ "attending": false, "attendeeCount": 48 }
```

**Errors:**

- `404` — event not found or is a draft
- `409` — event is `cancelled` (detail: `"Event is cancelled"`)
- `409` — event has already ended (detail: `"Event has ended"`)

---

### Save & Report

#### `POST /api/v1/events/:id/save`

**Auth:** Bearer required (default). Same community-visibility rule as RSVP (private-community non-members get `404`).

Toggles a bookmark on the event. Allowed for any visible non-draft event, **including past and cancelled ones** (no time/status gate beyond "not a draft").

**Path params:** `id` — event UUID.
**Request body:** none.

**Response `200`:**

```json
{ "saved": true }
```

(`{ "saved": false }` when the call removed an existing bookmark.)

**Errors:**

- `404` — event not found, is a draft, or not visible to the caller

---

#### `POST /api/v1/events/:id/report`

**Auth:** Bearer required (default). Same visibility rule as event detail (draft only visible to creator).

Files a report against the event. Idempotent per `(reporter, event)` pair — a duplicate report from the same user returns success with a `warning` instead of erroring or double-counting. Emits `event.reported` only when a new report row was actually created (i.e. not on the duplicate path).

**Path params:** `id` — event UUID.
**Request body:** `reportEventSchema` (`ReportEventDto`)

```json
{
  "reason": "Misleading event details",
  "detail": "Listed as free but attendees are being asked to pay at the door."
}
```

`reason` required, 1–200 chars. `detail` optional, ≤1000 chars.

**Response `200`:**

```json
{ "success": true }
```

On a repeat report from the same user:

```json
{ "success": true, "warning": "Already reported" }
```

**Errors:**

- `404` — event not found / not visible
- `422` — Zod validation failure (empty/too-long `reason`, `detail` over 1000 chars)
