# Hatch — Stage 4: Messaging & Real-time — Implementation Plan

> **Source documents:** [Hatch_Architecture.md](./Hatch_Architecture.md) (§4.4 Real-time gateway, §4.3 Notifications, §4.7 rate-limit/idempotency, §11 Messaging, §16 API catalog, §17 event catalog), [Hatch_Development_Plan.md](./Hatch_Development_Plan.md) (Stage 4), and the prior plans [implementation_plan.md](./implementation_plan.md), [Hatch_Stage2_Implementation_Plan.md](./Hatch_Stage2_Implementation_Plan.md), [implementation_plan_stage3.md](./implementation_plan_stage3.md).
>
> **Prerequisite:** Stages 0–3 are implemented and verified: foundation spine (guards, interceptors, event bus + dispatcher, two-Redis split), identity via Clerk, media pipeline (with `chat_image`/`chat_audio`/`chat_document` kinds + caps already live in `MEDIA_CAPS`), notification fan-out + per-category unread counters, the WS gateway _scaffold_, onboarding, profile, connections **incl. blocking** (`user_connections.state='blocked'`), settings, content/feed/search.
>
> **Goal of Stage 4:** 1:1 DMs, group chats (≤100), and community chats over the WebSocket gateway, with all MVP content types (text/image/audio/document/location), read receipts, pin/mute, delete semantics (for-everyone ≤1h, else for-self), reply/forward, reconnect backfill (`sync?since_id=`), typing indicators, per-conversation unread counters, and **push for offline recipients**. Blocking from Stage 2 is enforced on every DM path.
>
> **Explicitly OUT of Stage 4 scope** (later stages, seams only): community _creation_/roles/panels (Stage 5 — community chats here run on the Stage-2 Communities-core seed), message-table time-partitioning and WS load testing (Stage 9), message reactions/starring (not in MVP spec), E2E encryption (not in spec), a separate Go realtime tier (extraction seam only — arch §2.2).

---

## 0. Resolved decisions (Stage 4)

| Decision                                      | Choice                                                                                                                                                                                                                                                                                                                                  | Rationale                                                                                                                                                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cross-node WS fabric**                      | Add **`@socket.io/redis-adapter`** on the cache Redis (two dedicated ioredis connections). All delivery goes through `server.to(room).emit(...)`; the adapter propagates across nodes.                                                                                                                                                  | Arch §4.4 requires stateless WS nodes + Redis pub/sub routing. The scaffold currently has **no adapter at all** — `server.to(...)` only reaches sockets on the local node. The official adapter is the smallest change that makes every emit cross-node. |
| **Room model**                                | Persistent events (`MESSAGE_NEW`, `MESSAGE_DELETED`, `READ_UPDATED`, badges) emit to **`user:{internalUserId}`** rooms, one per participant. Ephemeral events (typing) emit to **`conversation:{id}`** rooms, joined on demand via `CONVERSATION_OPEN`/`CONVERSATION_CLOSE`.                                                            | Per-user rooms guarantee delivery regardless of which screen the client is on; conversation rooms keep typing-indicator fan-out from hitting every participant's every device.                                                                           |
| **Gateway identity**                          | Handshake resolves the Clerk token to the **internal user id** (mirrors `ClerkAuthGuard`) and keys rooms/presence by it. Rejects `pending_onboarding` / `pending_deletion` / missing users.                                                                                                                                             | The scaffold keys rooms and `presence:{...}` by **clerkUserId** while every other module uses internal UUIDs — messaging cannot ship on mixed key spaces. This is a **pre-flight fix (WS0)**.                                                            |
| **Send path (latency-critical)**              | Request path = validate → persist (assign `message_id`) → bump conversation `last_message_*` → **WS emit + Redis unread incr synchronously** → emit `message.sent` on the event bus for everything else (push, activity log).                                                                                                           | Arch §11.2 prescribes exactly this order; the <1s in-app NFR rules out routing delivery itself through BullMQ. Push/log stay async per the "side effects are async" principle — WS fan-out is _delivery_, not a side effect.                             |
| **WS + REST duality**                         | `NEW_MESSAGE_SUBMIT` over WS and `POST /conversations/:id/messages` over REST call the **same `MessagingService.sendMessage()`**. REST is the fallback/first-send path (arch §11.5).                                                                                                                                                    | One validation/persistence/fan-out code path; the transport is an adapter.                                                                                                                                                                               |
| **Retry dedupe**                              | `client_nonce` per message; **partial unique index** `(conversation_id, sender_id, client_nonce) WHERE client_nonce IS NOT NULL`. On conflict, return the existing message (idempotent send). REST additionally rides the global `Idempotency-Key` interceptor.                                                                         | Arch §4.4/§11.2 — retries and duplicate taps never double-write. DB constraint, not app logic.                                                                                                                                                           |
| **Message ids & cursors**                     | UUIDv7 (existing `generateId()`). Because UUIDv7 is time-ordered and lexicographically sortable, `since_id` backfill, `before` history paging, and read-pointer comparisons are all **plain `id` comparisons** — no `(created_at, id)` composite cursors.                                                                               | Reuses the platform-wide id scheme; makes `GET /messages/sync?since_id=` a single indexed range scan.                                                                                                                                                    |
| **DM uniqueness**                             | `conversations.direct_key = '{minUserId}:{maxUserId}'`, `UNIQUE`, populated only for `type='direct'`. Start-DM is an upsert on it.                                                                                                                                                                                                      | A blocked/re-tried "start DM" can never create a second thread; constraint over app logic (mirrors Stage 2's normalized-pair index).                                                                                                                     |
| **Community chat membership**                 | **Derived at check time** from `community_members` (no participant-row sync). One conversation per community (`UNIQUE community_id`), created lazily on first open. A `conversation_participants` row is upserted lazily only to hold per-user prefs/read pointer.                                                                      | Arch §11.4: "participants derived from community membership; leaving the community removes chat access". Deriving at runtime makes the leave rule automatic — critical since community-leave doesn't even ship until Stage 5.                            |
| **Delete semantics**                          | Delete-for-everyone (sender only, ≤1h): set `deleted_at` + `deleted_scope='everyone'` on the row. Delete-for-self (any participant, any time): row in a new **`message_hides`** table.                                                                                                                                                  | The arch's single `deleted_scope=self` column can't record _which_ participant hid the message — a per-user hide table can. Everyone-deletes stay on the row so history queries exclude them cheaply. Deviation noted; contract unchanged.               |
| **Read receipts**                             | Per-participant `last_read_message_id` + `last_delivered_message_id` pointers. Sender derives Sent (persisted) / Delivered (pointer or live WS delivery) / Read (read pointer ≥ id); groups show "Read by N" by counting pointers. `show_read_receipts=false` ⇒ peers see at most "Delivered".                                          | Arch §11.3. Pointers are per-participant columns, not per-message rows — O(participants) not O(messages). Delivered-pointer updates on WS ack and on `sync`.                                                                                             |
| **Unread counters**                           | Redis hash **`unread:msg:{userId}`** → `{conversationId: n, total: n}` on the cache Redis; incremented in the send path, reset by mark-read. Never `COUNT(*)` per inbox load.                                                                                                                                                           | Arch §11.3 (decoded design). Namespaced apart from the notification hash `unread:{userId}`.                                                                                                                                                              |
| **Push for offline**                          | `message.sent` routes to a new **`PUSH` queue**. Worker: skip if recipient present/muted/prefs-off → collapse (one push per conversation per 30s via Redis `SET NX EX`) → load `user_devices` tokens → `PushDriver.send()`. Drivers: `log` (default, dev/CI) and `fcm` (flagged, needs procurement).                                    | Stage 1 left push as a comment stub with **no device-token registry at all** — Stage 4 must build the registry + dispatch pipeline. The driver seam keeps FCM/APNs credentials out of the critical path (D3-style open item).                            |
| **Message notifications ≠ notification rows** | New messages do **not** write `notifications` rows. Chat has its own inbox/badges; the "notification" channel for messages is WS badge + mobile push, gated by `user_notification_settings.messages` and per-conversation mute/notif-level.                                                                                             | `NotificationCategory` enum (activities/connections/events/mentions) has no `messages` bucket — the README's notification tabs don't either. Group-invite events _do_ write rows (they're social events).                                                |
| **Typing indicators**                         | WS-only, `conversation:{id}` room, never persisted, throttled per sender (1 frame/2s), auto-expire client-side after 5s.                                                                                                                                                                                                                | Arch §4.4 — ephemeral pub/sub only; suppressed-for-offline falls out of room membership.                                                                                                                                                                 |
| **Link previews**                             | First URL in a text message → job on a new **`LINK_PREVIEW` queue** → SSRF-guarded fetch (public IPs only, 5s timeout, 512KB cap, http/https only) → OG tags into `messages.link_preview jsonb` → `MESSAGE_UPDATED` WS emit.                                                                                                            | Spec lists link preview; fetching in the request path would burn the <1s NFR and is an SSRF hole without a guarded worker.                                                                                                                               |
| **Blocking scope**                            | Enforced on: DM start, DM send (both transports), forward-to-DM. Group/community sends are **not** pair-block-filtered (moderation owns those surfaces).                                                                                                                                                                                | README edge case is about direct messages; filtering every group fan-out by N² pair blocks doesn't scale and isn't specced. Flagged for product review.                                                                                                  |
| **Group cap & admin rules**                   | ≤100 enforced inside a transaction that `SELECT … FOR UPDATE`s the conversation row before counting+inserting. Creator becomes `admin`; admin-only: rename, icon, remove member, set `send_permission`/`add_permission`, promote. Group hard-deletes participants on leave; conversation soft-deletes when the last participant leaves. | Arch §11.4; the lock mirrors the Stage-5/6 guarded-transaction convention (dev plan §2.1.3) so concurrent adds can't blow past 100.                                                                                                                      |
| **Rate limiting**                             | REST send uses the existing `@RateLimit('messaging')` class (30/min, already configured). The WS path calls `SlidingWindowRateLimiter` directly with the same key/class and answers an `ERROR` frame (`slow_down`).                                                                                                                     | The interceptor only covers HTTP; the limiter service is transport-agnostic and already built.                                                                                                                                                           |

---

## 1. Where this plugs into the existing codebase

Stage 4 follows the established module conventions. It must **touch these existing files** (all confirmed present, with the noted as-built gaps):

| Existing file                                          | Change required                                                                                                                                                                                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                 | Add messaging models/enums + `users.last_active_at` + `user_devices` (WS1).                                                                                                                                                              |
| `src/modules/realtime/realtime.gateway.ts`             | **Rework (WS0/WS3):** internal-user-id handshake, Redis adapter, conversation room join/leave, message/typing/read handlers, delivered-ack, heartbeat → `last_active_at`. Currently keys everything by `clerkUserId` and has no adapter. |
| `src/modules/realtime/realtime.module.ts` + `index.ts` | Provide + export the new `RealtimeEmitter` service (WS3.2) so messaging + workers emit through the barrel.                                                                                                                               |
| `src/lib/domain/events/event-envelope.ts`              | Extend `DomainEventType` with messaging events (WS2.1).                                                                                                                                                                                  |
| `src/workers/dispatcher.worker.ts`                     | Routes for `message.sent`, `conversation.created`, `message.deleted`, `conversation.member_added/removed`; inject the new `PUSH` queue (WS2.2).                                                                                          |
| `src/lib/queue/queues.ts` / `queue.module.ts`          | Add `PUSH` + `LINK_PREVIEW` queues; register the two new workers (WS2.2).                                                                                                                                                                |
| `src/workers/notification-fan-out.worker.ts`           | Arms for `conversation.created` (group: "added you to a group") + `conversation.member_added`. **Also remove the leftover `console.error('[DIAG notif] …')` debug line** (WS0.3).                                                        |
| `src/modules/profile/activity-log.worker.ts`           | Arm for `conversation.created` where `type='community'` → "Started a discussion in {community}" (WS7.4).                                                                                                                                 |
| `src/lib/config/config.schema.ts`                      | `PUSH_DRIVER` (`log`\|`fcm`, default `log`), optional `FCM_SERVICE_ACCOUNT_JSON`, `LINK_PREVIEW_ENABLED` (default true) (WS2.3).                                                                                                         |
| `src/app.module.ts`                                    | Import `MessagingModule`.                                                                                                                                                                                                                |
| `src/common/interceptors/rate-limit.interceptor.ts`    | No change — `messaging` class (30/60s) already defined; WS5 reuses `SlidingWindowRateLimiter` directly for the WS path.                                                                                                                  |
| `prisma/seed.ts`                                       | Demo DM + group + community conversations with message history (WS8.1).                                                                                                                                                                  |
| `package.json`                                         | Add `@socket.io/redis-adapter` (runtime), `socket.io-client` (dev — WS integration tests). `firebase-admin` only lands when `fcm` driver is wired (flagged).                                                                             |

**Confirmed already in place (no work needed, listed to prevent re-building):** `chat_image`/`chat_audio`/`chat_document` in `MediaKind` **with caps enforced** in `MEDIA_CAPS`; `user_notification_settings.messages` toggle; `messaging` rate-limit class; `PubSubService` (cache Redis pub/sub); `IdempotentEventHandler` base; `users.show_online_status`; blocking state + `getPair()` in `ConnectionsService`.

> **Boundary rule (ESLint-enforced):** `MessagingModule` reads community membership via the communities tables it does _not_ own → expose a `isActiveMember(communityId, userId)` check through the onboarding/communities barrel (or a shared read service), and blocking via a new `ConnectionsService.isBlockedPair(a, b)` exported through `@modules/connections`'s barrel. No foreign `JOIN`s from messaging code into other modules' tables — the _SQL-level_ exception is the shared-lib pattern already established by `src/lib/content/visibility.ts` (a lib-level predicate is acceptable; reaching into another module's service files is not).

---

## 2. Workstream dependency graph

```
WS0: Pre-flight fixes (gateway ids, redis adapter dep, DIAG cleanup)
        │
        ▼
WS1: Schema & migrations ──► WS2: Events, queues & config
                                      │
                    ┌─────────────────┴──────────────────┐
                    ▼                                     ▼
        WS3: Realtime transport                 WS4: Conversations core
        (adapter, emitter, presence,            (DM/group/community, roles,
         typing, rooms, heartbeat)               permissions, participants)
                    └────────────┬────────────────────────┘
                                 ▼
                    WS5: Message flow (send WS+REST, nonce dedupe,
                         unread counters, read receipts, sync backfill)
                                 │
                                 ▼
                    WS6: Message ops & inbox (delete/reply/forward,
                         pin/mute/notif-level, history, inbox)
                                 │
                                 ▼
                    WS7: Async side effects (push worker + device registry,
                         link preview, notification/activity arms)
                                 │
                                 ▼
                    WS8: Seed + tests + verification + exit gate
```

WS0→WS2 are sequential and block everything. WS3 and WS4 parallelize. WS5 needs both. WS7 needs the producers wired. WS8 last.

---

## WS0 — Pre-flight: close the Stage-1 scaffold gaps

These are **bugs/debt in shipped code** that Stage 4 lands on top of. Do them first, as their own commits.

### WS0.1 — Gateway must key by internal user id

`realtime.gateway.ts` stores `clerkUserId` on the socket, joins `user:{clerkUserId}`, and writes `presence:{clerkUserId}`. Every other subsystem (notifications, connections, messaging-to-be) uses internal UUIDs. Fix the handshake to mirror `ClerkAuthGuard`:

1. Verify the Clerk token (as today).
2. `prisma.user.findUnique({ where: { clerkId }, select: { id, accountStatus, isOnboardingComplete } })`.
3. Reject (disconnect) when: user missing (webhook race), `accountStatus ∈ {pending_deletion, suspended}`, or `!isOnboardingComplete` (messaging is a gated surface — same rule the `OnboardingGuard` applies to HTTP).
4. Store `{ userId, clerkUserId }` on `socket.data` (typed, not `(client as any)`), join `user:{userId}`, write `presence:{userId}`.

> This changes the presence key space. Nothing in the repo _reads_ `presence:{clerkUserId}` yet (grep-verified), so it's a safe rename — do it now, before the push worker starts reading presence.

### WS0.2 — Install the Socket.IO Redis adapter

`npm i @socket.io/redis-adapter`. Wire in the gateway's `afterInit(server)`: create two dedicated ioredis connections from `REDIS_CACHE_URL` (duplicate of the provider factory — the sub connection enters subscriber mode and can't be shared with `CACHE_REDIS`), then `server.adapter(createAdapter(pubClient, subClient))`. Close both in `onModuleDestroy`.

### WS0.3 — Cleanup

Remove the `console.error('[DIAG notif] …')` left at the top of `NotificationFanOutWorker.handle()`. (Also delete the root-level `inspect_svix.ts` / `inspect_svix2.ts` / `diag-workers.ts` scratch files if the team agrees — they're committed debug scripts.)

**Done when:** a WS client connects with a valid Clerk token and lands in `user:{internalId}`; a `pending_onboarding` user is disconnected at handshake; two API processes sharing the cache Redis deliver `server.to('user:x').emit` across processes (covered properly in WS8 tests).

---

## WS1 — Schema & migrations (`prisma/schema.prisma` + raw SQL)

**Depends on:** WS0 (none technically, but sequence it after).

### WS1.1 — Enums

```prisma
enum ConversationType {
  direct
  group
  community
  @@map("conversation_type")
}

enum ConversationPermission {
  everyone
  admins
  @@map("conversation_permission")
}

enum ConversationRole {
  member
  admin
  @@map("conversation_role")
}

enum MessageContentType {
  text
  image
  audio
  document
  location
  @@map("message_content_type")
}

enum MessageDeletedScope {
  everyone            // 'self' is represented by message_hides rows, see §0
  @@map("message_deleted_scope")
}

enum MessageNotifLevel {
  all
  mentions
  @@map("message_notif_level")
}

enum DevicePlatform {
  ios
  android
  @@map("device_platform")
}
```

### WS1.2 — Conversation models

Every table: UUIDv7 PK app-side (`generateId()`), `TIMESTAMPTZ`, soft-delete where specced.

```prisma
model Conversation {
  id             String                 @id @db.Uuid
  type           ConversationType
  title          String?                @db.VarChar(120)   // group/community only
  avatarMediaId  String?                @map("avatar_media_id") @db.Uuid
  communityId    String?                @unique @map("community_id") @db.Uuid  // type=community only
  createdBy      String?                @map("created_by") @db.Uuid
  sendPermission ConversationPermission @default(everyone) @map("send_permission")
  addPermission  ConversationPermission @default(everyone) @map("add_permission")
  directKey      String?                @unique @map("direct_key")  // "{minUserId}:{maxUserId}", type=direct only
  lastMessageId  String?                @map("last_message_id") @db.Uuid
  lastMessageAt  DateTime?              @map("last_message_at") @db.Timestamptz()
  createdAt      DateTime               @default(now()) @map("created_at") @db.Timestamptz()
  deletedAt      DateTime?              @map("deleted_at") @db.Timestamptz()

  participants ConversationParticipant[]
  messages     Message[]

  @@index([type, lastMessageAt(sort: Desc)])
  @@map("conversations")
}

model ConversationParticipant {
  conversationId         String            @map("conversation_id") @db.Uuid
  userId                 String            @map("user_id") @db.Uuid
  role                   ConversationRole  @default(member)
  isMuted                Boolean           @default(false) @map("is_muted")
  isPinned               Boolean           @default(false) @map("is_pinned")
  notifLevel             MessageNotifLevel @default(all) @map("notif_level")
  showReadReceipts       Boolean           @default(true) @map("show_read_receipts")
  lastReadMessageId      String?           @map("last_read_message_id") @db.Uuid
  lastDeliveredMessageId String?           @map("last_delivered_message_id") @db.Uuid
  joinedAt               DateTime          @default(now()) @map("joined_at") @db.Timestamptz()

  conversation Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  user         User         @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([conversationId, userId])
  @@index([userId, isPinned])         // inbox: pinned-first per user
  @@map("conversation_participants")
}
```

> Leaving a group **deletes** the participant row (history access is gone by spec); the conversation soft-deletes when the last row goes. Community conversations have participant rows only for users who opened the chat (prefs/pointers) — access is always re-checked against `community_members`.

### WS1.3 — Message models

```prisma
model Message {
  id                 String               @id @db.Uuid   // UUIDv7 ⇒ id order == time order
  conversationId     String               @map("conversation_id") @db.Uuid
  senderId           String               @map("sender_id") @db.Uuid
  contentType        MessageContentType   @default(text) @map("content_type")
  contentBody        String?              @map("content_body") @db.VarChar(5000)
  attachmentMediaId  String?              @map("attachment_media_id") @db.Uuid
  locationLat        Float?               @map("location_lat")
  locationLng        Float?               @map("location_lng")
  clientNonce        String?              @map("client_nonce") @db.VarChar(64)
  replyToMessageId   String?              @map("reply_to_message_id") @db.Uuid
  forwardOfMessageId String?              @map("forward_of_message_id") @db.Uuid
  linkPreview        Json?                @map("link_preview") @db.JsonB
  createdAt          DateTime             @default(now()) @map("created_at") @db.Timestamptz()
  deletedAt          DateTime?            @map("deleted_at") @db.Timestamptz()
  deletedScope       MessageDeletedScope? @map("deleted_scope")

  conversation Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  sender       User         @relation(fields: [senderId], references: [id], onDelete: Cascade)

  @@index([conversationId, id(sort: Desc)])   // history paging + sync backfill
  @@map("messages")
}

// Per-user "delete for me" (see §0 decision — arch's deleted_scope=self can't say WHO hid it)
model MessageHide {
  messageId String   @map("message_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()

  @@id([messageId, userId])
  @@index([userId])
  @@map("message_hides")
}
```

### WS1.4 — Device registry + user column

```prisma
model UserDevice {
  id         String         @id @db.Uuid
  userId     String         @map("user_id") @db.Uuid
  platform   DevicePlatform
  pushToken  String         @unique @map("push_token")
  createdAt  DateTime       @default(now()) @map("created_at") @db.Timestamptz()
  lastSeenAt DateTime       @default(now()) @map("last_seen_at") @db.Timestamptz()

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("user_devices")
}
```

On `User`, add `lastActiveAt DateTime? @map("last_active_at") @db.Timestamptz()` (the Stage-1 track-1.4 "heartbeat → last_active_at" column that was never migrated) plus back-relations: `conversationParticipants`, `messages`, `devices`.

### WS1.5 — Migration + appended raw SQL

1. `npx prisma migrate dev --name stage4_messaging_realtime`.
2. Append raw SQL (mirrors the Stage-2/3 pattern):

```sql
-- Retry dedupe: one message per (conversation, sender, nonce)
CREATE UNIQUE INDEX uq_messages_client_nonce
  ON "messages" ("conversation_id", "sender_id", "client_nonce")
  WHERE "client_nonce" IS NOT NULL;

-- direct conversations must have a direct_key; group/community must not
ALTER TABLE "conversations" ADD CONSTRAINT chk_direct_key_scope
  CHECK (("type" = 'direct') = ("direct_key" IS NOT NULL));

-- community conversations must point at a community; others must not
ALTER TABLE "conversations" ADD CONSTRAINT chk_community_scope
  CHECK (("type" = 'community') = ("community_id" IS NOT NULL));

-- a message never replies to / forwards itself
ALTER TABLE "messages" ADD CONSTRAINT chk_no_self_reply
  CHECK ("reply_to_message_id" IS NULL OR "reply_to_message_id" <> "id");
ALTER TABLE "messages" ADD CONSTRAINT chk_no_self_forward
  CHECK ("forward_of_message_id" IS NULL OR "forward_of_message_id" <> "id");

-- location messages carry both coordinates; others carry neither
ALTER TABLE "messages" ADD CONSTRAINT chk_location_pair
  CHECK (("location_lat" IS NULL) = ("location_lng" IS NULL));
```

**Done when:** `npx prisma migrate deploy` applies on a fresh testcontainers Postgres; `migration.test.ts` extended to assert the two partial/unique indexes + CHECKs exist.

---

## WS2 — Domain events, queues & config

**Depends on:** WS1.

### WS2.1 — Extend `DomainEventType` (`src/lib/domain/events/event-envelope.ts`)

```ts
  // Stage 4: Messaging & Real-time
  | 'message.sent'
  | 'message.deleted'
  | 'conversation.created'
  | 'conversation.member_added'
  | 'conversation.member_removed'
```

Payload conventions (documented next to the union): `message.sent` carries `{ conversationId, conversationType, senderId, recipientIds: string[], preview: string }` so the push worker never re-queries participants; `conversation.created` carries `{ conversationType, communityId?, memberIds }`.

### WS2.2 — Queues + dispatcher routes

1. `src/lib/queue/queues.ts`: add `PUSH: 'push'` and `LINK_PREVIEW: 'link-preview'`.
2. `src/lib/queue/queue.module.ts`: register both queues; add `PushWorker` + `LinkPreviewWorker` to providers (WS7).
3. `src/workers/dispatcher.worker.ts`: inject the `PUSH` queue and add routes:

```ts
['message.sent',                 [QUEUES.PUSH]],
['message.deleted',              []],                                    // WS emit is in the request path; nothing async yet
['conversation.created',         [QUEUES.NOTIFICATIONS, QUEUES.ACTIVITY_LOG]],
['conversation.member_added',    [QUEUES.NOTIFICATIONS]],
['conversation.member_removed',  []],
```

> `LINK_PREVIEW` is _not_ dispatcher-routed — the messaging service enqueues the job directly (it's a job, not a domain event; same pattern as `SCHEDULER` jobs). Add `LINK_PREVIEW_FETCH_JOB = 'link-preview.fetch'` to `src/lib/queue/job-names.ts`.

### WS2.3 — Config (`src/lib/config/config.schema.ts`)

```ts
  // Push (Stage 4) — 'log' driver is a no-op logger for dev/CI; 'fcm' requires the JSON key
  PUSH_DRIVER: z.enum(['log', 'fcm']).default('log'),
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  LINK_PREVIEW_ENABLED: z.coerce.boolean().default(true),
```

Update `.env.example`. **Procurement flag:** enabling `fcm` needs a Firebase project + service account (see `Hatch_Tech_Stack_and_Procurement.md`); APNs rides through FCM. Until then the `log` driver keeps the pipeline testable end-to-end.

**Done when:** `event-bus.test.ts` extended: `message.sent` fans out to `PUSH` only; `conversation.created` reaches notifications + activity-log.

---

## WS3 — Realtime transport upgrade (`src/modules/realtime/`)

**Depends on:** WS0, WS2. Parallel with WS4.

### WS3.1 — Gateway rework (`realtime.gateway.ts`)

- **Handshake** per WS0.1. On connect, also flush delivery state: no auto-join of conversation rooms (per-user rooms carry persistent events — §0 room model).
- **Presence**: `presence:{userId}` = JSON `{ nodeId, sockets }` with 60s TTL, refreshed by the existing `ping` heartbeat. On heartbeat, also throttle-write `users.last_active_at` (at most once/5min per user via a Redis `SET NX EX 300` guard — don't hammer Postgres).
- **Client→server events** (thin handlers → `MessagingService` / emitter):
  - `CONVERSATION_OPEN { conversationId }` → access-check (participant, or active community member) → `socket.join('conversation:'+id)`; reply with current typing state.
  - `CONVERSATION_CLOSE { conversationId }` → leave room.
  - `NEW_MESSAGE_SUBMIT { conversationId, messageType, contentBody?, attachmentMediaId?, location?, replyToMessageId?, clientGeneratedNonce }` → WS-side rate check (`messaging` class via `SlidingWindowRateLimiter`; on exceed emit `ERROR { code: 'slow_down' }`) → `MessagingService.sendMessage()` → ack frame `{ clientGeneratedNonce, messageId, createdAt }` to the sender.
  - `TYPING_START` / `TYPING_STOP { conversationId }` → membership check (cached 60s in Redis) → throttled emit `TYPING { conversationId, userId, isTyping }` to the conversation room, excluding sender.
  - `MESSAGES_DELIVERED { conversationId, lastMessageId }` → advance `last_delivered_message_id` (monotonic guard: only forward).
- **Server→client events** (the published contract — mobile team consumes this list):
  `MESSAGE_NEW`, `MESSAGE_UPDATED` (link preview enrich), `MESSAGE_DELETED { scope }`, `READ_UPDATED { conversationId, userId, lastReadMessageId }`, `TYPING`, `CONVERSATION_NEW`, `CONVERSATION_UPDATED` (rename/icon/permissions), `UNREAD_COUNTS { conversations, total }`, `NOTIFICATION_BADGE` (Stage-1 debt, below), `ERROR { code, message }`.

### WS3.2 — `RealtimeEmitter` service (new)

Small injectable owning all outbound emits; exported through the realtime barrel so `MessagingModule` and workers never touch the raw `Server`:

```ts
emitToUser(userId, event, payload)            // server.to(`user:${userId}`) — adapter makes it cross-node
emitToUsers(userIds, event, payload)
emitToConversation(conversationId, event, payload, exceptUserId?)
isOnline(userId): Promise<boolean>            // presence:{userId} EXISTS
```

Because workers run in-process with the API (modular monolith), the notification fan-out worker and push worker inject this directly; the Redis adapter still guarantees cross-node reach when multiple API containers run.

### WS3.3 — Close the Stage-1 badge-push gap

`NotificationFanOutWorker` currently writes rows + counters but never pushes to WS (Stage-1 track 1.3→1.4 wiring was left undone). After creating/aggregating a notification, call `RealtimeEmitter.emitToUser(recipientId, 'NOTIFICATION_BADGE', { category, unreadCounts })`.

**Done when:** two sockets for one user both receive `emitToUser` frames; typing frames reach only open-conversation sockets and stop when the sender goes offline (presence expiry); notification creation pushes a live badge frame.

---

## WS4 — Conversations core (`src/modules/messaging/`)

**Depends on:** WS1, WS2. Parallel with WS3.

### WS4.1 — Module skeleton

```
src/modules/messaging/
  messaging.module.ts
  conversations.controller.ts     // inbox + conversation lifecycle + participants
  messages.controller.ts          // history, send (REST), sync, message ops
  devices.controller.ts           // push-token registry (WS7.1)
  messaging.service.ts            // conversation lifecycle + access checks
  message-flow.service.ts         // send/read/sync path (WS5)
  schemas/conversation.schema.ts
  schemas/message.schema.ts
  index.ts                        // barrel
```

All routes behind the global guards (auth + onboarding — no `@SkipOnboarding`). Import `RealtimeModule` (emitter), `ConnectionsModule` (block checks), media via `@modules/media` barrel for attachment validation.

### WS4.2 — Start DM (`POST /api/v1/conversations` with `{ type:'direct', targetUserId }`)

1. Reject self (`targetUserId === me` → 409 — "self-conversation blocked" edge).
2. Target must exist, not `deleted`/`pending_deletion`/`suspended` ("recipient deleted → block" edge).
3. **Blocking:** `ConnectionsService.isBlockedPair(me, target)` (new method wrapping the existing `getPair` state check) → 403 in _either_ direction.
4. Upsert on `direct_key = sorted(me, target).join(':')` — returns the existing conversation on conflict (idempotent start).
5. Create both participant rows in the same transaction; emit `conversation.created` only when newly created.

### WS4.3 — Create group (`POST /api/v1/conversations` with `{ type:'group', title, memberIds, avatarMediaId? }`)

- Creator → `role='admin'`; `memberIds` deduped, must exist and be messageable; **cap: participants ≤ 100** (creator included) enforced in-transaction.
- `avatarMediaId` must be caller-owned, `ready`, kind `chat_image` (reuse the media-validation helper pattern from content WS3.2).
- Emit `conversation.created` (→ notification "added you to a group" for each member) + `CONVERSATION_NEW` WS frame to all member `user:` rooms.

### WS4.4 — Community chat resolution (`GET /api/v1/communities/:id/conversation`)

- Caller must be an **active** `community_members` row (banned → 403).
- Get-or-create the `type='community'` conversation for the community (`UNIQUE community_id` makes the create race-safe — on P2002, re-read). First creation emits `conversation.created` (→ activity log "started a discussion").
- Access on _every_ subsequent read/send re-checks membership — leaving/banning (Stage 5) revokes instantly with zero messaging-side work.

### WS4.5 — Participants & permissions

- `POST /conversations/:id/participants { userIds }` — allowed if `add_permission='everyone'` or caller is admin; group only; ≤100 under `SELECT … FOR UPDATE` on the conversation row; emits `conversation.member_added` per user + `CONVERSATION_UPDATED`.
- `DELETE /conversations/:id/participants/:userId` — admin only (or self = leave). Removing the last admin: if other members remain, **promote the longest-tenured member** to admin in the same transaction (spec's "admin must transfer before leaving" arrives with community roles; MVP auto-promote keeps ≥1 admin invariant). Last participant leaving → soft-delete the conversation ("group auto-deletes when empty").
- `PATCH /conversations/:id` — admin only: `title`, `avatarMediaId`, `sendPermission`, `addPermission`; `PATCH …/participants/:userId/role` — admin only: promote/demote (demoting the last admin blocked).
- `PATCH /conversations/:id/participants/me` — any participant: `{ isMuted?, isPinned?, notifLevel?, showReadReceipts? }`. **Pin cap ≤5** pinned conversations per user (count check, 422 over the cap).
- `send_permission='admins'` enforced inside `sendMessage()` for group/community.

**Done when:** duplicate start-DM returns the same conversation; blocked pair can't open a DM either direction; 101st member rejected under concurrent adds (race test); non-admin rename → 403; pin #6 → 422.

---

## WS5 — Message flow: send, receive, read, sync

**Depends on:** WS3 + WS4. The heart of the stage.

### WS5.1 — `sendMessage()` (one path, two transports)

Zod (shared by WS frame + REST body): discriminated on `contentType`:

- `text`: `contentBody` required, `.trim().min(1)` (empty/whitespace-only blocked), ≤5000.
- `image|audio|document`: `attachmentMediaId` required — must be caller-owned, `status='ready'`, and `kind` matching the content type (`chat_image`/`chat_audio`/`chat_document`); optional `contentBody` caption ≤5000. (Size/format caps were enforced at presign+complete by the media pipeline; audio >10min auto-stop is client-side.)
- `location`: `location: { lat, lng }` required, both `[-90..90]`/`[-180..180]`.
- Common: `replyToMessageId?` (must belong to the same conversation and not be deleted-for-everyone), `clientGeneratedNonce?` (≤64 chars).

Flow:

1. **Access + permission:** participant row exists (direct/group) or active community member (community); `send_permission` respected; for `direct`, re-check `isBlockedPair` (block may postdate the conversation).
2. **Transaction:** insert `messages` row (UUIDv7 id) + update `conversations.last_message_id/last_message_at`. On the nonce unique-violation (P2002 on `uq_messages_client_nonce`), fetch and return the existing row — **idempotent retry, no side effects re-run**.
3. **Post-commit fan-out (new messages only):**
   - `RealtimeEmitter.emitToUsers(recipientIds, 'MESSAGE_NEW', dto)` + ack to sender.
   - Redis pipeline: `HINCRBY unread:msg:{uid} {conversationId} 1` + `HINCRBY … total 1` for each recipient (for community chats, recipients = participant rows only — users who never opened the chat get no counter, by design).
   - If `LINK_PREVIEW_ENABLED` and a URL is present in `contentBody`: enqueue `link-preview.fetch { messageId, url }`.
   - Emit `message.sent` domain event (→ PUSH queue).
4. REST variant (`POST /conversations/:id/messages`) is the same service call behind `@RateLimit('messaging')` + the global `Idempotency-Key` interceptor; WS variant does the explicit limiter check (WS3.1).

### WS5.2 — History & inbox reads

- `GET /conversations/:id/messages?before=&limit=` — access-checked; keyset on `id <` (`before` = message id), `ORDER BY id DESC`, limit default 30 cap 100; **excludes** `deleted_scope='everyone'` rows older than… no — _returns_ them as tombstones `{ id, deleted: true }` (client renders "This message was deleted"), and **excludes** rows the caller has hidden (`message_hides`). Hydrates reply-to snippets + sender summaries batch-wise (no N+1).
- `GET /conversations` (inbox) — participant conversations, `ORDER BY is_pinned DESC, last_message_at DESC`, cursor-paginated; hydrates: last-message preview (tombstone-aware), unread counts from the Redis hash (single `HGETALL`), peer presence for DMs (`isOnline` — only when the peer's `show_online_status` is true), group title/avatar, community linkage.
- `GET /conversations/unread-counts` — dump of `unread:msg:{me}` for badge boot.

### WS5.3 — Read receipts & mark-read

- `POST /conversations/:id/read { lastReadMessageId }`:
  1. Monotonic update of the caller's `last_read_message_id` (only forward — UUIDv7 string compare).
  2. `HDEL unread:msg:{me} {conversationId}` and recompute `total` (or `HINCRBY` by the delta; simplest correct: `HSET` field 0 then `total` = sum via small Lua — decide in implementation, test both paths for negative-drift).
  3. Emit `READ_UPDATED` to the _other_ participants' user rooms **only if** the reader's `show_read_receipts` is true.
- Status derivation (in message DTOs for the sender): `read` if every other active participant's read pointer ≥ id (DM) / count for "Read by N" (group, ≤100 participants ⇒ one indexed query); else `delivered` if any delivery pointer ≥ id **or** recipient currently online; else `sent`. If the _recipient_ has `show_read_receipts=false`, cap the reported status at `delivered` (arch §11.3).

### WS5.4 — Reconnect backfill (`GET /api/v1/messages/sync?since_id=&limit=`)

- Returns, across **all** the caller's conversations: messages with `id > since_id` (UUIDv7 ⇒ single range scan per conversation set, `ORDER BY id ASC`, limit 500 + `hasMore` flag + `nextSinceId`), minus caller-hidden rows, with tombstones for everyone-deleted ones; plus conversation-level deltas (membership changes, renames) and current unread counts.
- Also advances the caller's `last_delivered_message_id` per conversation to the max returned id.
- This is the client's cold-start and gap-repair contract (arch §4.4): client tracks `last_processed_id`, calls sync on reconnect, dedupes by `message_id`.

**Done when:** two clients exchange messages both directions in <1s locally; a nonce-retried send returns the same `message_id` and increments nothing twice; unread hash matches reality after an interleaved send/read sequence; sync after a dropped connection returns exactly the gap, no duplicates (kill-the-socket integration test).

---

## WS6 — Message operations: delete, reply, forward; conversation ops

**Depends on:** WS5.

### WS6.1 — Delete (`DELETE /api/v1/messages/:id?scope=self|everyone`)

- `scope=everyone`: sender only, and `now() - createdAt ≤ 1h`, else 403 with the spec message; sets `deleted_at` + `deleted_scope='everyone'`, **nulls `content_body`/`attachment_media_id`/`link_preview`** (content is gone, not just flagged); emits `MESSAGE_DELETED { scope:'everyone' }` to participants + `message.deleted` domain event. If it was the conversation's last message, recompute `last_message_*`.
- `scope=self`: any participant, any age; upsert into `message_hides` (idempotent); no WS fan-out to others.
- Attachment S3 object cleanup is deferred to the Stage-9 retention pass (flagged, not silent).

### WS6.2 — Reply & forward

- Reply is a send-time field (WS5.1) — history hydration includes `{ replyTo: { id, senderName, snippet | deleted:true } }`.
- `POST /api/v1/messages/:id/forward { targetConversationIds[] (≤5) }`: caller must have access to the source message (participant + not hidden + not everyone-deleted) and to **each** target (participant / member / not-blocked-DM — "forward-to-blocked blocked" edge); each forward = a fresh `sendMessage()` with `forwardOfMessageId` provenance and copied content/attachment reference; per-target results returned (partial success allowed).

### WS6.3 — Conversation-scoped search (light)

`GET /conversations/:id/messages/search?q=` — access-checked `ILIKE` over `content_body` (limit 50, newest-first), excluding hidden/deleted. MVP explicitly avoids the Stage-3 FTS projection (chat text is private — it must **never** enter `search_documents`); a `pg_trgm` index on messages is deferred until usage data justifies it. _Optional — cut first if the stage runs long._

**Done when:** delete-for-everyone at t+61min → 403 while delete-for-self works; deleted-for-everyone message shows as tombstone to all, hidden message disappears only for the hider; forward to a blocked DM → that target fails, others succeed.

---

## WS7 — Async side effects: push, link preview, notifications, activity

**Depends on:** WS2; producers from WS4–WS6.

### WS7.1 — Device registry (`devices.controller.ts`)

- `PUT /api/v1/devices { platform, pushToken }` — upsert on `push_token` (token may migrate between users on shared devices: upsert reassigns `user_id`), bump `last_seen_at`.
- `DELETE /api/v1/devices/:pushToken` — on logout.
- (Frontend Expo work: `expo-notifications` token registration — out of backend scope, contract published.)

### WS7.2 — Push worker (`src/workers/push.worker.ts`, `@Processor(QUEUES.PUSH)`)

Extends `IdempotentEventHandler` (`consumerName: 'push-worker'`). On `message.sent`:

1. For each `recipientIds` entry (excluding sender): skip if `RealtimeEmitter.isOnline()` (they got the WS frame); skip if participant `is_muted` ("muted shows badge, no alert") or `notifLevel='mentions'` without a mention; skip if `user_notification_settings.messages === false` or `all_enabled === false`.
2. **Collapse:** `SET push:collapse:{userId}:{conversationId} 1 NX EX 30` — already set ⇒ skip (one push per conversation burst).
3. Load `user_devices`; `PushDriver.send(tokens, { title: senderName, body: preview, data: { conversationId, messageId } })`.

`PushDriver` interface + `LogPushDriver` (structured-logs the payload — what CI asserts) + `FcmPushDriver` (behind `PUSH_DRIVER=fcm`; `firebase-admin` dependency added only with this driver; invalid-token responses prune `user_devices`). Provider chosen by config in `MessagingModule`/`QueueModule`.

### WS7.3 — Link-preview worker (`src/workers/link-preview.worker.ts`, `@Processor(QUEUES.LINK_PREVIEW)`)

- Job (not domain event): `{ messageId, url }`. Guards, in order: scheme ∈ {http, https}; DNS-resolve and reject private/loopback/link-local ranges (**SSRF**); 5s timeout; follow ≤3 redirects re-validating each hop; read ≤512KB.
- Parse OG/meta title/description/image → `messages.link_preview = { url, title, description, imageUrl, siteName }` → `MESSAGE_UPDATED` to participant user-rooms. Failures are terminal-silent (no retry storms; message stays preview-less).

### WS7.4 — Notification & activity arms

- `notification-fan-out.worker.ts`: arms for `conversation.created` (`type='group'`, recipients = `memberIds` minus creator, text "added you to a group", category `activities`) and `conversation.member_added` (same text, single recipient). Messages themselves never write notification rows (§0).
- `activity-log.worker.ts`: arm for `conversation.created` with `type='community'` → "Started a discussion in a community" (actor = creator) — the dev-plan's "community discussions started" projection.

**Done when:** offline recipient (presence expired) with the log driver produces exactly one logged push per conversation per 30s burst; muted participant gets badge counts but no push; a malicious `http://169.254.169.254/` link produces no fetch (unit-tested guard) and no preview.

---

## WS8 — Seed, tests, verification & exit gate

**Depends on:** all prior.

### WS8.1 — Seed additions (`prisma/seed.ts`)

Demo messaging graph over the existing seeded users: one DM (with reply + read pointers), one group (3 members, one admin, pinned for one member), one community conversation on a seeded community, ~30 messages including an image message (seed `media_assets` row), a deleted-for-everyone tombstone, and a link-preview message. Idempotent upserts.

### WS8.2 — Unit tests (`*.spec.ts`, colocated)

- `messaging.service.spec.ts`: DM self/blocked/deleted-target rejection; direct-key idempotency; group cap; last-admin auto-promote; pin cap; permission matrix (rename/remove/set-permissions by role).
- `message-flow.service.spec.ts`: content-type discriminated validation (empty text, missing attachment, wrong media kind, location pair); nonce-conflict returns existing; blocked-pair send rejection both directions; read-pointer monotonicity; status derivation incl. `show_read_receipts=false` capping at Delivered.
- `realtime.gateway.spec.ts`: handshake rejection matrix (no token / bad token / pending_onboarding / pending_deletion); typing throttle; WS rate-limit frame.
- `push.worker.spec.ts`: skip-online / skip-muted / skip-prefs-off / mentions-level; collapse window; idempotent redelivery (extends the existing handler-test pattern).
- `link-preview.worker.spec.ts`: SSRF matrix (private IP, redirect-to-private, non-http scheme), OG parse, size/timeout caps.
- Schema specs for the Zod DTOs.

### WS8.3 — Integration tests (`test/integration/*.test.ts`, testcontainers)

- `messaging.test.ts`: REST lifecycle — start DM → send → history → read → unread counts → delete windows → forward; blocked-pair 403s; idempotency-key + nonce dedupe end-to-end.
- `realtime.test.ts` (new, `socket.io-client` dev-dep): connect two authed clients → `NEW_MESSAGE_SUBMIT` → `MESSAGE_NEW` received + ack; typing visible only while the room is open; **cross-node test**: boot two Nest apps against the same containers, client A on node 1, client B on node 2, message crosses via the Redis adapter.
- `messaging-sync.test.ts`: send N while client disconnected → reconnect → `sync?since_id=` returns exactly the gap, advances delivered pointer, no dupes on overlap replay.
- `push.test.ts`: offline recipient → `message.sent` → log-driver assertion incl. collapse; group-invite notification row created via the bus.
- `migration.test.ts` (extend): Stage-4 indexes/constraints present.
- `event-bus.test.ts` (extend): `message.sent` → PUSH routing; redelivery idempotent.

### WS8.4 — Verification plan

```bash
npm run lint && npm run typecheck
npm test
npm run test:integration
npx prisma migrate deploy          # against testcontainers
docker build -f infra/docker/Dockerfile.api .
```

Manual (via `npm run dev`, two browser/device sessions with valid Clerk tokens):

1. Start a DM; exchange messages both ways in real time; kill one client's network → other keeps sending → reconnect → `sync` fills the gap once.
2. Attachment flow: presign `chat_image` → PUT → complete → send image message → renders via CDN URL.
3. Reply, then forward to a group; forward to a blocked user's DM fails.
4. Delete-for-everyone within the hour (tombstone appears live on the peer); after an hour only delete-for-self offered.
5. Read receipts: peer read moves Sent→Read live; disable `showReadReceipts` → sender stuck at Delivered.
6. Pin 5 conversations, 6th rejected; mute a conversation → badge grows, no push (log driver).
7. Community chat: join a seeded community → open chat → send; second member sees it; (simulate ban via SQL) → send now 403s.
8. Group: create with 3, rename as admin, member rename → 403; everyone leaves → conversation gone from inboxes.
9. Typing indicator appears only with the conversation open and stops on `TYPING_STOP`/disconnect.
10. Like someone's post → live `NOTIFICATION_BADGE` frame arrives (WS3.3 wiring).
11. `GET /api/docs` lists all new endpoints.

### WS8.5 — Exit gate checklist (dev-plan Stage 4 gate + stage-specific)

- [x] Migration applies clean; constraints/indexes asserted in tests. _(`migration.test.ts` — Stage-4 indexes/CHECKs + FTS regression guard.)_
- [x] Two clients exchange messages in real time **across two WS nodes** (Redis adapter proven in CI). _(`realtime.test.ts` — two Nest apps on one Redis.)_
- [x] Offline recipient gets a (log-driver) push and a clean, duplicate-free backfill on reconnect. _(`push.worker.spec.ts` skip/collapse matrix; `messaging.test.ts` sync-gap test.)_
- [x] Blocked users can't DM in either direction (start, send, forward). _(unit + `messaging.test.ts`.)_
- [x] `client_nonce` + `Idempotency-Key` dedupe both transports. _(`messaging.test.ts` + WS `realtime.test.ts`.)_
- [x] Delete-for-everyone ≤1h / delete-for-self semantics; tombstones consistent.
- [x] Read receipts (Sent/Delivered/Read, "Read by N") incl. the disable path. _(`message-flow.service.spec.ts` deriveStatus/markRead.)_
- [x] Pin ≤5; mute = badge-without-alert; per-conversation notif level respected by push.
- [x] Group ≤100 under concurrency; ≥1 admin invariant; empty group auto-deletes.
- [x] Community chat access derived from membership (ban/leave revokes instantly). _(`messaging.test.ts` community suite.)_
- [x] Gateway keys by internal user id; pending-onboarding/deletion rejected at handshake (WS0 debt closed). _(`realtime.gateway.spec.ts` + `realtime.test.ts` handshake matrix.)_
- [x] Notification badge pushes live over WS (Stage-1 debt closed); `[DIAG notif]` removed.
- [x] Full CI green: lint → typecheck → unit (314) → integration (56) → migrate deploy → docker build.

---

### WS8.6 — Verification status (2026-07-08)

**✅ Stage 4 is implemented and verified.** lint + typecheck clean; **314 unit** + **56 integration** tests green; `nest build` succeeds. Every exit-gate row above is backed by automated coverage (test files noted inline).

**Two defects found during verification and fixed:**

1. **Migration dropped the Stage 3 FTS objects.** `prisma migrate dev` auto-generated `DROP COLUMN search_documents.tsv` + `DROP INDEX search_documents_tsv_idx` + `DROP INDEX post_tags_tag_trgm_idx` at the top of the Stage-4 migration — those are raw-SQL objects invisible to `schema.prisma`, so Prisma diffed them as removals. Applying the migration would have silently broken `/search`. The drops were removed by hand (comment left in `migration.sql`) and a regression guard added to `migration.test.ts`.
2. **Gateway shutdown crash.** The WS0.2 Redis adapter quit its dedicated connections in `onModuleDestroy`, which runs **before** Nest disposes the SocketModule → socket.io's `adapter.close()` called `punsubscribe` on a dead connection and threw `Connection is closed`, breaking teardown of every `AppModule` integration suite (and graceful prod shutdown). Cleanup moved to `onApplicationShutdown` (runs after dispose).

**⏳ Not automated — manual + procurement-gated (see Appendix C):** the WS8.4 manual checklist items that need real devices/credentials — real Clerk tokens across two live sessions, `chat_image` CDN render, and **live push via `PUSH_DRIVER=fcm`**. The push pipeline is proven end-to-end on the `log` driver; enabling `fcm` requires a Firebase project + service-account JSON (procurement). These are **not** exit-gate blockers.

---

## Appendix A — New/changed files at a glance

**New module** — `src/modules/messaging/` (controllers: conversations/messages/devices; services: messaging/message-flow; schemas; barrel).

**New workers** — `src/workers/push.worker.ts`, `src/workers/link-preview.worker.ts`; push drivers under `src/lib/push/` (`push-driver.ts`, `log.driver.ts`, `fcm.driver.ts`).

**Changed** — `prisma/schema.prisma` (+ migration w/ raw SQL); `src/modules/realtime/{realtime.gateway,realtime.module,index}.ts` (+ new `realtime-emitter.service.ts`); `src/lib/domain/events/event-envelope.ts`; `src/lib/queue/{queues,queue.module,job-names}.ts`; `src/workers/{dispatcher,notification-fan-out}.worker.ts`; `src/modules/profile/activity-log.worker.ts`; `src/lib/config/config.schema.ts` + `.env.example`; `src/app.module.ts`; `prisma/seed.ts`; `package.json` (`@socket.io/redis-adapter`, dev `socket.io-client`).

## Appendix B — Edge-case coverage map (arch §11.6 → where handled)

| Edge case                                  | Handled in                                                            |
| ------------------------------------------ | --------------------------------------------------------------------- |
| Message to/from blocked user               | WS4.2 (start), WS5.1 step 1 (send), WS6.2 (forward)                   |
| Empty/whitespace-only message              | WS5.1 Zod `.trim().min(1)`                                            |
| Text ≤5000                                 | WS1.3 column cap + WS5.1 Zod                                          |
| Per-type file caps/formats                 | Existing `MEDIA_CAPS` (chat kinds) + WS5.1 kind/ownership/ready check |
| Audio >10min auto-stop                     | Client-side; server enforces byte cap only                            |
| Offline → queue+retry, "sent when online"  | Client queue + WS5.1 nonce idempotency + WS5.4 sync                   |
| Recipient deleted → block                  | WS4.2 target check + WS5.1 re-check                                   |
| Self-conversation blocked                  | WS4.2                                                                 |
| Forward-to-blocked blocked                 | WS6.2                                                                 |
| Rapid messages rate-limited ("Slow down…") | REST `@RateLimit('messaging')`; WS3.1 limiter + `ERROR slow_down`     |
| Link preview generated                     | WS7.3 (SSRF-guarded worker)                                           |
| Muted = badge, no alert                    | WS7.2 skip + counters still increment (WS5.1)                         |
| Pin >5 restricted                          | WS4.5                                                                 |
| Delete-for-everyone ≤1h else self          | WS6.1                                                                 |
| Typing hidden for offline                  | WS3.1 room membership + presence expiry                               |
| Duplicate submission                       | nonce unique index + `Idempotency-Key`                                |
| Group auto-delete when empty               | WS4.5                                                                 |
| Leaving community removes chat access      | WS4.4 derive-at-check-time                                            |
| Read-receipt disable → "Delivered" only    | WS5.3                                                                 |
| Reconnect backfill, no duplicates          | WS5.4                                                                 |

## Appendix C — Open items flagged for product/procurement (do not block build)

1. **FCM/APNs credentials** — pipeline ships on the `log` driver; flipping `PUSH_DRIVER=fcm` needs a Firebase project + service-account JSON (procurement doc). **Automation status:** the full push path (offline detection → mute/prefs gating → 30s collapse → device-token load → driver dispatch → invalid-token pruning) is unit-tested on the `log` driver; the `FcmPushDriver` itself is **not** exercised in CI (no credentials) and its live behaviour + the WS8.4 real-device push check stay manual until procurement lands.
2. **Group-chat pair-blocking semantics** — MVP does not filter group fan-out by pair blocks (§0 decision); confirm with product.
3. **Last-admin auto-promote on leave** (WS4.5) — MVP behavior pending the Stage-5 role-transfer UX.
4. **Message retention / attachment GC** for deleted messages — deferred to Stage 9 data-retention work.

---

_End of Stage 4 implementation plan._
