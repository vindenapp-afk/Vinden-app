# Hatch — Stage 6: Events — Implementation Plan

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§13 Events, §4.2 media, §4.3 notifications, §4.5 search, §4.6 feed, §4.7 rate-limit/idempotency/reports, §16 API catalog, §17 event catalog), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 6, §2.1.1 delayed jobs, §2.1.3 raw-SQL locking), and the prior plans [implementation_plan_stage3.md](./implementation_plan_stage3.md), [implementation_plan_stage4.md](./implementation_plan_stage4.md), [implementation_plan_stage5.md](./implementation_plan_stage5.md).
>
> **Prerequisite:** Stages 0–5 are implemented and verified (320 unit + 70 integration tests green). Relevant as-built seams this stage consumes: `PostType.event` is reserved in the schema ("body table built in Stage 6; surfaced as a card only"); `MediaKind.event_poster` + its `MEDIA_CAPS` entry (10 MB, image-only) exist since Stage 1; `NotificationCategory.events` exists but no producer maps to it yet; `community_analytics_daily.events_created`/`rsvps` columns are reserved with "Stage-6 producers" comments; `communities.events_enabled`/`event_access` toggles landed in Stage 5 (the community Events tab is an empty client stub); the dispatcher carries two placeholder routes (`event.created`/`event.rsvp` → NOTIFICATIONS) from Stage-0 synthetic tests; `DelayedJobHelper` + the SCHEDULER-queue worker (delayed + repeatable jobs by name) are the scheduled-post/reconcile machinery; `acquireCommunityRolesLock` documents the advisory-lock convention "for Stage 6's RSVP path to mirror"; `ReportEntityType.event` already exists; `src/modules/events/` exists and is empty.
>
> **Goal of Stage 6:** the full Events module — discovery (Discover / My Events) with the **two filter planes** (bottom-sheet Category/Type/Price/Community + always-visible All/Live/Upcoming/Past/Saved chips) and server-tagged section buckets; **capacity-safe RSVP/withdraw** (no overbooking under concurrent load); time-derived **lifecycle states** with delayed-job materialization + attendee reminders; create/edit/cancel for **standalone and community events** (attendees notified on major change/cancel); events surfacing as `post_type=event` **cards** in home/community feeds; `.ics` calendar export; share link; reporting into the shared `reports` table (community-scoped → moderator panel). Architecture **Phase 3** begins.
>
> **Explicitly OUT of Stage 6 scope** (later stages, seams only): **company events** (Stage 8 — the nullable `company_id` column lands now _without_ an FK or create path; Stage 8 adds both), recurring events (V2, per arch §13.6), paid-event checkout (V2 billing — `price_type='paid'` is display-only), follower-based "new event" notifications for standalone events (no follow graph until Stage 8), OpenSearch (V2), counter-drift jobs beyond the `attendee_count` arm added here (Stage 9 hardens the rest).

---

## 0. Resolved decisions (Stage 6)

| Decision                            | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Rationale                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Where the module lives**          | `src/modules/events/` (exists, empty). Services split: `events.service.ts` (CRUD + lifecycle + cancel), `rsvp.service.ts` (capacity-guarded attend/withdraw + saves), `discovery.service.ts` (list/filters/sections/detail reads).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | One owner for all `events*` tables (module-ownership rule, dev plan §1). Mirrors the Stage-5 service split by invariant domain.                                                                                                                                                                                                                                                                                     |
| **Event ↔ post-card linkage**       | `events` is the **primary** table (module-owned, own lifecycle incl. `draft`). A companion `posts` row (`post_type='event'`, `visibility='everyone'`, `community_id` copied, `status='published'`, no content text) is created **at publish time**; `events.post_id` (nullable, unique) links them. Drafts have no card.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Arch §13: "Events are also a `post_type` so they appear as feed/community/company cards" — but the event has state (capacity, lifecycle, children) a post can't carry, and the blog/portfolio child-row pattern would force events through the content module's create path. Primary-table + linked card keeps events first-class and gives cards Stage-3 machinery (reactions, comments, reposts, saves) for free. |
| **Who writes the card row**         | `ContentService.createEventCard(tx, authorId, communityId?)` — a new method exported through the **content barrel**, taking the events module's `TransactionClient` so event + card commit atomically. Card removal (moderation) reuses the existing `ContentService.moderatorDeletePost`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Posts stay content-owned (module-ownership rule); passing `tx` avoids an orphan-card window. Mirrors the Stage-5 `moderatorDeletePost` barrel precedent. Events → content is one-directional (content never imports events — it hydrates via the lib helper below).                                                                                                                                                 |
| **No `post.published` for cards**   | Card creation emits **no** `post.published`; `event.created` alone drives activity log, search, and analytics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `post.published` would double-index the event (once as a post, once as an `event` search doc), double-count community analytics `posts_created`, and write a duplicate "shared a post" activity row. Feed needs no event either — home/community feeds query `posts` live at read time (no push cache).                                                                                                             |
| **Card hydration**                  | New shared lib `src/lib/events/event-card.helper.ts`: the SQL select-fragment + row→DTO mapper for event-card fields (`title, startAt, endAt, timezone, venue, priceType, posterMediaId→CDN, effectiveStatus, attendeeCount, capacity`). Feed adds `LEFT JOIN events ev ON ev.post_id = p.id` to its raw queries (same precedent as its existing `blogs`/`portfolios` joins); content single-post read and search result hydration call the helper.                                                                                                                                                                                                                                                                                                                                                                                    | Feed already joins content-owned tables in its read-model SQL — the documented read-model exception. The lib helper keeps the DTO shape defined once (mirrors `lib/content/visibility.ts`, `lib/community/membership.ts`).                                                                                                                                                                                          |
| **Lifecycle model**                 | Stored `status` enum `draft \| upcoming \| live \| past \| cancelled` (arch §13.1). `live`/`past` are **materialized by per-event BullMQ delayed jobs** (`event-lifecycle.live` at `start_at`, `event-lifecycle.past` at `end_at`, deterministic jobIds `evlive:{id}`/`evpast:{id}`, re-scheduled on time edits) + a nightly reconcile arm that corrects missed flips. **Every read path derives the effective state from `start_at`/`end_at` + `cancelled`/`draft`** — a late job can never surface a stale state; the materialized column serves indexes, analytics, and non-request consumers. `full` is **never stored**: derived as `capacity IS NOT NULL AND attendee_count >= capacity`.                                                                                                                                        | Dev plan §2.1.1 mandates delayed jobs over polling sweepers; arch §13.3 wants a materialized value for filtering. Deriving at read gets correctness, materializing gets cheap filtering — doing both costs two tiny jobs per event. Storing `full` would make withdraw a two-table state machine for zero benefit.                                                                                                  |
| **Capacity-safe RSVP**              | Guarded transaction (arch §13.2, dev-plan risk D2): `withTransaction` → raw `SELECT … FOR UPDATE` on the event row (serializes concurrent RSVPs per event; different events never contend) → validate lifecycle (published, not past/cancelled) → read the attendee row (`attending` ⇒ idempotent 200 no-op) → capacity check against the **locked** `attendee_count` → upsert attendee (`state='attending'`) + increment count. `UNIQUE (event_id, user_id)` (the PK) kills double-RSVP at the constraint level. Withdraw: same lock, `attending`→`withdrawn` + decrement; double-withdraw is an idempotent no-op.                                                                                                                                                                                                                    | The multi-step check (idempotency + lifecycle + capacity) needs a consistent snapshot — `FOR UPDATE` is the arch's named first option and simpler than an advisory lock here because the contended resource **is** a single row. Raw SQL per the §2.1.3 Prisma/raw split.                                                                                                                                           |
| **Re-RSVP after withdraw**          | The `(event_id, user_id)` row is flipped back to `attending` (capacity re-checked under the same lock). History is not kept per-toggle — `created_at` records first RSVP, `updated_at` the last flip.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Arch models `state attending\|withdrawn` on one row; a slot freed by withdraw is genuinely re-claimable ("withdraw frees the slot").                                                                                                                                                                                                                                                                                |
| **RSVP timing rules**               | RSVP allowed while effective state is `upcoming` **or `live`** (joining an AMA mid-way is legitimate); blocked on `past`/`cancelled`/`draft`/`full`. Withdraw allowed until `past`; blocked after (arch §13.6 "RSVP/withdraw on past blocked").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Matches the edge-case list; `live` RSVP is the natural reading of "Discover shows upcoming/live".                                                                                                                                                                                                                                                                                                                   |
| **Community events — create gate**  | New lib predicate `assertCanCreateCommunityEvent(prisma, communityId, userId)` in `lib/community/membership.ts`: community exists + not deleted + `events_enabled`, caller is an **active member**, and `event_access='everyone'` ⇒ any active member / `'admins'` ⇒ admin-or-moderator.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Exactly the Stage-5 `discussion_access` semantics (`admins` admitted moderators there too) — consistency beats literalism, flagged in Appendix C. Lib placement keeps events from importing the communities module (which must import the **events** barrel for moderation — a module-level cycle otherwise).                                                                                                       |
| **Edit/cancel authorization**       | Creator always. For community events additionally **community admins** (rank via a new lib helper `getActiveCommunityRole` — same file, same no-module-import rationale). Standalone events: creator only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Arch §13: "creation/edit/cancel (by creator/admin)".                                                                                                                                                                                                                                                                                                                                                                |
| **Edit semantics**                  | No 4-hour window (that's a posts rule): editable until effective state is `past` (then 403) or `cancelled` (409). **Major-change notification**: when `start_at`/`end_at`/`venue`/`meeting_url` change, emit `event.updated` with `payload.changedFields` → attendees notified; cosmetic edits (description, tags, speakers…) re-index search but notify no one. Capacity can be raised freely; lowering below current `attendee_count` ⇒ 422. Time edits re-schedule the lifecycle + reminder delayed jobs (cancel by deterministic jobId, re-enqueue).                                                                                                                                                                                                                                                                               | "Edit (notify attendees on major change)" — the changed-fields payload lets the worker and client say _what_ changed. The capacity floor keeps `attendee_count ≤ capacity` a true invariant.                                                                                                                                                                                                                        |
| **Cancel & delete**                 | `POST /events/:id/cancel` is the only terminal action: `status='cancelled'` + `cancelled_at`, RSVP/withdraw closed, attendees notified (`event.cancelled`), search doc removed, lifecycle/reminder jobs cancelled. The **card stays** (renders "Cancelled" via hydration — cancelled events remain visible in My Events per README). There is **no public DELETE** (arch §13.5 lists none); `deleted_at` exists for the moderation path only, which soft-deletes event + card together.                                                                                                                                                                                                                                                                                                                                                | Cancel-is-terminal matches the spec's "cancel notifies attendees"; "deleted event removed from lists" maps to the moderation remove.                                                                                                                                                                                                                                                                                |
| **Discovery ordering & pagination** | Discover: effective `upcoming`/`live` only, ordered `start_at ASC, id ASC` (soonest first) with a keyset cursor — never offset. `Past` chip flips to `start_at DESC`. `Saved` chip joins `event_saves`. `scope=mine` = events I'm `attending` ∪ events I created (drafts included only for the creator), ordered upcoming-first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Cursor rule is platform-wide (§C3). Soonest-first is the only sensible discover order for time-bound content.                                                                                                                                                                                                                                                                                                       |
| **Filter planes**                   | Filter-1 (bottom sheet): `category`, `eventType`, `priceType`, `communityId` — all optional, combinable, ANDed. Filter-2 (chips): `chip=all\|live\|upcoming\|past\|saved`, **stacked on top of** Filter-1, implemented as time-predicate SQL (never the stored status column). **No-match → recommendations**: when a filtered page is empty and filters were applied, the response carries `recommendations` (top 10 upcoming discover events ignoring Filter-1).                                                                                                                                                                                                                                                                                                                                                                     | Direct transcription of arch §13.4; time-predicates keep chips correct regardless of materialization lag.                                                                                                                                                                                                                                                                                                           |
| **Section buckets**                 | `event_type` enum **is** the section: `mega_event \| cohort \| ama \| workshop \| career \| other`. `GET /events/sections` returns the five named buckets (≤5 discover-visible events each + `total`); "View all" = `GET /events?eventType=…`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | "Section groupings … are server-tagged buckets with View all" — tagging via the type the creator already picks avoids a second taxonomy. Option list flagged for product (Appendix C).                                                                                                                                                                                                                              |
| **Event visibility**                | New `eventVisibilityPredicate` (in `lib/events/event-card.helper.ts`'s sibling `lib/events/visibility.ts`): an event is visible when not deleted, not draft (unless viewer = creator), AND (`community_id IS NULL` OR community not deleted AND (public OR viewer is an active member)). Applied in discover, sections, detail, attendee list, `.ics`, and the search events bucket. The **card** side needs zero work — Stage 5's community clause in `postVisibilityPredicate` already hides private/deleted-community cards in home feed/search/single-post.                                                                                                                                                                                                                                                                        | Same shape as the Stage-5 post clause; one predicate, every event read surface. Private communities must not leak their events (mirror of the Stage-5 leak fix).                                                                                                                                                                                                                                                    |
| **Timezone handling**               | `start_at`/`end_at` stored `TIMESTAMPTZ` (UTC); `timezone` stores the creator's IANA zone (validated via `Intl.DateTimeFormat` construction — Node 22, no dependency). API returns UTC ISO-8601 + the `timezone` field; **rendering in the viewer's local timezone is a client concern** (dev plan: "Render all times in the user's local timezone (stored UTC)").                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Platform convention (TIMESTAMPTZ everywhere). The creator zone is display metadata ("7 PM IST"), not a computation input.                                                                                                                                                                                                                                                                                           |
| **`.ics` export**                   | `GET /events/:id/calendar.ics` — hand-rolled RFC-5545 text (VCALENDAR/VEVENT: `UID {id}@hatch.app`, `DTSTAMP`, `DTSTART`/`DTEND` in UTC `Z` form, `SUMMARY`, `DESCRIPTION`, `LOCATION` = venue or meeting URL, `STATUS:CONFIRMED\|CANCELLED`), with RFC escaping (`\, \; \n`) and 75-octet line folding. `Content-Type: text/calendar` + attachment disposition. Visibility-gated like detail. **No new dependency** (Stages 3–5 precedent: zero deps added).                                                                                                                                                                                                                                                                                                                                                                          | The subset of ICS needed for a single VEVENT is ~30 lines of string building; an `ics` package is not worth the supply-chain surface.                                                                                                                                                                                                                                                                               |
| **Share**                           | Detail DTO carries `shareUrl` (`hatch://events/{id}` deep link). No dedicated share endpoint: sharing **inside** Hatch is a repost of the event card (Stage-3 machinery, free); external share is the client using `shareUrl`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Arch lists "share link" as a capability, not an endpoint; the card already participates in repost/share counters.                                                                                                                                                                                                                                                                                                   |
| **Reporting & moderation**          | `POST /events/:id/report` via `lib/reports.fileReport` (`entityType='event'`, `community_id` stamped for community events) + emit `event.reported` (routes to `[]`, consistent with `comment.reported`). The Stage-5 **moderator panel** gains an `event` arm: listed with an event snapshot; `remove` ⇒ in one flow: cancel semantics (attendees notified) + soft-delete event + `moderatorDeletePost(card)` + report `actioned`. Standalone-event reports carry `community_id = NULL` and await the global admin surface (same as standalone post reports today).                                                                                                                                                                                                                                                                    | The shared-reports pipeline is exactly why `ReportEntityType.event` was pre-seeded. Communities → events via the **events barrel** (`EventsService.moderatorRemoveEvent`) mirrors how moderation already calls the content barrel.                                                                                                                                                                                  |
| **Notifications — recipients**      | `event.rsvp` → the creator (`payload.targetUserId`, existing single-recipient arm; hourly aggregation collapses "N people are attending"). `event.updated` / `event.cancelled` / `event.reminder` → **attendees**: the worker queries `event_attendees WHERE state='attending'` in batches at consume time (unbounded set — payload-carried id lists are for bounded sets like Stage 5's ≤5 admins; querying at consume time is the fan-out worker's job, and it already owns a Prisma handle). `event.created` → active **community members** minus the creator for community events (same batch pattern); standalone events notify no one in MVP (no follower graph until Stage 8 — Appendix C). `event.withdrawn` notifies no one. **`mapCategory`: all `event.*` → `events`** — the first real producer for the reserved category. | Arch §13: "notifications (RSVP/reminder/update/new-event)". Batch-at-consume keeps request paths clean and payloads bounded; write amplification for huge communities is a known D2 risk accepted for MVP and revisited in Stage 9 (Appendix C).                                                                                                                                                                    |
| **Reminders**                       | One delayed job `event.reminder` per published event at `start_at − 24h` (jobId `evremind:{id}`; skipped when publish happens inside the window), cancelled/re-scheduled on cancel/time-edit. The SCHEDULER worker emits an `event.reminder` **domain event** → notification fan-out to attendees ("Starting soon: {title}"). Timing is product-TBD (Appendix C).                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Dev plan §2.1.1 names event reminders as a delayed-job use case explicitly. Emitting a domain event (rather than writing notifications from the scheduler) keeps all notification logic in one worker.                                                                                                                                                                                                              |
| **Analytics**                       | Extend `AnalyticsRollupWorker.columnFor`: `event.created` → `events_created`, `event.rsvp` → `rsvps` — the two reserved Stage-5 columns light up. Community id comes from `payload.communityId` (standalone events ⇒ null ⇒ existing no-op path). `event.withdrawn` has no arm (daily columns are gross counters; net attendance lives on the event row).                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The Stage-5 worker was built for exactly this: whitelist a column, done. Idempotent redelivery + race-safe upsert are inherited.                                                                                                                                                                                                                                                                                    |
| **Search**                          | Search-indexer arm: `event.created`/`event.updated` → upsert `search_documents` (`entity_type='event'`, body = title + description + venue + tags); `event.cancelled` + moderation delete → remove the doc. Global search gains an **events bucket** (FTS over `entity_type='event'`, filtered by `eventVisibilityPredicate` + effective upcoming/live) and `type=events` paging.                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Arch §17: search consumes `event.*`. Events are FTS-shaped (title/description prose), unlike the trgm choice for people/communities.                                                                                                                                                                                                                                                                                |
| **`attendee_count` reconciliation** | `SchedulerWorker.reconcileCounters()` gains an events arm: recompute from `event_attendees WHERE state='attending'`; the same nightly job also runs the lifecycle catch-up UPDATE (`upcoming→live→past` where times have passed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | C4 rule: every denormalized counter gets a reconciliation job in the stage that introduces it.                                                                                                                                                                                                                                                                                                                      |
| **Zod / client contract**           | `postType: z.enum(['text','media'])` in `post.schema.ts` is **unchanged** — clients can never author an event card through `POST /posts`; cards are system-created at publish.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The card is a projection of the event, not user content.                                                                                                                                                                                                                                                                                                                                                            |

---

## 1. Where this plugs into the existing codebase

Stage 6 follows the established module conventions. It must **touch these existing files** (all confirmed present):

| Existing file                                               | Change required                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                      | New enums (`EventCategory`, `EventType`, `EventPriceType`, `EventStatus`, `EventAttendeeState`); new models `Event`, `EventSpeaker`, `EventGuideline`, `EventTag`, `EventAttendee`, `EventSave`; `events.post_id` unique nullable link (WS1).                                      |
| `src/lib/domain/events/event-envelope.ts`                   | Add `event.created/updated/cancelled/rsvp/withdrawn/reminder/reported` + payload conventions (WS2.1).                                                                                                                                                                              |
| `src/workers/dispatcher.worker.ts`                          | **Replace the two Stage-0 placeholder routes** (`event.created`/`event.rsvp` → NOTIFICATIONS only) with the full Stage-6 routing incl. ANALYTICS / ACTIVITY_LOG / SEARCH_INDEXER (WS2.2).                                                                                          |
| `src/workers/notification-fan-out.worker.ts`                | `event.rsvp` single-recipient arm; batch multi-recipient arms for `event.created` (community members) and `event.updated`/`cancelled`/`reminder` (attendees); `displayTextFor` entries; `mapCategory: event.* → 'events'` (WS2.3).                                                 |
| `src/modules/profile/activity-log.worker.ts`                | Arms: `event.created` → "Created an event"; `event.rsvp` → "Attending an event" (WS2.3).                                                                                                                                                                                           |
| `src/workers/analytics-rollup.worker.ts`                    | `columnFor`: `event.created`→`events_created`, `event.rsvp`→`rsvps` (payload-carried communityId; the reserved columns) (WS8.2).                                                                                                                                                   |
| `src/workers/scheduler.worker.ts`                           | Job arms `event-lifecycle.live` / `event-lifecycle.past` / `event.reminder` (delegating to `EventsService`, imported from the service file per the documented cycle-avoidance precedent); `reconcileCounters()` gains the `attendee_count` + lifecycle catch-up arms (WS5, WS8.3). |
| `src/lib/queue/job-names.ts`                                | `EVENT_GO_LIVE_JOB`, `EVENT_GO_PAST_JOB`, `EVENT_REMINDER_JOB` constants (WS5.1).                                                                                                                                                                                                  |
| `src/workers/search-indexer.worker.ts`                      | `event.created`/`updated` upsert + `event.cancelled` removal arm (reads the `events` row like it already reads `posts`) (WS7.3).                                                                                                                                                   |
| `src/modules/search/search.service.ts`                      | Events bucket in global search + `type=events` paging, gated by `eventVisibilityPredicate` (WS7.3).                                                                                                                                                                                |
| `src/modules/feed/feed.service.ts`                          | `LEFT JOIN events ev ON ev.post_id = p.id` + event-card columns in `home()` **and** `communityFeed()`; card DTO gains the `event` object via the lib helper (WS7.1).                                                                                                               |
| `src/modules/content/content.service.ts` + `index.ts`       | New `createEventCard(tx, authorId, communityId?)` exported through the barrel; `getPost` gains the event-card hydration branch (lib helper) (WS3.3, WS7.1).                                                                                                                        |
| `src/lib/community/membership.ts`                           | Add `assertCanCreateCommunityEvent` + `getActiveCommunityRole` (WS3.2).                                                                                                                                                                                                            |
| `src/modules/communities/moderation.service.ts` (+ schemas) | Moderator panel handles `entityType='event'` reports: snapshot hydration + `remove` ⇒ `EventsService.moderatorRemoveEvent` via the **events barrel** (WS7.4).                                                                                                                      |
| `src/app.module.ts`                                         | Import `EventsModule`.                                                                                                                                                                                                                                                             |
| `prisma/seed.ts`                                            | Demo events across every state (WS9.1).                                                                                                                                                                                                                                            |
| `test/factories/prisma-mock.factory.ts`                     | Add `event`, `eventAttendee`, `eventSave`, … model mocks.                                                                                                                                                                                                                          |
| `test/integration/migration.test.ts`                        | Assert Stage-6 tables/CHECKs/indexes + re-assert the Stage-3 FTS guard.                                                                                                                                                                                                            |
| `package.json`                                              | **No new dependencies.**                                                                                                                                                                                                                                                           |

**Confirmed already in place (no work needed, listed to prevent re-building):** `PostType.event` enum value; `MediaKind.event_poster` + `MEDIA_CAPS` (≤10 MB image — arch §13.6's poster cap already enforced by `POST /media/presign`/`complete`); `NotificationCategory.events` + its `UserNotificationSettings` toggle + `isCategoryEnabled`/unread-counter plumbing; `community_analytics_daily.events_created`/`rsvps` columns; `communities.events_enabled`/`event_access` columns; `ReportEntityType.event`; `lib/reports` helper; `IdempotentEventHandler` base; `withTransaction`/raw-query helpers + UUIDv7 `generateId`; `DelayedJobHelper` (delay + deterministic-jobId cancel); the SCHEDULER single-worker-by-job-name pattern; notification aggregation + WS badge push; `postVisibilityPredicate` community clause (hides private-community **cards** everywhere already); global auth/onboarding guards, idempotency + rate-limit interceptors, Zod/OpenAPI pipeline.

> **Boundary rules (ESLint-enforced):**
>
> - `EventsModule` owns all `events*` tables. Other modules read event state only through `src/lib/events/` helpers (SQL-level shared-lib exception, per the Stage-4/5 precedent) — never by importing events services. The **one** service-level edge into events is communities-moderation → events **barrel** (`moderatorRemoveEvent`), mirroring moderation → content.
> - `EventsModule` imports **barrels only**: `@modules/content` (`ContentService.createEventCard`). It must **not** import the communities module (communities imports the events barrel — importing back is a cycle); community gates go through `lib/community/membership.ts`.
> - Feed's raw-SQL `LEFT JOIN events` is the documented read-model exception (identical to its existing `blogs`/`portfolios` joins).
> - `SchedulerWorker` imports `EventsService` from the service file, not the barrel (same import-cycle note as its existing `ContentService` import).

---

## 2. Workstream dependency graph

```
WS0: Pre-flight (placeholder dispatcher routes audit, factory prep)
        │
        ▼
WS1: Schema & migrations ──► WS2: Domain events, dispatcher & worker arms
                                      │
                    ┌─────────────────┼─────────────────────┐
                    ▼                 ▼                     ▼
        WS3: Events core         WS4: RSVP, withdraw   (WS2 arms testable with
        (create/publish/edit/     & saves (capacity     synthetic events
         cancel + card + gates)   guarded tx)           immediately)
                    └────────────┬────┘
                                 ▼
                    WS5: Lifecycle jobs & reminders
                         (delayed jobs + reconcile catch-up)
                                 │
                                 ▼
                    WS6: Discovery & filtering (two planes,
                         sections, recommendations, My Events,
                         visibility predicate)
                                 │
                                 ▼
                    WS7: Surface integration (feed cards, single-post
                         read, search, .ics, share, report + moderator
                         panel arm)
                                 │
                                 ▼
                    WS8: Analytics arms + reconciliation
                                 │
                                 ▼
                    WS9: Seed + tests + verification + exit gate
```

WS0→WS2 are sequential and block everything. WS3 and WS4 parallelize (same module, different services and invariants). WS5 needs WS3 (publish enqueues the jobs). WS6 needs WS3/WS4 state to filter. WS7 needs WS3 (cards exist) and touches feed/content/search/communities. WS8 needs WS2 + producers. WS9 last.

---

## WS0 — Pre-flight

No shipped-code bugs block this stage (the Stage-5 readiness review closed its debts), but two audits come first, as their own commit:

### WS0.1 — Retire the placeholder `event.*` routes safely

`dispatcher.worker.ts` has routed `event.created`/`event.rsvp` → `[QUEUES.NOTIFICATIONS]` since Stage 0 as synthetic-test fixtures, and the fan-out worker treats them as _unhandled_ (debug-log + return). Grep `test/` + `src/` for synthetic `event.created`/`event.rsvp` emissions (canary/event-bus tests) and pin what depends on the current no-op behavior, so WS2's real routing doesn't silently change an existing test's expectations. Update those tests to use `sample.test_event` where they only need "a routed event".

### WS0.2 — Note-only checks (no code)

- `src/modules/events/` is empty — WS3 populates it (no scaffolding conflicts).
- **Migration lesson (Stages 4 & 5, twice now):** when the WS1 migration is generated, diff-check it for auto-generated `DROP`s of raw-SQL objects (`search_documents.tsv`, its GIN index, `post_tags_tag_trgm_idx`). Author via `prisma migrate diff` + hand-review; `migration.test.ts` guards this — keep it green.
- The Stage-5 seed's "YC W26 Batch" private community + "Student Founders" public community are the natural hosts for seeded community events (WS9.1) — no new community scaffolding needed.

**Done when:** the synthetic-event audit is committed (tests reference `sample.test_event`), and the grep results are recorded in the WS2 commit message.

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

**Depends on:** WS0.

### WS1.1 — Enums

```prisma
enum EventCategory {
  technology
  business
  design
  marketing
  career
  education
  networking
  other

  @@map("event_category")      // option list TBD — Appendix C
}

// The event_type IS the Discover section bucket (server-tagged, §0).
enum EventType {
  mega_event
  cohort
  ama
  workshop
  career
  other

  @@map("event_type")          // option list TBD — Appendix C
}

enum EventPriceType {
  free
  paid                          // display-only in V1; checkout is V2 billing

  @@map("event_price_type")
}

enum EventStatus {
  draft
  upcoming                      // set at publish
  live                          // materialized by delayed job; reads always re-derive
  past                          // materialized by delayed job; reads always re-derive
  cancelled

  @@map("event_status")
}

enum EventAttendeeState {
  attending
  withdrawn

  @@map("event_attendee_state")
}
```

### WS1.2 — `Event` + child tables

```prisma
model Event {
  id            String          @id @db.Uuid
  creatorId     String          @map("creator_id") @db.Uuid
  communityId   String?         @map("community_id") @db.Uuid
  companyId     String?         @map("company_id") @db.Uuid // Stage-8 seam: no FK, no create path yet
  postId        String?         @unique @map("post_id") @db.Uuid // card link; set at publish
  title         String          @db.VarChar(120)
  description   String?         @db.VarChar(1000)
  posterMediaId String?         @map("poster_media_id") @db.Uuid
  startAt       DateTime        @map("start_at") @db.Timestamptz()
  endAt         DateTime        @map("end_at") @db.Timestamptz()
  timezone      String          @db.VarChar(64) // creator's IANA zone (display metadata)
  venue         String?         @db.VarChar(300)
  meetingUrl    String?         @map("meeting_url") @db.VarChar(500)
  language      String?         @db.VarChar(40)
  category      EventCategory
  eventType     EventType       @map("event_type")
  priceType     EventPriceType  @default(free) @map("price_type")
  capacity      Int?            // NULL = unlimited
  attendeeCount Int             @default(0) @map("attendee_count")
  status        EventStatus     @default(draft)
  cancelledAt   DateTime?       @map("cancelled_at") @db.Timestamptz()
  createdAt     DateTime        @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt     DateTime        @updatedAt @map("updated_at") @db.Timestamptz()
  deletedAt     DateTime?       @map("deleted_at") @db.Timestamptz() // moderation removal only

  speakers   EventSpeaker[]
  guidelines EventGuideline[]
  tags       EventTag[]
  attendees  EventAttendee[]
  saves      EventSave[]

  @@index([status, startAt])            // discover default scan
  @@index([communityId, startAt])       // community events tab
  @@index([creatorId, startAt(sort: Desc)])
  @@map("events")
}

model EventSpeaker {
  eventId     String  @map("event_id") @db.Uuid
  ordinal     Int
  name        String  @db.VarChar(80)
  company     String? @db.VarChar(80)
  designation String? @db.VarChar(80)
  intro       String? @db.VarChar(100)

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@id([eventId, ordinal]) // atomic clear + batch-insert-by-ordinal (portfolio-blocks pattern)
  @@map("event_speakers")
}

model EventGuideline {
  eventId String @map("event_id") @db.Uuid
  ordinal Int
  text    String @db.VarChar(100) // arch §13.1: ≤100 (communities' is 300 — different spec)

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@id([eventId, ordinal])
  @@map("event_guidelines")
}

model EventTag {
  eventId String @map("event_id") @db.Uuid
  tag     String @db.VarChar(40)

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@id([eventId, tag]) // ≤10 tags (app-enforced, mirrors post_tags)
  @@index([tag])
  @@map("event_tags")
}

model EventAttendee {
  eventId   String             @map("event_id") @db.Uuid
  userId    String             @map("user_id") @db.Uuid
  state     EventAttendeeState @default(attending)
  createdAt DateTime           @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime           @updatedAt @map("updated_at") @db.Timestamptz()

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([eventId, userId]) // UNIQUE (event_id, user_id) — double-RSVP killed at the constraint
  @@index([userId, state]) // "My Events" read
  @@map("event_attendees")
}

model EventSave {
  eventId   String   @map("event_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  event Event @relation(fields: [eventId], references: [id], onDelete: Cascade)
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([eventId, userId])
  @@index([userId]) // "Saved" chip
  @@map("event_saves")
}
```

(`User` gains the two back-relations; no column changes.)

### WS1.3 — Migration + appended raw SQL

1. Author via `prisma migrate diff` → `prisma/migrations/…_stage6_events/` — then **hand-review** per WS0.2 (no FTS/trgm drops).
2. Append raw SQL:

```sql
-- Validation invariants the schema language can't express (arch §13.6)
ALTER TABLE "events" ADD CONSTRAINT chk_event_time_order  CHECK ("end_at" > "start_at");
ALTER TABLE "events" ADD CONSTRAINT chk_event_capacity    CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "events" ADD CONSTRAINT chk_event_attendee_ct CHECK ("attendee_count" >= 0);
```

**Done when:** `npx prisma migrate deploy` applies on fresh testcontainers Postgres **and** the local dev DB; `migration.test.ts` extended to assert the three CHECKs, the `post_id` unique, and the `(status, start_at)` index — and re-assert the Stage-3 FTS guard.

---

## WS2 — Domain events, dispatcher & worker arms

**Depends on:** WS1.

### WS2.1 — Extend `DomainEventType` (`src/lib/domain/events/event-envelope.ts`)

```ts
  // Stage 6: Events
  // All event.* carry payload.eventId (== entity_id), payload.eventTitle, and
  //   payload.communityId (null for standalone) so workers never re-query for
  //   display text or analytics scoping.
  // event.rsvp carries payload.targetUserId (creator — single-recipient arm).
  // event.updated carries payload.changedFields: string[] (major-change notify).
  // event.created / event.updated / event.cancelled / event.reminder fan out to
  //   UNBOUNDED recipient sets (community members / attendees) — the worker
  //   queries recipients at consume time in batches; ids never ride the payload.
  | 'event.created'
  | 'event.updated'      // major change only (start/end/venue/meeting_url)
  | 'event.cancelled'
  | 'event.rsvp'
  | 'event.withdrawn'
  | 'event.reminder'     // emitted by the SCHEDULER worker at start_at − 24h
  | 'event.reported'
```

(The Stage-0 placeholder comment block for `event.created`/`event.rsvp` — if any — is replaced; the types themselves are new to the union.)

### WS2.2 — Dispatcher routes (`dispatcher.worker.ts`)

Replace the two placeholder routes with:

```ts
// Stage 6: Events
['event.created',   [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.SEARCH_INDEXER, QUEUES.ANALYTICS]],
['event.updated',   [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
['event.cancelled', [QUEUES.NOTIFICATIONS, QUEUES.SEARCH_INDEXER]],
['event.rsvp',      [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG, QUEUES.ANALYTICS]],
['event.withdrawn', []],   // net attendance lives on the event row; daily analytics are gross
['event.reminder',  [QUEUES.NOTIFICATIONS]],
['event.reported',  []],   // moderation reads the reports table (MVP, same as comment.reported)
```

No new queues — everything rides existing consumers.

### WS2.3 — Notification & activity arms (`notification-fan-out.worker.ts`, `activity-log.worker.ts`)

- **Single-recipient:** add `event.rsvp` to the `payload.targetUserId` switch (creator notified; self-RSVP guard already generic; hourly aggregation collapses N attendees into one row — the Stage-1 aggregation applies unchanged because `entity_id` = the event).
- **Batch multi-recipient (new helper `fanOutToMany(recipientIds, event, category)`):** wraps the existing per-recipient path (settings filter → aggregate-or-create → counters → badge). Recipient resolution per type:
  - `event.created`: `payload.communityId` ⇒ active `community_members` minus the creator, paged 500/batch. Standalone ⇒ return (no recipients in MVP).
  - `event.updated` / `event.cancelled` / `event.reminder`: `event_attendees WHERE event_id = entity_id AND state='attending'`, paged 500/batch.
- `displayTextFor`: `event.created` → "posted a new event"; `event.rsvp` → "is attending your event"; `event.updated` → "updated an event you're attending"; `event.cancelled` → "cancelled an event you were attending"; `event.reminder` → "an event you're attending starts soon".
- `mapCategory`: `event.*` → `'events'` — first real producer for the reserved category; the settings toggle, per-category unread counters, and WS badge all light up with zero further work.
- `activity-log.worker.ts`: arms for `event.created` → "Created an event" and `event.rsvp` → "Attending an event".

**Done when:** `event-bus.test.ts` extended — `event.created` fans out to all four queues; a synthetic `event.rsvp` produces a creator notification in the **events** category and increments the `events` unread counter; redelivery of the same `event_id` is idempotent; the multi-recipient arm writes one row per attendee and skips recipients whose `events` category is disabled.

---

## WS3 — Events core (`src/modules/events/`)

**Depends on:** WS1, WS2. Parallel with WS4.

### WS3.1 — Module skeleton

```
src/modules/events/
  events.module.ts
  events.controller.ts        // full REST surface
  events.service.ts           // create/publish/edit/cancel, card link, moderatorRemoveEvent
  rsvp.service.ts             // attend/withdraw/save (WS4)
  discovery.service.ts        // list, chips+filters, sections, detail, attendees, .ics (WS6/WS7)
  schemas/event.schema.ts     // Zod: create/update/list-query/rsvp/report DTOs
  index.ts                    // barrel: EventsModule + EventsService (moderation edge)
```

All routes behind the global guards (auth + onboarding). Imports: `@modules/content` barrel (`createEventCard`), `lib/community/membership` predicates, `lib/reports`, media-validation helper, `DelayedJobHelper`.

### WS3.2 — Create (`POST /api/v1/events`)

Zod: `title` 1–120 (trimmed non-empty), `description?` ≤1000, `startAt`/`endAt` ISO (refines: `endAt > startAt`; `startAt` in the future — "create-in-past blocked"), `timezone` (IANA, validated by `Intl.DateTimeFormat` construction), `venue?` ≤300, `meetingUrl?` (Zod `.url()`, `https:` only — "invalid meeting URL"), at least one of venue/meetingUrl required, `language?`, `category`, `eventType`, `priceType` (default `free`), `capacity?` int ≥1 ("capacity≤0 validation"), `posterMediaId?` (caller-owned + `ready` + kind `event_poster` — the standard media check), `tags?` ≤10 deduped, `speakers?` ≤10 (name ≤80, intro ≤100), `guidelines?` ≤10 × ≤100, `communityId?`, `status: 'draft' | 'published'` (default `published`). `companyId` is **not** in the schema (Stage 8).

Flow:

1. `communityId` present ⇒ `assertCanCreateCommunityEvent` (community live + `events_enabled` + `event_access` gate, §0). The Stage-5 empty Events tab becomes real here.
2. One `withTransaction`: event row (UUIDv7) + speakers/guidelines by ordinal + tags. If `status='published'`: `ContentService.createEventCard(tx, userId, communityId)` → set `events.post_id`, `status='upcoming'`.
3. Post-commit (published only): emit `event.created`; enqueue the WS5 lifecycle + reminder jobs.
4. Response: full detail DTO (WS6.3 shape).

`POST /api/v1/events/:id/publish` — creator-only, drafts only (409 otherwise): same step-2 card link + step-3 side effects, re-validating `startAt` is still in the future.

### WS3.3 — Edit (`PATCH /api/v1/events/:id`)

- Authorization: creator, or community admin for community events (`getActiveCommunityRole` — §0). 404 deleted, 409 cancelled, 403 when effective state is `past`.
- Editable: everything from create **except** `communityId` (events don't move communities — same rule as posts) and `status`.
- `capacity` lowered below current `attendee_count` ⇒ 422 (`capacity_below_attendance`).
- Speakers/guidelines/tags: atomic clear + batch-insert-by-ordinal rewrite (the established pattern).
- Time changes on a published event: re-schedule `evlive:/evpast:/evremind:` delayed jobs (cancel by jobId + re-enqueue, WS5.2).
- **Major change** (`startAt`/`endAt`/`venue`/`meetingUrl` actually changed) ⇒ emit `event.updated` with `changedFields` (→ attendees notified); any other edit on a published event ⇒ `event.updated` with `changedFields: []` routed the same but the fan-out worker **skips notifications for empty changedFields** (search still re-indexes).
- Drafts: edits are silent (no events).

### WS3.4 — Cancel (`POST /api/v1/events/:id/cancel`)

Same authorization. Idempotent (already-cancelled ⇒ 200). One tx: `status='cancelled'` + `cancelledAt`. Post-commit: emit `event.cancelled` (→ attendees notified, search doc dropped), cancel the three delayed jobs. The card **stays** (renders "Cancelled"); RSVP/withdraw/save 409 from here on (save toggle-off still allowed). Terminal: no un-cancel, no edit after.

### WS3.5 — `moderatorRemoveEvent(eventId, tx?)` (events barrel, for WS7.4)

Cancel semantics (notify attendees if not already cancelled) + `deleted_at` on the event + `ContentService.moderatorDeletePost(postId)` for the card. Exposed through `index.ts` for communities-moderation only.

**Done when:** create→detail round-trips every field incl. ordered speakers/guidelines; draft is invisible to everyone but the creator and has no card; publish creates exactly one card with `post_type='event'` and links it; a member of an `event_access='admins'` community gets 403 while a moderator succeeds; `events_enabled=false` ⇒ 403; end≤start / past start / capacity 0 / http meeting URL all 422/400 at Zod; capacity-below-attendance 422; cancel is idempotent + terminal.

---

## WS4 — RSVP, withdraw & saves (`rsvp.service.ts`)

**Depends on:** WS1, WS2. Parallel with WS3. The invariant-heavy heart of the stage.

### WS4.1 — The capacity-guarded transaction

```ts
await withTransaction(this.prisma, async (tx) => {
  // 1. Lock the event row — concurrent RSVPs for this event serialize here.
  const [ev] = await tx.$queryRaw`
    SELECT id, status, start_at, end_at, capacity, attendee_count, community_id, creator_id, post_id
    FROM events WHERE id = ${eventId}::uuid AND deleted_at IS NULL
    FOR UPDATE`;
  // 2. 404 missing/deleted/draft(non-creator); 409 cancelled; 409 past (effective, time-derived)
  // 3. Existing attendee row 'attending' ⇒ idempotent success (no increment)
  // 4. Capacity: capacity IS NOT NULL AND attendee_count >= capacity ⇒ 409 event_full
  // 5. Upsert event_attendees (state='attending') + UPDATE events SET attendee_count = attendee_count + 1
});
// post-commit: emit event.rsvp { targetUserId: creatorId, communityId, eventTitle }
```

Withdraw (`DELETE /api/v1/events/:id/rsvp`): same lock; `attending` ⇒ flip to `withdrawn` + decrement + emit `event.withdrawn`; anything else ⇒ idempotent 200 ("double-withdraw ignored"); effective `past` ⇒ 409. Re-RSVP after withdraw re-runs WS4.1 (capacity re-checked — the freed slot is claimable by anyone).

Community-event RSVP requires the same **visibility** as reading it (WS6.1): private community ⇒ active members only. No membership requirement for public-community events.

### WS4.2 — Saves

`POST /api/v1/events/:id/save` — toggle (create/delete `event_saves` row; response `{ saved: boolean }`), allowed for any visible non-draft event incl. past ("save for later" is a bookmark). Feeds the `Saved` chip (WS6.2).

### WS4.3 — Attendee reads

`GET /api/v1/events/:id/attendees?cursor=&limit=` — visibility-gated; `state='attending'` only; keyset on `(created_at, user_id)`; hydrates the standard user summary (the detail screen's avatar row + "view all").

**Done when:** **the race test passes — N concurrent RSVPs against capacity C end with exactly C `attending` rows, `attendee_count = C`, and (N−C) 409 `event_full`** (real Postgres, `Promise.all`); double-RSVP is one row (constraint + idempotent path); withdraw frees a slot a new user can claim; withdraw-then-re-RSVP works; past-event RSVP and withdraw both 409; draft RSVP 404; cancelled RSVP 409; count on the row always matches `attending` rows after any interleaving.

---

## WS5 — Lifecycle jobs & reminders

**Depends on:** WS3 (publish enqueues), the Stage-3 SCHEDULER machinery.

### WS5.1 — Job wiring

`job-names.ts`: `EVENT_GO_LIVE_JOB = 'event-lifecycle.live'`, `EVENT_GO_PAST_JOB = 'event-lifecycle.past'`, `EVENT_REMINDER_JOB = 'event.reminder'`. `SchedulerWorker.process` gains the three arms, delegating to `EventsService`:

- `goLive(eventId)`: `UPDATE events SET status='live' WHERE id=? AND status='upcoming'` (guard: cancelled/deleted/re-scheduled events no-op — the WHERE is the idempotency).
- `goPast(eventId)`: `status='past' WHERE status IN ('upcoming','live')`.
- `remind(eventId)`: load the event; skip when cancelled/deleted/already-started; emit the `event.reminder` domain event (→ WS2.3 attendee fan-out).

### WS5.2 — Scheduling discipline

At publish: `scheduleAt(EVENT_GO_LIVE_JOB, {eventId}, startAt, 'evlive:'+eventId)`, same for `evpast:` at `endAt`, and `evremind:` at `startAt − 24h` **only when** that instant is still in the future. On time-edit: `cancel(jobId)` × 3 → re-enqueue with the same deterministic ids. On cancel/moderation-remove: `cancel` × 3. Deterministic ids make every re-schedule idempotent (BullMQ dedupes on jobId — the same trick as `scheduled-post.publish`).

### WS5.3 — Reads never trust the column

`effectiveStatus(event, now)` in `lib/events/visibility.ts`: `cancelled`/`draft` verbatim; else `past` when `end_at ≤ now`, `live` when `start_at ≤ now < end_at`, else `upcoming`; `isFull` derived separately. Every DTO carries `status: effectiveStatus` + `isFull`; every SQL filter uses time predicates (WS6.2). The stored column is for indexes/analytics/ops only (§0).

### WS5.4 — Nightly catch-up

`reconcileCounters()` gains: `UPDATE events SET status='past' WHERE status IN ('upcoming','live') AND end_at <= now() AND deleted_at IS NULL` and the `live` equivalent — the belt-and-braces sweep for jobs lost to a queue-Redis incident (arch §13.3's "sweeper", demoted to safety net by the delayed jobs).

**Done when:** publishing enqueues three delayed jobs with deterministic ids (asserted via the queue); firing `goLive`/`goPast` directly (simulated clock — no real waiting) flips status exactly once and no-ops on redelivery/cancelled events; a time-edit re-schedules (old jobId gone, new delay correct); reminder emits `event.reminder` exactly once and attendees receive an `events`-category notification; the catch-up UPDATE fixes a hand-stale row.

---

## WS6 — Discovery & filtering (`discovery.service.ts`)

**Depends on:** WS3/WS4 state.

### WS6.1 — `eventVisibilityPredicate` (`src/lib/events/visibility.ts`)

SQL fragment (raw, composable like `postVisibilityPredicate`): not deleted; `status <> 'draft'` OR creator = viewer; and the community clause — `community_id IS NULL` OR the community is not deleted AND (`visibility='public'` OR viewer has an active `community_members` row). Applied to: list, sections, detail, attendees, `.ics`, RSVP/save guards, and the search events bucket. Cancelled events stay _visible_ (they render "Cancelled") but are excluded from **discover** by the chip predicates below.

### WS6.2 — `GET /api/v1/events` — the two planes

Query Zod: `scope=discover|mine` (default `discover`), `chip=all|live|upcoming|past|saved` (default `all`), `category?`, `eventType?`, `priceType?`, `communityId?`, `cursor?`, `limit≤50`.

- **Scope `discover`:** visibility predicate + not cancelled + time predicate. `all` ⇒ `end_at > now()` (upcoming + live — "Discover shows upcoming/live only; past excluded"); `live` ⇒ `start_at <= now() < end_at`; `upcoming` ⇒ `start_at > now()`; `past` ⇒ `end_at <= now()` (explicit chip only); `saved` ⇒ join `event_saves` for the viewer (any time, incl. past). Order `start_at ASC, id ASC` keyset (`past` flips DESC).
- **Scope `mine`:** (`attending` via `event_attendees` ∪ creator's events, drafts creator-only, cancelled included) — the "My Events" tab; chips stack the same way.
- **Filter-1** params AND into the WHERE. `communityId` given ⇒ additionally assert the viewer may see that community's events (public, or active member) — 403 otherwise.
- **No-match → recommendations:** page 1, zero rows, ≥1 Filter-1 param ⇒ response `{ items: [], recommendations: [...] }` — top 10 discover-visible upcoming events ignoring Filter-1 ("No Events found…" + rail).
- Row shape = the **event card DTO** (lib helper) + viewer flags (`isAttending`, `isSaved`).

### WS6.3 — Detail (`GET /api/v1/events/:id`)

Visibility-gated full assembly: card fields + description, speakers (ordered — "missing speaker hides section" is client-side), guidelines, tags, language, meeting URL, venue, creator summary, community summary (id/name/icon) when hosted, attendee preview (first 3 summaries + `attendeeCount`), viewer flags (`isAttending`, `isSaved`, `canEdit`), `shareUrl` (§0), `effectiveStatus` + `isFull`. Draft ⇒ creator-only 404 otherwise.

### WS6.4 — Sections (`GET /api/v1/events/sections`)

The five server-tagged buckets (`mega_event`, `cohort`, `ama`, `workshop`, `career`): per bucket ≤5 discover-visible items + `total`; "View all" = `GET /events?eventType=…`. One grouped query (window function `ROW_NUMBER() OVER (PARTITION BY event_type ORDER BY start_at)`) — not five round-trips.

**Done when:** chips × Filter-1 combinations return provably-correct sets over a seeded matrix (incl. `saved`+`past` stacking); cursor is stable under concurrent inserts; a private community's event is invisible in discover/sections/detail to a non-member and visible to a member; `communityId` filter on a private community 403s for non-members; the no-match response carries recommendations; `mine` shows attending ∪ created with drafts only for the creator.

---

## WS7 — Surface integration (feed cards, search, `.ics`, share, reporting)

**Depends on:** WS3 (cards exist).

### WS7.1 — Feed & single-post event cards

- `src/lib/events/event-card.helper.ts`: `EVENT_CARD_SELECT` SQL fragment + `mapEventCard(row)` → `{ eventId, title, startAt, endAt, timezone, venue, priceType, posterUrl, status (effective), isFull, attendeeCount, capacity, communityId }`.
- `feed.service.ts`: `home()` + `communityFeed()` add `LEFT JOIN events ev ON ev.post_id = p.id` + the fragment's columns; the card DTO gains `event: mapEventCard(r) | null` (non-null iff `post_type='event'`). Reactions/comments/reposts on event cards already work — they're posts.
- `content.service.ts getPost`: event branch alongside the `article`/`work` branches, hydrating via the helper (single `prisma.event.findUnique` — read-only, lib-defined shape).
- Community privacy needs **zero** feed work: Stage 5's `postVisibilityPredicate` community clause already hides private-community cards.

### WS7.2 — `.ics` export + share

`GET /api/v1/events/:id/calendar.ics` per §0 (visibility-gated; cancelled events export `STATUS:CANCELLED`; drafts 404). `shareUrl` on the detail DTO. Unit-test the ICS builder against RFC escaping/folding fixtures.

### WS7.3 — Search

- `search-indexer.worker.ts`: `event.created`/`event.updated` ⇒ upsert `search_documents` (`entity_type='event'`, title-weighted body: title + description + venue + tags — reads the `events` row the way the post arm reads `posts`); `event.cancelled` ⇒ delete the doc (also covers moderation removal, which cancels first).
- `search.service.ts`: global search adds an **events** bucket (FTS over `entity_type='event'`, joined back to `events` for the visibility predicate + discover-time filter `end_at > now()`), and `type=events` paging. Result rows reuse the event card DTO.

### WS7.4 — Reporting & the moderator panel arm

- `POST /api/v1/events/:id/report { reason, detail? }` — visibility-gated; `lib/reports.fileReport` (`entityType='event'`, `communityId` stamped from the event); idempotent per reporter+entity (duplicate ⇒ success + `warning`); emits `event.reported`.
- `moderation.service.ts` (communities): panel list hydrates `event` reports with an event snapshot (title/start/creator); `remove` ⇒ `EventsService.moderatorRemoveEvent` (events barrel — WS3.5) in the same flow as `resolveReport(…, 'actioned')`; already-deleted events lazily auto-dismiss (existing behavior generalizes). Standalone-event reports (`community_id NULL`) never surface in any community panel — recorded for the future global admin surface, same as standalone post reports.

**Done when:** an event card renders in home + community feed with live `attendeeCount`/`isFull` and reactions work on it; a private community's event is absent from a non-member's search while its title matches for a member; `.ics` downloads with correct DTSTART/DTEND/escaping; report → appears in the hosting community's panel only → `remove` cancels + soft-deletes event and card (gone from feeds/search; attendees notified) and the report is `actioned`; a standalone-event report never hits a community panel.

---

## WS8 — Analytics & reconciliation

**Depends on:** WS2 (routes), producers from WS3/WS4.

### WS8.1 — Rollup arms (`analytics-rollup.worker.ts`)

`columnFor`: `event.created` → `'events_created'`, `event.rsvp` → `'rsvps'` — deleting the "arrive with Stage 6" comment. `resolveCommunityId` already prefers `payload.communityId` (all `event.*` carry it, §0); standalone events ⇒ null ⇒ the existing no-op. Hour buckets + snapshot + idempotent redelivery are inherited.

### WS8.2 — Analyst panel read

`community-analytics.service.ts` needs **no query change** (`events_created`/`rsvps` were always selected, returning zeros) — verify the response now carries real numbers and note the formula tag is unchanged.

### WS8.3 — Reconciliation arm

`reconcileCounters()`: `UPDATE events e SET attendee_count = (SELECT count(*) FROM event_attendees a WHERE a.event_id = e.id AND a.state='attending') WHERE e.deleted_at IS NULL` — plus the WS5.4 lifecycle catch-up in the same nightly job.

**Done when:** the aggregation-equivalence test extends to events — a scripted mix of publish/RSVP/withdraw through the real bus makes `community_analytics_daily.events_created`/`rsvps` equal a raw GROUP BY, and redelivery changes nothing; a hand-skewed `attendee_count` is corrected by the nightly arm.

---

## WS9 — Seed, tests, verification & exit gate

**Depends on:** all prior.

### WS9.1 — Seed additions (`prisma/seed.ts`)

Idempotent upserts on the existing graph: **standalone events** — one upcoming workshop (capacity 50, speakers, guidelines, tags, poster), one **live** AMA, one **past** event, one **full** event (capacity 2, 2 attendees — RSVP-disabled demo), one **cancelled** event, one **draft**; **community events** — an upcoming mega-event in "Student Founders" (public) and one in "YC W26 Batch" (private — the visibility demo); attendees/saves spread across seeded users; one pending event report in Student Founders (panel demo); a few `community_analytics_daily` rows with non-zero `events_created`/`rsvps`.

### WS9.2 — Unit tests (`*.spec.ts`, colocated)

- `events.service.spec.ts` — create validation matrix (past start, end≤start, capacity 0, bad tz, http URL, venue/URL both missing, >10 tags, wrong media kind), community gates (`events_enabled` off, `event_access` matrix), publish links exactly one card + schedules 3 jobs, edit auth matrix (creator/community-admin/stranger/past/cancelled), capacity-floor 422, major-vs-cosmetic changedFields, cancel idempotent + job cancellation, `moderatorRemoveEvent` composition.
- `rsvp.service.spec.ts` — idempotent re-RSVP, full ⇒ 409, past/cancelled/draft guards, withdraw flip + decrement, double-withdraw no-op, re-claim after withdraw, save toggle.
- `discovery.service.spec.ts` — chip/filter SQL matrix, effective-status derivation boundaries (`now == start_at`, `now == end_at`), recommendations trigger, mine-scope composition, sections bucketing.
- `event-card.helper.spec.ts` + ICS builder spec (escaping/folding/cancelled) + `eventVisibilityPredicate` spec.
- Worker specs (extend): fan-out `event.*` arms incl. batch recipients + settings filtering + empty-`changedFields` skip; scheduler lifecycle arms idempotency; analytics `columnFor`; search-indexer event arm; activity-log arms.
- `lib/community` predicate spec: `assertCanCreateCommunityEvent` matrix.

### WS9.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- `events.test.ts` — REST lifecycle: create (speakers/guidelines/tags/poster) → detail → publish → card in home feed → edit (attendees notified on time change) → cancel (attendees notified; RSVP 409) — plus **the capacity race gate:** `Promise.all` of N=10 concurrent RSVPs at capacity 4 ⇒ exactly 4 `attending` + 6 × 409, `attendee_count = 4` (real Postgres `FOR UPDATE`).
- `events-discovery.test.ts` — chips × Filter-1 matrix over the seeded spread; sections; recommendations; private-community event hidden from discover/search/detail for non-members; `mine` scope.
- `communities.test.ts` (extend) — `event_access='admins'` create 403 for member; `events_enabled=false` 403; event report → panel → remove (event + card gone, report actioned); analytics `events_created`/`rsvps` equivalence + redelivery.
- `event-bus.test.ts` (extend) — WS2 routing; reminder job emits + notifies attendees in the `events` category.
- `feed.test.ts` / `search.test.ts` (extend) — event card DTO shape in home/community feed; events search bucket + visibility.
- `migration.test.ts` (extend) — WS1 CHECKs/indexes/unique + FTS regression guard.

### WS9.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy          # against testcontainers + local dev DB
docker build -f infra/docker/Dockerfile.api .
```

Manual (via `npm run dev`, two authed sessions):

1. Create a standalone event with poster/speakers/guidelines as a draft → invisible to user B → publish → card appears in B's home feed with the event block.
2. B RSVPs → A gets an "is attending your event" notification in the **Events** tab; badge count bumps over WS.
3. Fill a capacity-2 event → third RSVP gets "Event is full"; withdraw one → third succeeds.
4. Edit the event's start time → B (attendee) is notified; `.ics` re-download shows the new time.
5. Cancel → B notified; card renders cancelled; RSVP blocked.
6. Create an event in "Student Founders" → members notified ("posted a new event"); event shows on `GET /events?communityId=`.
7. Private "YC W26 Batch" event: invisible to a non-member in discover/search/detail; visible after joining.
8. Filter matrix: chips All/Live/Upcoming/Past/Saved stack with category/type/price/community; nonsense filters return the recommendations rail.
9. Report a community event → moderator panel lists it → remove → event + card gone everywhere, attendees notified.
10. Analyst panel for Student Founders shows non-zero `events_created`/`rsvps`; `GET /api/docs` lists all new endpoints.

### WS9.5 — Exit gate checklist (dev-plan Stage 6 gate + stage-specific)

- [ ] Migration applies clean; CHECKs/unique/indexes asserted; FTS guard still green.
- [ ] **Capacity race: no overbooking under concurrent RSVP** (CI race test: exactly `capacity` winners); double-RSVP blocked at the constraint; withdraw frees a re-claimable slot; past-event RSVP/withdraw blocked.
- [ ] Lifecycle: delayed jobs materialize live/past; reads derive effective state (never stale); cancel is explicit + terminal + notifies attendees; drafts creator-only; `full` capacity-derived.
- [ ] Filter planes: Filter-1 (category/type/price/community) × Filter-2 chips stack correctly; no-match returns recommendations; section buckets server-tagged with view-all.
- [ ] Create/edit/cancel for standalone **and** community events with the `events_enabled`/`event_access` gates (the Stage-5 empty Events tab is now backed); attendees notified on major change.
- [ ] Events surface as `post_type=event` cards in home + community feeds with Stage-3 engagement intact; private-community events hidden across discover, search, detail, and cards.
- [ ] `.ics` export + share link work; report → shared `reports` table, community-scoped into the moderator panel; moderator remove cascades event + card.
- [ ] `event.*` events wired to notifications (**events category live**), analytics (reserved columns filled), activity log, and search; reminder job fires.
- [ ] `attendee_count` reconciliation + lifecycle catch-up armed in the nightly job.
- [ ] Full CI green: lint (0 errors) → typecheck → unit → integration → migrate deploy → docker build. All Stage 0–5 suites stay green.

---

## Appendix A — New/changed files at a glance

**New module** — `src/modules/events/` (controller; services: events/rsvp/discovery; schemas; barrel).

**New libs** — `src/lib/events/event-card.helper.ts`, `src/lib/events/visibility.ts`; extensions to `src/lib/community/membership.ts` (`assertCanCreateCommunityEvent`, `getActiveCommunityRole`).

**Changed** — `prisma/schema.prisma` (+ migration w/ raw-SQL CHECKs); `src/lib/domain/events/event-envelope.ts`; `src/lib/queue/job-names.ts`; `src/workers/{dispatcher,notification-fan-out,scheduler,analytics-rollup,search-indexer}.worker.ts`; `src/modules/profile/activity-log.worker.ts`; `src/modules/feed/feed.service.ts`; `src/modules/content/{content.service,index}.ts` (`createEventCard` + getPost event branch); `src/modules/search/search.service.ts`; `src/modules/communities/moderation.service.ts` (+ schema); `src/app.module.ts`; `prisma/seed.ts`; `test/factories/prisma-mock.factory.ts`.

**Dependencies** — none added (ICS hand-rolled; IANA validation via `Intl`).

## Appendix B — Edge-case coverage map (arch §13.6 → where handled)

| Edge case                               | Handled in                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Full → RSVP disabled                    | WS4.1 capacity check under `FOR UPDATE` (409 `event_full`); `isFull` derived in DTOs             |
| RSVP/withdraw on past blocked           | WS4.1 effective-state guard (time-derived, never the stale column)                               |
| Deleted event removed from lists        | WS7.4 moderation remove (`deleted_at` + card delete + search-doc drop)                           |
| Double-withdraw ignored                 | WS4.1 idempotent no-op                                                                           |
| Create-in-past / end<start / capacity≤0 | WS3.2 Zod refines + WS1.3 CHECK constraints (defense in depth)                                   |
| Missing speaker hides section           | Client-side; API returns an empty `speakers` array (WS6.3)                                       |
| Invalid meeting URL                     | WS3.2 Zod `.url()` + https-only refine                                                           |
| Poster ≤10 MB                           | Already enforced since Stage 1 (`MEDIA_CAPS.event_poster`); WS3.2 re-checks kind/ownership/ready |
| Timezone shown in user's local          | Stored UTC + creator IANA zone returned; rendering is client-side (§0)                           |
| Cancel notifies attendees               | WS3.4 → `event.cancelled` → WS2.3 attendee batch fan-out                                         |
| Recurring events unsupported (V1)       | Out of scope (header); no schema provision — additive later                                      |
| Double-RSVP blocked                     | WS1.2 PK `(event_id, user_id)` + WS4.1 idempotent path                                           |

## Appendix C — Open items flagged for product (do not block build)

1. **Category & event-type option lists** — `EventCategory`/`EventType` ship with the proposed lists (§WS1.1); the type list doubles as the Discover sections. Confirm before the client picker freezes (enum extension is additive).
2. **`event_access='admins'` admits moderators** — mirrors Stage 5's `discussion_access` reading. Confirm admins-strictly is not intended.
3. **Reminder timing** — one reminder at `start_at − 24h`. Confirm cadence (e.g., +1h before) — each extra reminder is one more delayed job, additive.
4. **New-event notifications fan out to all active community members** — for very large communities this is the D2 write-amplification risk; MVP accepts it (batched writes), Stage 9 load-tests it. A "community notifications" per-user mute is an additive follow-up.
5. **Standalone-event "new event" audience** — nobody in MVP (no follower graph). Stage 8's company follows / a V2 user-follow graph are the natural producers.
6. **Paid events** — `price_type='paid'` is a display badge only; amount/checkout are V2 billing (dev-plan D3 #2).
7. **Ban/leave does not auto-withdraw RSVPs** — a banned/departed member of a private community loses _visibility_ of the event but keeps the attendee row (count unaffected). Decide whether moderation should cascade withdrawal; additive if so.
8. **Stage-5 carry-over** — `hour_buckets_v0` peak-hours formula (D3 #3) now also aggregates event activity; the pending sign-off covers it.

---

_End of Stage 6 implementation plan._
