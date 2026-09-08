## Stage 5 — Communities

Communities have a **visibility** (`public` | `private`), a **posting access** level
(`everyone` | `approved` | `admins` — enforced by the content module when a post targets
a community, not documented further here), and per-member **roles** forming a strict
hierarchy used for every authorization check in this module:

```
admin (rank 3) ⊃ moderator (rank 2) ⊃ analyst (rank 1) ⊃ member (rank 0)
```

A "requires role X" check passes for any member whose role ranks **at or above** X (e.g.
an endpoint that "requires moderator" is reachable by moderators _and_ admins). Every
check is contextual per-community — there is no global community role — and is
evaluated fresh on each request against the caller's live `community_members` row
(`status` must be `active`; `banned`/removed members fail every check).

**Role caps** (enforced server-side inside an advisory-locked transaction, `409`/`422` on
violation): at most **5 admins**, **15 moderators**, **25 analysts** per community, and a
community must **always have at least 1 active admin** — attempts to demote, ban, or
remove the last admin are rejected with `409 Conflict`.

Join flow: **public** communities grant instant active membership on `POST .../join`.
**Private** communities create a pending `CommunityJoinRequest` instead, requiring
moderator/admin approval via the admin panel.

---

### Discovery & Membership

#### `POST /api/v1/communities`

**Auth:** Bearer required (creator becomes the community's first admin)

Creates a community. The caller is always inserted as `admin` regardless of
`roleAssignments`. Optionally seeds tags, guidelines, additional member role
assignments, and sends invites to `inviteeIds` in the same call. `profileMediaId` /
`coverMediaId` must reference media the caller owns, in `ready` status, of kind
`community_icon` / `community_cover` respectively. Emits `community.created`, plus
`community.joined` for each non-creator role-assignee.

**Request body:** `createCommunitySchema`

```json
{
  "name": "React Native Devs",
  "description": "For folks shipping Expo apps.",
  "category": "Technology",
  "visibility": "public",
  "postingAccess": "everyone",
  "profileMediaId": "0190f1a2-...-uuid",
  "coverMediaId": "0190f1a2-...-uuid",
  "eventsEnabled": true,
  "eventAccess": "everyone",
  "discussionsEnabled": true,
  "discussionAccess": "everyone",
  "tags": ["react-native", "expo"],
  "guidelines": ["Be kind.", "No spam."],
  "roleAssignments": [{ "userId": "0190...-uuid", "role": "moderator" }],
  "inviteeIds": ["0190...-uuid"]
}
```

All fields except `name` are optional; `visibility` defaults to `public`, `postingAccess`
to `everyone`. `roleAssignments` max 45 entries (5 admin + 15 moderator + 25 analyst
headroom); `tags`/`guidelines`/`inviteeIds` max 10/10/20 respectively.

**Response `201`:**

```json
{ "communityId": "0190f2b3-...-uuid" }
```

If another (non-deleted) community already has the same `name`, the response also
includes `"warning": "A community with this name already exists"` (non-blocking).

**Errors:**

- `400` — a media id is not owned by the caller, not `ready`, or wrong `kind`
- `422` — Zod validation failure, `roleAssignments` exceeds a role cap, or an assignee
  user id does not exist
- `401` — missing/invalid session

---

#### `GET /api/v1/communities/recommended`

**Auth:** Bearer required — exempt from the onboarding gate (`@SkipOnboarding` equivalent), reachable during onboarding's "Join Communities" step

Lists communities flagged `isRecommended: true`, ordered by `memberCount` descending.
Each item flags whether the caller is already an active member.

**Response `200`:**

```json
{
  "communities": [
    {
      "id": "0190...-uuid",
      "name": "React Native Devs",
      "description": "For folks shipping Expo apps.",
      "visibility": "public",
      "memberCount": 412,
      "profileMediaId": "0190...-uuid",
      "isMember": false
    }
  ]
}
```

---

#### `GET /api/v1/communities/mine`

**Auth:** Bearer required

Lists communities the caller is an active member of, newest membership first
(`joinedAt` descending). Includes the caller's role in each.

**Response `200`:**

```json
{
  "communities": [
    {
      "id": "0190...-uuid",
      "name": "React Native Devs",
      "description": "For folks shipping Expo apps.",
      "visibility": "public",
      "memberCount": 412,
      "profileMediaId": "0190...-uuid",
      "role": "admin"
    }
  ]
}
```

---

#### `GET /api/v1/communities/:id`

**Auth:** Bearer required

Community detail. **Private communities where the caller is not an active member**
return a truncated "limited" card (no tags/guidelines/roster) plus whether the caller has
a pending join request — used for the discovery/preview screen before joining.

**Path params:** `id` — community UUID

**Response `200` (member, or public community):**

```json
{
  "id": "0190...-uuid",
  "name": "React Native Devs",
  "description": "For folks shipping Expo apps.",
  "category": "Technology",
  "visibility": "public",
  "postingAccess": "everyone",
  "eventsEnabled": true,
  "eventAccess": "everyone",
  "discussionsEnabled": true,
  "discussionAccess": "everyone",
  "memberCount": 412,
  "profileMediaId": "0190...-uuid",
  "coverMediaId": "0190...-uuid",
  "createdBy": "0190...-uuid",
  "tags": ["react-native", "expo"],
  "guidelines": [{ "ordinal": 0, "text": "Be kind." }],
  "adminIds": ["0190...-uuid"],
  "myMembership": { "role": "member", "status": "active", "isApprovedPoster": false },
  "pendingInvite": null,
  "joinRequestPending": false
}
```

`myMembership` is `null` if the caller has never been a member. `pendingInvite` is
`{ "inviteId": "..." }` if the caller has an outstanding invite to this community.

**Response `200` (private, non-member — limited card):**

```json
{
  "id": "0190...-uuid",
  "name": "Founders Only",
  "description": "Invite-only.",
  "visibility": "private",
  "memberCount": 40,
  "profileMediaId": null,
  "limited": true,
  "joinRequestPending": false
}
```

**Errors:**

- `404` — community not found or soft-deleted

---

#### `GET /api/v1/communities/:id/members`

**Auth:** Bearer required (**private communities**: caller must be an active member — required role: member)

Cursor-paginated active member roster, optionally filtered by role. Ordered by
`joinedAt` descending, `userId` descending as tiebreak.

**Path params:** `id` — community UUID
**Query params:**

- `role` — one of `admin` | `moderator` | `analyst` | `member` (optional filter)
- `cursor` — opaque base64 cursor (optional)
- `limit` — 1–100, default 30

**Response `200`:**

```json
{
  "members": [
    {
      "role": "moderator",
      "isApprovedPoster": true,
      "joinedAt": "2026-06-01T12:00:00.000Z",
      "user": {
        "id": "0190...-uuid",
        "username": "jdoe",
        "firstName": "Jane",
        "lastName": "Doe",
        "avatarUrl": "https://cdn.hatch.app/...",
        "headline": "iOS engineer"
      }
    }
  ],
  "nextCursor": "MjAyNi0wNi0wMVQxMjowMDowMC4wMDBaf..."
}
```

**Errors:**

- `404` — community not found
- `403` — private community and caller is not an active member

---

#### `POST /api/v1/communities/:id/join`

**Auth:** Bearer required

Join a community. **Public**: instantly grants active `member` role and emits
`community.joined`. **Private**: creates (or no-ops on an existing) pending join
request and notifies admins via `community.join_requested`; caller must wait for
moderator/admin approval. Idempotent if already an active member. Banned users are
rejected.

**Path params:** `id` — community UUID

**Response `201`:**

```json
{ "status": "joined" }
```

Possible `status` values: `"joined"` (public, newly joined), `"already_member"`
(no-op), `"requested"` (private, pending approval).

**Errors:**

- `404` — community not found
- `403` — caller is banned from this community

---

#### `POST /api/v1/communities/:id/leave`

**Auth:** Bearer required

Leave a community. If the caller is the **sole admin of a community with more than one
active member**, the leave is rejected — they must transfer admin (via
`PATCH .../members/:userId/role`) or promote another admin first.

**Path params:** `id` — community UUID
**Request body:** `leaveSchema`

```json
{ "reason": "No longer active in this space" }
```

`reason` is optional, max 300 chars (recorded on the `community.left` event only, not
persisted to any queryable column).

**Response `201`:**

```json
{ "ok": true }
```

(Handler returns `void`; the framework serializes this to an empty/`ok` body — treat as
success on `2xx`.)

**Errors:**

- `400` — caller is not an active member of this community
- `409` — `"must_transfer_admin"` — caller is the only admin and other active members
  remain; hand admin to someone else first
- `409` — `"must_delete_community"` — caller is the only admin **and** the only
  member; leaving would strand the community with no admin and no way to reclaim it
  (`join()` always grants `member`), so `DELETE /communities/:id` is the exit

---

#### `POST /api/v1/communities/:id/members/:userId/report`

**Auth:** Bearer required (caller must be an active member — required role: member)

Reports another member's **profile** for moderator review (feeds the same `reports`
table the moderator panel reads, scoped to this community, `entityType: "profile"`).
Idempotent per (reporter, target) pair — re-reporting the same user returns success with
a `warning` instead of creating a duplicate row. Cannot report yourself.

**Path params:** `id` — community UUID, `userId` — target member's UUID
**Request body:** `reportMemberSchema`

```json
{ "reason": "harassment", "detail": "Repeated unsolicited DMs in the group chat." }
```

`reason` required (max 200 chars), `detail` optional (max 1000 chars).

**Response `201`:**

```json
{ "success": true }
```

or, on a duplicate report:

```json
{ "success": true, "warning": "Already reported" }
```

**Errors:**

- `400` — target is not a member of this community, or caller reported themselves
- `403` — caller is not an active member of this community
- `422` — Zod validation failure

---

### Community Feed

#### `GET /api/v1/communities/:id/feed`

**Auth:** Bearer required (**private communities**: caller must be an active member — required role: member; **public communities**: open read to any authenticated user)

Cursor-paginated feed for one community. Community feeds surface **both native
community posts and works shared into the community** (`work_community_shares`),
merged and ordered by `COALESCE(share.created_at, post.created_at)` — i.e. a shared
work enters the feed's sort order at share time, not its original publish time. Same
card shape and visibility rules (author-level blocks/mutes) as the home feed; per-card
"from connection" / "topic match" signals are always `false` here (home-feed-only
signals).

**Path params:** `id` — community UUID
**Query params:** `limit` (1–50, default 20), `cursor` (opaque keyset cursor, optional)

**Response `200`:**

```json
{
  "items": [
    {
      "id": "0190...-uuid",
      "postType": "text",
      "author": {
        "id": "0190...-uuid",
        "username": "jdoe",
        "firstName": "Jane",
        "lastName": "Doe",
        "avatarUrl": "https://cdn.hatch.app/...",
        "headline": "iOS engineer",
        "isVerified": false
      },
      "contentText": "Excited to share our new release!",
      "title": null,
      "summary": null,
      "visibility": "everyone",
      "communityId": "0190...-uuid",
      "location": null,
      "isRepostOf": null,
      "media": [],
      "event": null,
      "workMeta": undefined,
      "counts": { "like": 4, "comment": 1, "repost": 0, "share": 0, "save": 0 },
      "signals": { "fromConnection": false, "topicMatch": false },
      "createdAt": "2026-07-10T09:00:00.000Z"
    }
  ],
  "nextCursor": "MjAyNi0wNy0xMFQwOTowMDowMC4wMDBaf..."
}
```

A row backed by a shared work has `postType: "work"`, `workMeta` populated (skills,
intents, vouch/view counts), and no `like` entry in `counts`.

**Errors:**

- `404` — community not found
- `403` — private community and caller is not an active member

---

### Invites

#### `GET /api/v1/communities/invites`

**Auth:** Bearer required

Lists the caller's own pending community invites (their invite inbox), newest first.

**Response `200`:**

```json
{
  "invites": [
    {
      "inviteId": "0190...-uuid",
      "inviterId": "0190...-uuid",
      "community": {
        "id": "0190...-uuid",
        "name": "React Native Devs",
        "description": "For folks shipping Expo apps.",
        "memberCount": 412
      }
    }
  ]
}
```

---

#### `POST /api/v1/communities/invites/:inviteId/accept`

**Auth:** Bearer required (invite must belong to the caller)

Accepts a pending invite: creates an active `member` row (unless already active, which
no-ops), increments `memberCount`, emits `community.joined` and
`community.invite_accepted`.

**Path params:** `inviteId` — invite UUID

**Response `201`:**

```json
{ "status": "joined" }
```

`status` is `"already_member"` if the caller was already active (invite is still marked
accepted).

**Errors:**

- `404` — invite not found or does not belong to the caller
- `409` — invite already responded to (`accepted`/`declined`)
- `403` — caller is banned from this community (invite is auto-declined as a side effect)

---

#### `POST /api/v1/communities/invites/:inviteId/decline`

**Auth:** Bearer required (invite must belong to the caller)

Declines a pending invite. Emits `community.invite_declined`.

**Path params:** `inviteId` — invite UUID

**Response `201`:**

```json
{ "status": "declined" }
```

**Errors:**

- `404` — invite not found or does not belong to the caller
- `409` — invite already responded to

---

#### `POST /api/v1/communities/:id/invites`

**Auth:** required role: member for **public** communities (any active member may invite); required role: moderator for **private** communities

Sends invites to up to 20 users in one call; processed independently per invitee (a
failure for one invitee does not block the others). Each accepted invite best-effort
sends a DM through the messaging module (`dmDelivered` reflects whether that DM went
through — a blocked/unmessageable pair never fails the invite itself).

**Path params:** `id` — community UUID
**Request body:** `inviteSchema`

```json
{ "inviteeIds": ["0190...-uuid", "0190...-uuid"] }
```

1–20 UUIDs.

**Response `201`:**

```json
{
  "results": [
    { "userId": "0190...-uuid", "status": "invited", "dmDelivered": true },
    { "userId": "0190...-uuid", "status": "already_member", "dmDelivered": false }
  ]
}
```

Per-invitee `status`: `invited` | `already_member` | `already_invited` | `banned` |
`not_messageable` | `self`.

**Errors:**

- `404` — community not found
- `403` — caller lacks the required role for this community's visibility
- `422` — Zod validation failure (empty array, >20 ids, non-UUID)

---

#### `GET /api/v1/communities/:id/invites`

**Auth:** required role: moderator

Lists a community's pending outgoing invites (admin/moderator invite-management view).

**Path params:** `id` — community UUID

**Response `200`:**

```json
{
  "invites": [
    {
      "inviteId": "0190...-uuid",
      "inviterId": "0190...-uuid",
      "inviteeId": "0190...-uuid",
      "createdAt": "2026-07-01T10:00:00.000Z"
    }
  ]
}
```

**Errors:**

- `403` — caller is not moderator/admin in this community

---

#### `DELETE /api/v1/communities/:id/invites/:inviteId`

**Auth:** required role: moderator

Revokes a pending invite (marks it `declined`).

**Path params:** `id` — community UUID, `inviteId` — invite UUID

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not moderator/admin in this community
- `404` — invite not found in this community
- `409` — invite already responded to

---

### Admin Panel (community settings, roles, membership)

All endpoints in this group require **role: admin** in the target community unless
otherwise noted.

#### `PATCH /api/v1/communities/:id`

**Auth:** required role: admin

Partial update of community settings. `profileMediaId`/`coverMediaId` accept `null` to
clear, or a media id (must be caller-owned, `ready`, correct `kind`) to set.

**Path params:** `id` — community UUID
**Request body:** `updateCommunitySchema` (at least one field required)

```json
{
  "description": "Updated description.",
  "visibility": "private",
  "postingAccess": "approved"
}
```

**Response `200`:**

```json
{ "ok": true }
```

Includes `"warning": "A community with this name already exists"` if `name` was changed
to a value another community already uses.

**Errors:**

- `403` — caller is not admin in this community
- `400` — a media id is not owned by the caller / not ready / wrong kind
- `422` — empty body, or Zod validation failure

---

#### `DELETE /api/v1/communities/:id`

**Auth:** required role: admin

Soft-deletes the community (`deletedAt` set). Emits `community.deleted`.

**Path params:** `id` — community UUID

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community

---

#### `PUT /api/v1/communities/:id/guidelines`

**Auth:** required role: admin

Replaces the full guidelines list (delete-all + recreate by ordinal — not a merge).

**Path params:** `id` — community UUID
**Request body:** `guidelinesSchema`

```json
{ "guidelines": ["Be kind.", "No spam.", "Stay on topic."] }
```

Max 10 entries, each 1–300 chars.

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community
- `422` — Zod validation failure

---

#### `PUT /api/v1/communities/:id/tags`

**Auth:** required role: admin

Replaces the full tag list (deduped, delete-all + recreate).

**Path params:** `id` — community UUID
**Request body:** `tagsSchema`

```json
{ "tags": ["react-native", "expo", "mobile"] }
```

Max 10 entries, each 1–40 chars.

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community
- `422` — Zod validation failure

---

#### `PUT /api/v1/communities/:id/roles`

**Auth:** required role: admin

Bulk role-assignment save (the panel's "save changes" action). Computes a diff against
current membership and applies it atomically inside one advisory-locked transaction;
all-or-nothing. Every target user must already be an **active** member. After applying,
re-validates role caps (≤5 admin / ≤15 moderator / ≤25 analyst) and that at least one
admin remains — violating either rolls back the whole batch.

**Path params:** `id` — community UUID
**Request body:** `setRolesSchema`

```json
{
  "assignments": [
    { "userId": "0190...-uuid", "role": "moderator" },
    { "userId": "0190...-uuid", "role": "analyst" }
  ]
}
```

Max 45 assignments.

**Response `200`:**

```json
{ "changed": 2 }
```

`changed` counts only assignments whose role actually differed from the existing one.

**Errors:**

- `403` — caller is not admin in this community
- `422` — a target user id is not an active member of the community, or a role cap is
  exceeded
- `409` — the batch would leave the community with zero admins

---

#### `PATCH /api/v1/communities/:id/members/:userId/role`

**Auth:** required role: admin

Sets a single member's role. Demoting the last admin away from `admin` is rejected.

**Path params:** `id` — community UUID, `userId` — target member's UUID
**Request body:** `setMemberRoleSchema`

```json
{ "role": "moderator" }
```

**Response `200`:** (handler returns `void`, `2xx` = success)

```json
{}
```

**Errors:**

- `403` — caller is not admin in this community
- `422` — target is not an active member of the community, or a role cap is exceeded
- `409` — target is the last admin and the new role is not `admin`

---

#### `PATCH /api/v1/communities/:id/members/:userId`

**Auth:** required role: admin

Sets or clears a member's "approved poster" flag (relevant when the community's
`postingAccess` is `approved`).

**Path params:** `id` — community UUID, `userId` — target member's UUID
**Request body:** `patchMemberSchema`

```json
{ "isApprovedPoster": true }
```

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community
- `422` — target is not an active member of the community

---

#### `POST /api/v1/communities/:id/members/:userId/ban`

**Auth:** required role: moderator, with a narrower scope than other moderator actions — **admins may ban any member; moderators may only ban plain `member`-role members** (banning another moderator or an admin requires admin). Self-ban is always rejected (`403`).

Bans a member: flips their row to `status: banned`, `role: member`, and decrements
`memberCount`. A banned user cannot rejoin via `POST .../join` or accept an invite until
unbanned. Banning the last admin is rejected.

**Path params:** `id` — community UUID, `userId` — target member's UUID

**Response `201`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller targets themselves, is not an active member, or (as moderator) targets
  a moderator/admin
- `400` — target is not an active member of this community
- `409` — target is the last admin

---

#### `POST /api/v1/communities/:id/members/:userId/unban`

**Auth:** required role: admin

Unbans a member by deleting their banned row entirely — they must rejoin via the normal
join flow (instant if public, request if private) to regain membership.

**Path params:** `id` — community UUID, `userId` — target member's UUID

**Response `201`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community
- `400` — target is not currently banned

---

#### `DELETE /api/v1/communities/:id/members/:userId`

**Auth:** required role: admin

Removes a member outright (deletes their membership row, decrements `memberCount`).
Unlike ban, they may freely rejoin afterward. Removing the last admin is rejected.

**Path params:** `id` — community UUID, `userId` — target member's UUID

**Response `200`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not admin in this community
- `400` — target is not an active member of this community
- `409` — target is the last admin

---

#### `GET /api/v1/communities/:id/join-requests`

**Auth:** required role: moderator

Lists pending join requests for a private community, oldest first.

**Path params:** `id` — community UUID

**Response `200`:**

```json
{
  "requests": [
    {
      "requestId": "0190...-uuid",
      "userId": "0190...-uuid",
      "createdAt": "2026-07-01T10:00:00.000Z"
    }
  ]
}
```

**Errors:**

- `403` — caller is not moderator/admin in this community

---

#### `POST /api/v1/communities/:id/join-requests/:requestId/approve`

**Auth:** required role: moderator

Approves a pending join request: creates an active `member` row (no-op if already
active), increments `memberCount`, emits `community.joined` and
`community.join_approved`.

**Path params:** `id` — community UUID, `requestId` — join request UUID

**Response `201`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not moderator/admin in this community
- `404` — request not found in this community
- `409` — request already decided
- `403` — the requesting user has since been banned (request stays pending in this
  case — approval is rejected, not silently converted)

---

#### `POST /api/v1/communities/:id/join-requests/:requestId/decline`

**Auth:** required role: moderator

Declines a pending join request. Emits `community.join_declined`.

**Path params:** `id` — community UUID, `requestId` — join request UUID

**Response `201`:**

```json
{ "ok": true }
```

**Errors:**

- `403` — caller is not moderator/admin in this community
- `404` — request not found in this community
- `409` — request already decided

---

### Moderator Panel (reports)

Both endpoints require **role: moderator** (moderator or admin).

#### `GET /api/v1/communities/:id/reports`

**Auth:** required role: moderator

Cursor-paginated report queue for this community, newest first. Each report is
hydrated with a small snapshot of the reported entity. If the underlying entity has
since been deleted, the report is **lazily auto-dismissed** (status set to
`dismissed`) and silently omitted from the page rather than returned with a null
snapshot.

**Path params:** `id` — community UUID
**Query params:**

- `entityType` — one of `post` | `comment` | `profile` | `event` (optional filter)
- `status` — one of `pending` | `reviewed` | `actioned` | `dismissed`, default `pending`
- `cursor` — opaque ISO-timestamp cursor (optional)
- `limit` — 1–100, default 30

**Response `200`:**

```json
{
  "reports": [
    {
      "reportId": "0190...-uuid",
      "entityType": "profile",
      "entityId": "0190...-uuid",
      "reporterId": "0190...-uuid",
      "reason": "harassment",
      "detail": "Repeated unsolicited DMs.",
      "status": "pending",
      "createdAt": "2026-07-05T08:00:00.000Z",
      "snapshot": {
        "id": "0190...-uuid",
        "username": "jdoe",
        "firstName": "Jane",
        "lastName": "Doe",
        "avatarUrl": "https://cdn.hatch.app/..."
      }
    }
  ],
  "nextCursor": "2026-07-05T08:00:00.000Z"
}
```

`snapshot` shape depends on `entityType`: `post`/`comment` → `{ id, contentText,
authorId[, postId] }`; `profile` → user card fields as above; `event` → `{ id, title,
startAt, creatorId, status }`.

**Errors:**

- `403` — caller is not moderator/admin in this community
- `400` — invalid cursor

---

#### `POST /api/v1/communities/:id/reports/:reportId/action`

**Auth:** required role: moderator

Actions a pending report. `dismiss` simply resolves it. `remove` enforces the
underlying moderation action **and then** resolves the report:

- `post` → soft-deletes the post (`ContentService.moderatorDeletePost`)
- `comment` → soft-deletes the comment (`EngagementService.moderatorDeleteComment`)
- `event` → cancels the event (attendees notified), soft-deletes it, cancels its
  lifecycle jobs (`EventsService.moderatorRemoveEvent`)
- `profile` → bans the reported member from the community (subject to the same
  last-admin guard as the ban endpoint)

**Path params:** `id` — community UUID, `reportId` — report UUID
**Request body:** `reportActionSchema`

```json
{ "action": "remove" }
```

`action` is `remove` or `dismiss`.

**Response `201`:**

```json
{ "status": "actioned" }
```

or `{ "status": "dismissed" }`.

**Errors:**

- `403` — caller is not moderator/admin in this community
- `404` — report not found in this community
- `409` — report already actioned/dismissed (not `pending`)

---

### Analyst Panel (analytics)

#### `GET /api/v1/communities/:id/analytics`

**Auth:** required role: analyst (analyst, moderator, or admin)

Returns the community's analytics dashboard. **Time-series metrics are read from
pre-aggregated `community_analytics_daily` rollup rows — never computed live from
transactional tables.** Only "top posts" and "top contributors" are live-queried
(bounded by the community-id index), as an explicitly documented exception.

**Path params:** `id` — community UUID
**Query params:** `range` — one of `7` | `30` | `90` | `all`, default `30` (days back
from today; `all` returns up to the most recent 365 daily rows with no lower bound)

**Response `200`:**

```json
{
  "range": "30",
  "formula": "hour_buckets_v0",
  "memberMetrics": {
    "currentMemberCount": 412,
    "joined": 38,
    "left": 5,
    "growthSeries": [{ "date": "2026-06-11", "memberCount": 380, "activity": 24 }]
  },
  "engagement": {
    "postsCreated": 96,
    "reactions": 512,
    "comments": 210,
    "eventsCreated": 3,
    "rsvps": 40
  },
  "mostActiveDay": { "date": "2026-06-28", "total": 88 },
  "peakHours": [
    { "hour": 19, "count": 140 },
    { "hour": 20, "count": 122 },
    { "hour": 12, "count": 95 }
  ],
  "weeklyActivity": [120, 98, 140, 133, 150, 210, 175],
  "topPosts": [
    {
      "id": "0190...-uuid",
      "contentText": "Excited to share...",
      "likeCount": 40,
      "commentCount": 12,
      "authorId": "0190...-uuid"
    }
  ],
  "topContributors": [{ "userId": "0190...-uuid", "postCount": 14 }]
}
```

Notes on fields:

- `growthSeries` — one entry per daily rollup row in range, `memberCount` is the
  snapshot at end of that day, `activity` sums that day's joins/posts/reactions/
  comments/events/rsvps.
- `weeklyActivity` — activity total bucketed by day-of-week across the whole range,
  index 0 = Sunday .. 6 = Saturday (UTC).
- `peakHours` — top 3 hour-of-day buckets (0–23, UTC) by summed activity;
  `formula: "hour_buckets_v0"` flags this heuristic as provisional/pending product
  sign-off, not a stable contract.
- `topPosts` — top 5 published posts in range by `likeCount` then `commentCount`.
- `topContributors` — top 5 authors in range by published post count.

**Errors:**

- `403` — caller does not hold analyst, moderator, or admin role in this community
- `422` — invalid `range` value
