## Stage 4 — Messaging & Real-time

Conversations come in three types: `direct` (1:1 DM), `group` (2-100 members, admin/member roles), and `community` (auto-provisioned 1:1 mapping to a Community's discussion chat, membership derived from community membership rather than explicit invites). All messaging routes require standard auth (`ClerkAuthGuard`) and the onboarding gate (`OnboardingGuard`) — none are `@Public()` or `@SkipOnboarding()`. Route handlers with no explicit `@HttpCode` follow Nest defaults: `POST` → `201`, `GET`/`PATCH`/`DELETE` → `200`.

### Conversations

#### `POST /api/v1/conversations`

**Auth:** Bearer required
**Rate limit class:** default (100/min/user)

Creates or resolves a direct (1:1) conversation, or creates a new group conversation. Body is a discriminated union on `type`; validated via `createConversationSchema` (a `ZodValidationPipe` is applied per-param in the controller since discriminated unions can't back a DTO class).

- **`type: "direct"`**: idempotent — if a direct conversation between the caller and `targetUserId` already exists (unique `directKey = sorted(userA,userB).join(':')`), the existing conversation is returned instead of creating a new one (`created: false`). Blocked pairs cannot start a DM.
- **`type: "group"`**: creator becomes `admin`; all `memberIds` become `member`. Total participants (creator + memberIds, de-duplicated) capped at **100**. Optional `avatarMediaId` must reference a `ready` media asset of kind `chat_image` owned by the caller.
- Community conversations are **never** created here — they are lazily resolved via `GET /communities/:id/conversation`.

**Request body:** `createConversationSchema`

Direct:

```json
{ "type": "direct", "targetUserId": "018f2a3b-7c1e-7c33-8f21-0a9e6b1d2c44" }
```

Group:

```json
{
  "type": "group",
  "title": "Founders Chat",
  "memberIds": ["018f2a3b-...-01", "018f2a3b-...-02"],
  "avatarMediaId": "018f2a3b-...-avatar"
}
```

**Response `201` (direct):**

```json
{
  "conversation": {
    "id": "018f2a3b-...",
    "type": "direct",
    "title": null,
    "avatarMediaId": null,
    "communityId": null,
    "createdBy": "018f2a3b-...",
    "sendPermission": "everyone",
    "addPermission": "everyone",
    "directKey": "018f2a3b-...:018f2a3b-...",
    "lastMessageId": null,
    "lastMessageAt": null,
    "createdAt": "2026-07-11T10:00:00.000Z",
    "deletedAt": null
  },
  "created": true
}
```

**Response `201` (group):**

```json
{ "conversationId": "018f2a3b-7c1e-7c33-8f21-0a9e6b1d2c44" }
```

**Errors:**

- `409` — direct: `targetUserId` equals caller (cannot start a conversation with yourself)
- `404` — direct/group: target user or a member does not exist, or is soft-deleted/suspended/pending-deletion ("Recipient is unavailable")
- `403` — direct: messaging is blocked between the two users
- `422` — group: member count (creator + memberIds) exceeds 100; or Zod validation failure
- `400` — group: `avatarMediaId` not found, not owned by caller, not `ready`, or wrong media kind

---

#### `GET /api/v1/conversations`

**Auth:** Bearer required

Returns the caller's inbox: all non-deleted conversations they participate in, pinned conversations first, then ordered by `lastMessageAt` descending. Keyset-paginated.

**Query params:** `listConversationsSchema`

- `cursor` (string, optional) — opaque cursor; pass back the `nextCursor` from the previous page (internally a `conversationId` used as a Prisma cursor)
- `limit` (int, 1-50, default 30)

**Response `200`:**

```json
{
  "conversations": [
    {
      "conversationId": "018f2a3b-...",
      "type": "direct",
      "title": null,
      "avatarMediaId": null,
      "communityId": null,
      "isPinned": false,
      "isMuted": false,
      "notifLevel": "all",
      "lastMessageAt": "2026-07-11T09:55:00.000Z",
      "lastMessagePreview": "Sounds good, see you then!",
      "unreadCount": 3,
      "peer": { "userId": "018f2a3b-...", "isOnline": true }
    }
  ],
  "nextCursor": "018f2a3b-7c1e-7c33-..."
}
```

Notes:

- `peer` is only present for `type: "direct"` conversations; `isOnline` is forced `false` if the peer's own `showOnlineStatus` profile setting is off, regardless of actual connection state.
- `lastMessagePreview` is a short text summary (emoji-prefixed for non-text types, e.g. `"📷 Photo"`, `"🎤 Voice message"`, `"📄 Document"`, `"📍 Location"`; `"This message was deleted"` if tombstoned).
- `unreadCount` comes from a Redis hash (`unread:msg:{userId}`), not a DB count.

**Errors:** none beyond standard auth/validation.

---

#### `GET /api/v1/conversations/unread-counts`

**Auth:** Bearer required

Lightweight badge endpoint — per-conversation and total unread message counts from the Redis unread hash (same source `listInbox` uses), without loading full conversation objects.

**Response `200`:**

```json
{
  "conversations": { "018f2a3b-...": 3, "018f2a3b-...-2": 1 },
  "total": 4
}
```

---

#### `GET /api/v1/communities/:id/conversation`

**Auth:** Bearer required

Resolves (and lazily creates, on first access) the single discussion conversation backing a community. Requires the caller to be an **active** community member and the community's discussions feature to be enabled. On success, upserts the caller's `ConversationParticipant` row (creates one with `role: member` if missing) so per-user prefs/read pointers have a home — subsequent message reads/sends against this conversation work normally.

**Path params:** `id` — community id (UUID)

**Response `200`:**

```json
{
  "conversation": {
    "id": "018f2a3b-...",
    "type": "community",
    "title": "Acme Builders",
    "avatarMediaId": null,
    "communityId": "018f2a3b-...",
    "createdBy": "018f2a3b-...",
    "sendPermission": "everyone",
    "addPermission": "everyone",
    "directKey": null,
    "lastMessageId": null,
    "lastMessageAt": null,
    "createdAt": "2026-07-11T10:00:00.000Z",
    "deletedAt": null
  }
}
```

**Errors:**

- `404` — community not found (or soft-deleted)
- `403` — caller is not an active member of the community; or discussions are disabled for this community

---

#### `PATCH /api/v1/conversations/:id`

**Auth:** Bearer required

Admin-only rename/re-icon/permission update. **Direct conversations cannot be edited** (`400`). Applies to `group` and `community` conversations. At least one field must be supplied.

**Path params:** `id` — conversation id

**Request body:** `patchConversationSchema` (all optional, ≥1 required)

```json
{
  "title": "Founders Chat v2",
  "avatarMediaId": "018f2a3b-...",
  "sendPermission": "admins",
  "addPermission": "everyone"
}
```

- `avatarMediaId` may be `null` to clear it.
- `sendPermission`/`addPermission`: `"everyone" | "admins"`. When `sendPermission: "admins"` on a `group`, only participants with `role: "admin"` may send; on a `community`, only community `admin`/`moderator` roles may send.

**Response `200`:** the updated `Conversation` row (same shape as the create-direct example above, with fields patched).

**Errors:**

- `400` — conversation is `direct` (cannot be edited); or no fields supplied (Zod refine); or `avatarMediaId` invalid/not owned/not ready/wrong kind
- `403` — caller is not an `admin` participant
- `404` — conversation not found

---

#### `PATCH /api/v1/conversations/:id/participants/me`

**Auth:** Bearer required

Updates the caller's own per-conversation preferences. Works for any participant (including community members — a participant row is upserted lazily if missing). At least one field must be supplied.

**Path params:** `id` — conversation id

**Request body:** `patchMyParticipantSchema` (all optional, ≥1 required)

```json
{ "isMuted": true, "isPinned": true, "notifLevel": "mentions", "showReadReceipts": false }
```

Pinning is capped at **5** pinned conversations per user (`isPinned: true` on a 6th throws `422`).

**Response `200`:** the updated `ConversationParticipant` row:

```json
{
  "conversationId": "018f2a3b-...",
  "userId": "018f2a3b-...",
  "role": "member",
  "isMuted": true,
  "isPinned": true,
  "notifLevel": "mentions",
  "showReadReceipts": false,
  "lastReadMessageId": "018f2a3b-...",
  "lastDeliveredMessageId": "018f2a3b-...",
  "joinedAt": "2026-07-01T12:00:00.000Z"
}
```

**Errors:**

- `403` — not a participant / not an active community member
- `422` — pin cap (5) exceeded; or Zod refine (no fields supplied)

---

#### `POST /api/v1/conversations/:id/participants`

**Auth:** Bearer required
**Rate limit class:** `messaging` (30/min/user)

Adds members to a **group** conversation only. If the conversation's `addPermission` is `"admins"`, caller must be a group `admin`. Already-existing participants in the `userIds` list are silently skipped (not double-added, not errored). Concurrency-safe via a row lock on the conversation during the cap check.

**Path params:** `id` — conversation id

**Request body:** `addParticipantsSchema`

```json
{ "userIds": ["018f2a3b-...-a", "018f2a3b-...-b"] }
```

**Response `201`:**

```json
{ "added": ["018f2a3b-...-a", "018f2a3b-...-b"] }
```

(Only the ids that were newly inserted — already-present ids are omitted.)

**Errors:**

- `400` — conversation is not a `group`
- `403` — `addPermission: "admins"` and caller is not an admin
- `404` — one of `userIds` doesn't exist / is suspended / pending-deletion
- `422` — resulting participant count would exceed 100

---

#### `DELETE /api/v1/conversations/:id/participants/:userId`

**Auth:** Bearer required

Removes a participant from a **group** conversation. Pass the literal string `me` as `:userId` to leave the group yourself. Any participant may remove themself; removing **another** participant requires the caller to be an `admin`.

Side effects:

- If this was the **last** remaining participant, the conversation is soft-deleted (`deletedAt` set).
- If removal leaves the group with **no admins**, the longest-tenured remaining member (by `joinedAt`) is auto-promoted to `admin` (MVP behavior — no explicit "transfer ownership" UX yet).

**Path params:** `id` — conversation id, `userId` — target user id or `"me"`

**Response `200`:**

```json
{ "removed": "018f2a3b-7c1e-7c33-8f21-0a9e6b1d2c44" }
```

**Errors:**

- `400` — conversation is not a `group`
- `403` — caller is removing someone else and is not an admin
- `404` — target is not a participant

---

#### `PATCH /api/v1/conversations/:id/participants/:userId/role`

**Auth:** Bearer required

Changes a participant's role in a **group** conversation. Caller must be an `admin`. The last remaining admin cannot be demoted to `member` (must promote someone else first).

**Path params:** `id` — conversation id, `userId` — target user id

**Request body:** `patchParticipantRoleSchema`

```json
{ "role": "admin" }
```

**Response `200`:**

```json
{ "userId": "018f2a3b-...", "role": "admin" }
```

**Errors:**

- `400` — conversation is not a `group`
- `403` — caller is not an admin
- `404` — target is not a participant
- `422` — attempting to demote the sole remaining admin

---

### Messages

All message content types (`text | image | audio | document | location`) share one Zod discriminated union, `sendMessageSchema`, used identically by the REST send endpoint **and** the WS `NEW_MESSAGE_SUBMIT` frame — so payloads for both transports are identical.

| contentType                    | fields                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `text`                         | `contentBody` (1-5000 chars, required), `replyToMessageId?`, `clientGeneratedNonce?`                                |
| `image` / `audio` / `document` | `attachmentMediaId` (uuid, required), `contentBody?` (caption, ≤5000), `replyToMessageId?`, `clientGeneratedNonce?` |
| `location`                     | `location: { lat, lng }` (required), `contentBody?`, `replyToMessageId?`, `clientGeneratedNonce?`                   |

`clientGeneratedNonce` (string, ≤64 chars) is the **dedupe mechanism for message sends** — use it instead of the generic `Idempotency-Key` header. It's persisted per `(conversationId, senderId, clientNonce)` with a unique DB constraint; a retried send with the same nonce returns the original message (`"deduped": true`) with **no side effects re-run** (no duplicate fan-out, no duplicate unread increment). Always generate a fresh UUID/nonce per logical send and resend the same nonce on retry.

#### `POST /api/v1/conversations/:id/messages`

**Auth:** Bearer required
**Rate limit class:** `messaging` (30/min/user)

Sends a message into a conversation (direct/group/community). Business rules:

- Caller must have access: existing participant, or (for `community`) an active community member — a participant row is upserted lazily.
- If `conversation.sendPermission === "admins"`: group requires caller `role: admin`; community requires caller to be community `admin`/`moderator`.
- Community conversations additionally gate sends through the community's discussion-access setting (`everyone` → any active member; `admins` → moderator+) — independent from the general `sendPermission` field.
- Direct conversations: blocked pairs cannot send (re-checked on every send, not just at conversation creation).
- `replyToMessageId`, if set, must reference a message in the **same conversation** that hasn't been deleted-for-everyone.
- Attachment messages (`image`/`audio`/`document`) require the `attachmentMediaId` to be a `ready` media asset owned by the sender, of the matching kind (`chat_image`/`chat_audio`/`chat_document`). This check is **skipped for forwards** (see `POST /messages/:id/forward`) since the forwarder doesn't own the original attachment.
- On success: updates the conversation's `lastMessageId`/`lastMessageAt`, fans out `MESSAGE_NEW` over WS to all other participants, increments each recipient's Redis unread counters (and pushes a live `UNREAD_COUNTS` refresh to connected recipients), and — if link previews are enabled and the body contains a URL — enqueues an async link-preview fetch (result arrives later via `MESSAGE_UPDATED`).

**Path params:** `id` — conversation id

**Request body:** `sendMessageSchema` (example: text)

```json
{
  "contentType": "text",
  "contentBody": "Sounds good, see you then!",
  "replyToMessageId": "018f2a3b-...",
  "clientGeneratedNonce": "c9f1b2a0-4e2e-4b7a-8b1a-9f6b6d1e2a10"
}
```

**Response `201`:**

```json
{
  "message": {
    "id": "018f2a3b-7c20-7c33-8f21-0a9e6b1d2c99",
    "conversationId": "018f2a3b-...",
    "senderId": "018f2a3b-...",
    "contentType": "text",
    "contentBody": "Sounds good, see you then!",
    "attachmentMediaId": null,
    "location": null,
    "replyToMessageId": "018f2a3b-...",
    "forwardOfMessageId": null,
    "linkPreview": null,
    "createdAt": "2026-07-11T09:55:00.000Z",
    "deleted": false
  },
  "deduped": false
}
```

Note: this response is **not** hydrated with `sender`/`replyTo`/`status` fields (those are only added on `GET .../messages` reads) — the client already knows who it sent as and typically renders optimistically.

**Errors:**

- `400` — reply target not found in this conversation, or reply target is deleted-for-everyone; attachment not found/not owned/not ready/wrong kind
- `403` — not a participant/active community member; send permission restricted to admins; community discussion-send not allowed; blocked pair (direct)
- `422` — Zod validation (e.g. empty/whitespace-only text body)

---

#### `GET /api/v1/conversations/:id/messages`

**Auth:** Bearer required

Message history for a conversation, keyset-paginated backwards in time. Excludes messages the caller has hidden (`scope: "self"` deletes). Each message is hydrated with sender summary, reply snippet, and (for the caller's own messages) delivery/read `status`.

**Path params:** `id` — conversation id

**Query params:** `listMessagesSchema`

- `before` (uuid, optional) — keyset cursor: returns messages with `id < before` (UUIDv7 ids are chronologically sortable, so this means "older than this message")
- `limit` (int, 1-100, default 30)

**Response `200`:**

```json
{
  "messages": [
    {
      "id": "018f2a3b-7c20-...",
      "conversationId": "018f2a3b-...",
      "senderId": "018f2a3b-...",
      "contentType": "text",
      "contentBody": "Sounds good, see you then!",
      "attachmentMediaId": null,
      "location": null,
      "replyToMessageId": "018f2a3b-...",
      "forwardOfMessageId": null,
      "linkPreview": null,
      "createdAt": "2026-07-11T09:55:00.000Z",
      "deleted": false,
      "sender": {
        "id": "018f2a3b-...",
        "name": "Jane Doe",
        "username": "janedoe",
        "avatarUrl": "https://cdn.example.com/..."
      },
      "replyTo": {
        "id": "018f2a3b-...",
        "senderId": "018f2a3b-...",
        "snippet": "What time works for you?"
      },
      "status": { "state": "read", "readBy": 2 }
    }
  ],
  "nextBefore": "018f2a3b-7c1a-..."
}
```

**Important — ordering:** the array is returned **newest-first** (`ORDER BY id DESC`, the same order as `nextBefore` paging deeper into history). If your chat UI renders oldest-at-top/newest-at-bottom, reverse this array client-side before appending to the top of the message list. Pass the previous page's `nextBefore` as the next request's `before` to keep loading older messages; `nextBefore` is omitted/`undefined` once a page returns fewer than `limit` rows (no more history).

A deleted-for-everyone message appears as a tombstone:

```json
{
  "id": "018f2a3b-...",
  "conversationId": "018f2a3b-...",
  "senderId": "018f2a3b-...",
  "deleted": true,
  "createdAt": "2026-07-11T09:00:00.000Z"
}
```

`status.state` (only present on messages the caller sent) is one of `"sent" | "delivered" | "read"`, and `readBy` is the count of other participants who have read it (participants with `showReadReceipts: false` cap the visible status at `"delivered"` and are excluded from `readBy`).

**Errors:**

- `403` — not a participant / not an active community member
- `404` — conversation not found

---

#### `GET /api/v1/conversations/:id/messages/search`

**Auth:** Bearer required

Simple in-conversation text search (case-insensitive substring match on `contentBody` — **not** full-text search). Excludes deleted-for-everyone and caller-hidden messages. Returns at most 50 results, newest-first, **not** hydrated with sender/reply/status.

**Path params:** `id` — conversation id

**Query params:** `searchMessagesSchema`

- `q` (string, 1-200 chars, required)

**Response `200`:**

```json
{
  "messages": [
    {
      "id": "018f2a3b-...",
      "conversationId": "018f2a3b-...",
      "senderId": "018f2a3b-...",
      "contentType": "text",
      "contentBody": "let's meet at the cafe",
      "attachmentMediaId": null,
      "location": null,
      "replyToMessageId": null,
      "forwardOfMessageId": null,
      "linkPreview": null,
      "createdAt": "2026-07-10T14:00:00.000Z",
      "deleted": false
    }
  ]
}
```

**Errors:**

- `403` — not a participant / not an active community member
- `422` — `q` missing or empty

---

#### `POST /api/v1/conversations/:id/read`

**Auth:** Bearer required

Advances the caller's read pointer for a conversation. **Monotonic-only** — passing an older `lastReadMessageId` than the current pointer is a silent no-op (UUIDv7 lexical compare doubles as time compare). Reading also implies delivery up to that point (advances `lastDeliveredMessageId` too, if behind). Resets this conversation's entry in the caller's Redis unread hash and recomputes the `total`; pushes a live `UNREAD_COUNTS` WS event to the caller. If the caller has `showReadReceipts: true`, broadcasts `READ_UPDATED` to the other participants.

**Path params:** `id` — conversation id

**Request body:** `markReadSchema`

```json
{ "lastReadMessageId": "018f2a3b-7c20-7c33-8f21-0a9e6b1d2c99" }
```

**Response `200`:**

```json
{ "lastReadMessageId": "018f2a3b-7c20-7c33-8f21-0a9e6b1d2c99" }
```

**Errors:**

- `403` — not a participant / not an active community member
- `400` — `lastReadMessageId` does not belong to this conversation

---

#### `GET /api/v1/messages/sync`

**Auth:** Bearer required

**Critical for offline/reconnect handling.** Unlike `GET /conversations/:id/messages`, this is **not scoped to a single conversation** — it backfills new messages across **every** conversation the caller participates in, in ascending id order, since a given watermark. Call this immediately after a WebSocket reconnects (or after any period offline/backgrounded) to catch anything missed while disconnected, since WS delivery is best-effort and not replayed by the gateway itself. Also advances the caller's `lastDeliveredMessageId` per touched conversation, and returns fresh unread counts in the same payload.

**Query params:** `syncSchema`

- `since_id` (uuid, optional) — omit on first sync (e.g. fresh login) to get the most recent `limit` messages across all conversations; pass the last `nextSinceId` you've seen to resume
- `limit` (int, 1-500, default 500)

**Response `200`:**

```json
{
  "messages": [
    {
      "id": "018f2a3b-...",
      "conversationId": "018f2a3b-...",
      "senderId": "018f2a3b-...",
      "contentType": "text",
      "contentBody": "...",
      "attachmentMediaId": null,
      "location": null,
      "replyToMessageId": null,
      "forwardOfMessageId": null,
      "linkPreview": null,
      "createdAt": "2026-07-11T09:00:00.000Z",
      "deleted": false
    }
  ],
  "hasMore": true,
  "nextSinceId": "018f2a3b-7c1f-...",
  "unread": { "conversations": { "018f2a3b-...": 3 }, "total": 3 }
}
```

**Reconnect recipe:**

1. On socket `connect`, call `GET /messages/sync?since_id=<lastKnownMessageId>`.
2. Merge `messages` into local stores (they may span many conversations); update badges from `unread`.
3. If `hasMore: true`, immediately call again with `since_id = nextSinceId` until `hasMore: false`.
4. Re-emit `CONVERSATION_OPEN` over WS for whatever conversation screen is currently active (room membership does not survive a reconnect).

If the caller has no conversations at all, returns `{ "messages": [], "hasMore": false, "nextSinceId": <echoed since_id or null>, "unread": {...} }`.

**Errors:** none beyond standard auth/validation.

---

#### `DELETE /api/v1/messages/:id`

**Auth:** Bearer required

Deletes a message, with two distinct scopes selected via `?scope=`:

- **`self`** (default) — hides the message for the caller only (upserts a `MessageHide` row). Everyone else still sees it. No time limit, no side effects broadcast.
- **`everyone`** — **sender only**, and only within **1 hour** of `createdAt`. Tombstones the message: clears `contentBody`, `attachmentMediaId`, `linkPreview`, `location`; sets `deletedScope: "everyone"` and `deletedAt`. If it was the conversation's last message, recomputes `lastMessageId`/`lastMessageAt` from the next-most-recent message. Broadcasts `MESSAGE_DELETED` to all participants.

**Path params:** `id` — message id

**Query params:** `deleteMessageSchema`

- `scope`: `"self" | "everyone"` (default `"self"`)

**Response `200`:**

```json
{ "id": "018f2a3b-7c20-7c33-8f21-0a9e6b1d2c99", "scope": "everyone" }
```

**Errors:**

- `404` — message not found
- `403` — caller lacks access to the conversation; or `scope=everyone` and caller is not the sender; or `scope=everyone` and more than 1 hour has elapsed since sending

---

#### `POST /api/v1/messages/:id/forward`

**Auth:** Bearer required
**Rate limit class:** `messaging` (30/min/user)

Re-sends a message's content (text/attachment reference/location) into up to 5 other conversations, each as a brand-new message with `forwardOfMessageId` pointing back at the source. Cannot forward a message that's been deleted-for-everyone, or one the caller has hidden (`scope: self` delete) for themselves. Each target conversation goes through the **full** `sendMessage` pipeline (permission checks, block checks, fan-out, unread increments) independently — a failure on one target (e.g. no longer a participant there) does not roll back or block the others.

**Path params:** `id` — source message id

**Request body:** `forwardMessageSchema`

```json
{ "targetConversationIds": ["018f2a3b-...-1", "018f2a3b-...-2"] }
```

**Response `201`:**

```json
{
  "results": [
    { "conversationId": "018f2a3b-...-1", "ok": true, "messageId": "018f2a3b-7c30-..." },
    {
      "conversationId": "018f2a3b-...-2",
      "ok": false,
      "error": "Not a participant in this conversation"
    }
  ]
}
```

Note: the endpoint returns `201` even when some/all per-target sends fail — check each result's `ok` field; `error` is the raw exception message when `ok: false`.

**Errors** (these abort the whole call, before per-target fan-out begins):

- `404` — source message not found
- `400` — source message is deleted-for-everyone, or the caller has hidden it
- `403` — caller lacks access to the source message's conversation
- `422` — `targetConversationIds` empty or >5 entries

---

### Push Devices (cross-reference)

`PUT /api/v1/devices` and `DELETE /api/v1/devices/:pushToken` register/unregister push tokens used for offline message delivery (the push-notification worker checks `RealtimeEmitter.isOnline()` and only sends a push if the recipient has no live socket). Full request/response docs live in the Stage-1 section — `PUT` upserts by `pushToken` (a token can migrate to a different `userId` on a shared device) and returns `{ "success": true }`; `DELETE` removes the token only if it belongs to the caller.

---

### WebSocket Gateway (Socket.IO)

Single gateway, default namespace (`@WebSocketGateway({ cors: { origin: '*' } })`), backed by a Socket.IO Redis adapter (attached to the cache Redis instance) so emits reach sockets on any API node, not just the one a client is connected to.

#### Connection / auth handshake

Pass the same Clerk session JWT used for REST calls as a Socket.IO `auth` payload field named `token`:

```js
import { io } from 'socket.io-client';

const socket = io('wss://api.hatch.example.com', {
  transports: ['websocket'], // websocket-only in production (Hetzner/Cloudflare)
  auth: { token: clerkSessionJwt },
});
```

Server-side handshake logic (`handleConnection`):

1. Reads `client.handshake.auth.token`. Missing → immediate disconnect, no error frame.
2. Verifies it as a Clerk session token (`clerkService.verifySessionToken`). Invalid/expired → disconnect.
3. Resolves the Clerk user to an internal `User` row by `clerkId`. Not found (e.g. webhook hasn't synced yet) → disconnect.
4. Rejects (disconnects) if `accountStatus` is `pending_deletion` or `suspended`.
5. Rejects (disconnects) if `isOnboardingComplete` is `false` — mirrors the REST `OnboardingGuard`.
6. On success: stores `{ userId, clerkUserId }` on the socket, joins room `user:{userId}`, and sets `presence:{userId}` in cache Redis with a 60s TTL.

There is **no explicit "connected"/"authenticated" ack event** — the client's success signal is simply that the socket stays connected (Socket.IO's own `connect` event fires client-side regardless of the async auth work in `handleConnection`, so don't treat client-side `connect` alone as proof of a valid session; a bad token results in a near-immediate `disconnect`). Sending `ping` and getting a `pong` ack back is the reliable way to confirm the session is authenticated and live.

#### Client → server events

| Event                | Payload                                                                                      | Effect                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ping`               | _(none)_                                                                                     | Refreshes presence TTL (60s) and throttled `lastActiveAt` write (≤1/5min). Acks with `{ event: 'pong', data: { timestamp: <ISO8601> } }`. Send at an interval **shorter than 60s** (e.g. every 30-45s) to keep presence alive.                                                                                                                    |
| `CONVERSATION_OPEN`  | `{ conversationId: string }`                                                                 | Verifies access (participant or active community member), joins room `conversation:{id}` for typing fan-out. Acks `{ event: 'CONVERSATION_OPENED', data: { conversationId } }` or `{ event: 'ERROR', data: { code: 'forbidden'                                                                                                                    | 'bad_request' } }`. |
| `CONVERSATION_CLOSE` | `{ conversationId: string }`                                                                 | Leaves the `conversation:{id}` room. Acks `{ event: 'CONVERSATION_CLOSED', data: { conversationId } }`.                                                                                                                                                                                                                                           |
| `NEW_MESSAGE_SUBMIT` | `{ conversationId: string, ...sendMessageSchema fields }` (same shape as the REST send body) | Sends a message through the identical `sendMessage` pipeline as the REST endpoint (same permission checks, nonce dedupe, fan-out, unread increments). Rate-limited at 30/60s per user (key `ratelimit:messaging:{userId}`, same class as REST). Acks `{ event: 'MESSAGE_ACK', data: { clientGeneratedNonce, messageId, createdAt } }` on success. |
| `MESSAGES_DELIVERED` | `{ conversationId: string, lastMessageId: string }`                                          | Fire-and-forget: advances the caller's `lastDeliveredMessageId` for that conversation. No ack.                                                                                                                                                                                                                                                    |
| `TYPING_START`       | `{ conversationId: string }`                                                                 | Broadcasts `TYPING` (`isTyping: true`) to the conversation room, excluding the sender. Membership-checked (cached 60s) and throttled to 1 frame per 2s per (user, conversation) — extra calls within the window are silently dropped.                                                                                                             |
| `TYPING_STOP`        | `{ conversationId: string }`                                                                 | Broadcasts `TYPING` (`isTyping: false`) to the conversation room, excluding the sender.                                                                                                                                                                                                                                                           |

`NEW_MESSAGE_SUBMIT` error ack shapes (`{ event: 'ERROR', data: { code, ... } }`):

- `unauthenticated` — socket has no resolved `userId` (shouldn't happen post-handshake)
- `bad_request` — missing `conversationId`
- `invalid_message` — body fails `sendMessageSchema` (includes `issues: <zod issues array>`)
- `slow_down` — rate limit exceeded (30/min)
- `send_failed` — service threw (includes `message: <error message>`, e.g. forbidden/not-found conditions from the REST send)

#### Server → client events

| Event                  | Payload                                                                                                                                                        | Fired when                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONVERSATION_NEW`     | `{ conversationId, type, title? }`                                                                                                                             | A new direct/group conversation is created (to all initial members), or a user is newly added to a group (to that user only).                                   |
| `CONVERSATION_UPDATED` | varies: `{ conversationId, addedUserIds? }` / `{ conversationId, removedUserId? }` / `{ conversationId, title, avatarMediaId, sendPermission, addPermission }` | Participants added/removed, or `PATCH /conversations/:id` changes settings. Broadcast to all current members (plus the removed user, for removals).             |
| `MESSAGE_NEW`          | Message DTO (see `POST .../messages` response `message` shape)                                                                                                 | A new message is sent (REST or WS) — sent to every recipient **except** the sender.                                                                             |
| `MESSAGE_UPDATED`      | `{ conversationId, messageId, linkPreview }`                                                                                                                   | The async link-preview worker finishes fetching OpenGraph metadata for a URL detected in a text message.                                                        |
| `MESSAGE_DELETED`      | `{ conversationId, messageId, scope: 'everyone' }`                                                                                                             | A sender deletes a message for everyone. Sent to all participants.                                                                                              |
| `READ_UPDATED`         | `{ conversationId, userId, lastReadMessageId }`                                                                                                                | A participant with `showReadReceipts: true` marks read via `POST .../read`. Sent to the other participants.                                                     |
| `UNREAD_COUNTS`        | `{ conversations: Record<string, number>, total: number }`                                                                                                     | Pushed to the affected user right after their own unread state changes (new message received, or they mark something read).                                     |
| `NOTIFICATION_BADGE`   | `{ category: string, unreadCounts: Record<string, string> }`                                                                                                   | Pushed by the (non-messaging) notification fan-out worker whenever a general notification is created — covers likes/follows/mentions/etc., not chat messages.   |
| `TYPING`               | `{ conversationId, userId, isTyping: boolean }`                                                                                                                | Broadcast from `TYPING_START`/`TYPING_STOP`, to everyone else currently in that `conversation:{id}` room. Ephemeral — not persisted, not replayed on reconnect. |

All server→client events are plain `.emit()` broadcasts (no client ack expected), routed to Socket.IO rooms:

- `user:{userId}` — every event addressed to a specific user (conversation/message/unread/notification events)
- `conversation:{conversationId}` — typing indicators only, scoped to sockets that called `CONVERSATION_OPEN` for that conversation

#### Presence & reconnect notes

- **Online semantics**: a user is "online" purely if the key `presence:{userId}` exists in cache Redis (`EX 60`, refreshed by every `ping`). It is multi-device aware — the key is only cleared on `disconnect` if that was the user's **last** socket in the `user:{userId}` room (checked via the Socket.IO adapter's room size).
- **`show_online_status` gate**: presence is only ever surfaced to other users through `GET /conversations` (`peer.isOnline` on direct conversations), and only if the peer's profile has `showOnlineStatus: true`; otherwise `isOnline` is reported `false` unconditionally. There is **no dedicated presence-broadcast WS event** (no `PRESENCE_UPDATE` push) — presence is pull-based, checked on-demand when building the inbox response.
- **Typing is ephemeral**: no DB row, no backfill via sync — if a client misses a `TYPING` frame (e.g. brief disconnect), it simply never saw that typing pulse; no gap-filling needed since it self-expires (2s throttle window / next `TYPING_STOP`).
- **Reconnect flow**: WebSocket delivery is best-effort — a disconnected client can miss `MESSAGE_NEW`/`CONVERSATION_UPDATED`/etc. entirely. On every reconnect:
  1. Re-authenticate the socket (new handshake).
  2. Call `GET /messages/sync?since_id=<last message id you have>` (paging via `hasMore`/`nextSinceId`) to backfill missed messages across all conversations and refresh unread badges — this is the source of truth, not the socket.
  3. Re-emit `CONVERSATION_OPEN` for whichever conversation is currently on-screen (room membership is per-socket and does not survive a reconnect).
  4. Optionally emit `MESSAGES_DELIVERED` for the newly-synced messages to update delivery pointers for the sender's read-receipt view.
