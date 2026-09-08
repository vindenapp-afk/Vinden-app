## Stage 0 — Foundation

### Health & Diagnostics

#### `GET /api/v1/health`

**Auth:** `@Public()` — no token needed

Liveness probe. Always returns immediately with no dependency checks — use this only to confirm the process is up and accepting connections.

**Response `200`:**

```json
{ "status": "ok", "timestamp": "2026-07-11T10:15:30.000Z" }
```

**Errors:** none (does not check dependencies; always 200 while the process is alive).

---

#### `GET /api/v1/ready`

**Auth:** `@Public()` — no token needed

Readiness probe. Actually checks downstream dependencies: runs `SELECT 1` against Postgres (via Prisma) and a `PING` against the cache Redis instance. Uses `@nestjs/terminus`'s standard health-check response envelope.

**Response `200`** (all dependencies healthy):

```json
{
  "status": "ok",
  "info": {
    "database": { "status": "up" },
    "redis": { "status": "up" }
  },
  "error": {},
  "details": {
    "database": { "status": "up" },
    "redis": { "status": "up" }
  }
}
```

**Errors:**

- `503 Service Unavailable` — one or more indicators failed; Terminus returns the same envelope shape with the failing indicator under `error` (and `details`), e.g. `"database": { "status": "down", "message": "<error message>" }`.

---

#### `POST /api/v1/canary`

**Auth:** default Bearer required

Diagnostic / smoke-test endpoint only — **not product-facing**. Do not build any real frontend feature against this. It exists so ops/CI can verify the full request→auth→event-bus pipeline is wired up end to end. Emits a `sample.test_event` domain event (fire-and-forget, no observable side effect other than proving the event dispatcher works) and echoes the message back.

**Request body:** `CanaryDto` (inline schema, not exported)

```json
{ "message": "ping" }
```

- `message`: string, 1–500 chars, required.

**Response `200`:**

```json
{ "status": "ok", "message": "ping", "userId": "018f2c1a-....uuid" }
```

**Errors:**

- `422` — `message` missing, empty, or over 500 chars.
- `401` — missing/invalid bearer token (standard global auth guard behavior).

---

## Stage 1 — Identity, Media & Notifications

### Auth & Sessions

Background the frontend must understand before calling anything under `/auth`:

- **Hatch does not implement its own login/OAuth endpoints.** All sign-in happens client-side via the **Clerk SDK** (Google OAuth). The frontend integrates Clerk's mobile/web SDK directly, completes the OAuth flow, and Clerk issues a **Clerk session token**.
- That Clerk session token is sent as `Authorization: Bearer <clerk-session-token>` on every subsequent API request. There is no separate Hatch-issued JWT.
- On the backend, the global `ClerkAuthGuard` (`src/common/guards/auth.guard.ts`) runs first on every non-`@Public()` request: it verifies the token via Clerk's SDK (`ClerkService.verifySessionToken`), then looks up the corresponding internal `users` row by `clerkId`. It injects a `Principal` (`{ userId, clerkUserId, email, accountStatus, sessionId }`) that all controllers read via `@CurrentUser()`.
- **If the internal user row doesn't exist yet** (the Clerk-signup webhook hasn't landed/processed yet — a race condition right after first sign-in), the guard returns `401` with the message "User not yet synced. Please wait a moment and retry." The frontend should retry `GET /auth/me` briefly (e.g. short backoff) in this case rather than treating it as a hard auth failure.
- **`accountStatus` values** (enum on the `users` row) and what they block:
  - `pending_onboarding` — user is authenticated but hasn't finished onboarding. Blocked by the global `OnboardingGuard` from every route except ones marked `@SkipOnboardingCheck()` or `@Public()`. Blocked requests get `403` with body including `redirect: "/onboarding"` (see below). `GET /auth/me` and the media presign/complete endpoints are explicitly exempt so onboarding flows (including avatar upload) work.
  - `active` — normal, fully onboarded user. No restrictions from these guards.
  - `suspended` — blocked by `OnboardingGuard` on every non-exempt route with `403` (title "Account Suspended").
  - `pending_deletion` — blocked at the **auth guard** itself (before onboarding is even checked): every request gets `401 Unauthorized` ("Account is scheduled for deletion. Login is blocked.") unless the specific route is decorated `@AllowPendingDeletion()` (none of the Stage 0/1 endpoints in this doc are — that decorator is only used by the account-reactivation route in Settings).
- The `403` onboarding-required payload looks like:

```json
{
  "type": "https://api.hatch.app/errors/onboarding-required",
  "title": "Onboarding Required",
  "status": 403,
  "detail": "Complete onboarding before accessing this resource.",
  "redirect": "/onboarding"
}
```

#### `GET /api/v1/auth/me`

**Auth:** default Bearer required, but exempt from the onboarding gate (`@SkipOnboardingCheck()`) — this is the one endpoint `pending_onboarding` users can always call.

Call this immediately after Clerk sign-in completes (and any time you need to re-check routing state, e.g. after onboarding finishes). Returns a routing decision telling the frontend whether to send the user into the onboarding flow or the main app, plus basic profile fields for display.

**Response `200`** (user needs onboarding):

```json
{
  "route": "onboarding",
  "user": {
    "id": "018f2c1a-3b2e-7000-8b2e-...",
    "email": "jane@example.com",
    "firstName": "Jane",
    "lastName": "Doe",
    "avatarUrl": ""
  },
  "onboardingStep": 2
}
```

**Response `200`** (fully onboarded):

```json
{
  "route": "home",
  "user": {
    "id": "018f2c1a-3b2e-7000-8b2e-...",
    "email": "jane@example.com",
    "firstName": "Jane",
    "lastName": "Doe",
    "avatarUrl": "https://cdn.hatch.app/avatar/018f.../018f....jpg"
  }
}
```

Note: `onboardingStep` is only present when `route === "onboarding"`. `email`/`firstName`/`lastName`/`avatarUrl` fall back to empty strings if not yet populated on the user row.

**Errors:**

- `404` — internal user row not found (should not normally happen if auth guard already resolved the principal; treat as a hard error/bug if seen).
- `401` — see auth background above (missing/invalid token, unsynced user, `pending_deletion`).

---

#### `GET /api/v1/auth/sessions`

**Auth:** default Bearer required (onboarding gate applies — `pending_onboarding` users get 403).

Lists the user's active Clerk sessions (i.e. logged-in devices). Powers Settings → Security → Active Sessions. Data is fetched live from Clerk, not stored locally.

**Response `200`:**

```json
{
  "sessions": [
    {
      "id": "sess_2abcXYZ",
      "status": "active",
      "lastActiveAt": 1752230400000,
      "expireAt": 1752834800000
    }
  ]
}
```

- `id`: Clerk session ID (string, not a UUIDv7 — use as opaque identifier for the revoke call).
- `status`: Clerk session status string (e.g. `"active"`, `"revoked"`, `"expired"`, `"ended"` — whatever Clerk's API reports).
- `lastActiveAt` / `expireAt`: epoch milliseconds (number), or `null` if Clerk doesn't report a value.

**Errors:**

- `403` — user is `pending_onboarding` or `suspended` (onboarding gate).
- Errors bubbling from Clerk's session-list API are not specially handled — treat any non-2xx as a generic failure.

---

#### `DELETE /api/v1/auth/sessions/:sessionId`

**Auth:** default Bearer required (onboarding gate applies).

Revokes a specific Clerk session (log a device out remotely). Powers Settings → Security → Revoke Device. Emits a `session.revoked` domain event server-side (no frontend-visible effect beyond the response).

**Path params:**

- `sessionId` — the Clerk session `id` string returned by `GET /auth/sessions`.

**Response `200`:**

```json
{ "revoked": true }
```

**Errors:**

- `403` — onboarding gate (`pending_onboarding`/`suspended`).
- Errors from Clerk's revoke API (e.g. session already revoked/not found) are not specially translated — treat any non-2xx from the underlying call as a generic failure surfaced via the standard error envelope.

---

### Clerk Webhook (backend-to-backend only — do not call from the frontend)

#### `POST /api/v1/webhooks/clerk`

**Auth:** `@Public()` — but NOT actually open: authenticated via Svix signature headers (`svix-id`, `svix-timestamp`, `svix-signature`) instead of a Bearer token.

**This endpoint is called exclusively by Clerk's servers**, not by the frontend app. It's how Clerk pushes user-lifecycle events (created/updated/deleted) to sync Clerk's user record into Hatch's internal `users` table — this is what makes the "webhook hasn't fired yet" race condition mentioned above possible right after signup. The frontend engineer implementing API calls never needs to invoke this route; it's documented here only so you know it exists and why `GET /auth/me` can transiently 401 right after first sign-in.

---

### Media Upload

Background: media upload is **always** a three-step, direct-to-S3 flow. The API server never receives file bytes.

1. `POST /media/presign` — tell the backend what you're about to upload (`kind`, `contentType`, `byteSize`). Backend validates against per-kind caps, creates a `pending` `MediaAsset` row, and returns a presigned S3 `uploadUrl` plus the final `cdnUrl` the asset will live at once ready.
2. Frontend does `PUT <uploadUrl>` **directly to S3** with the raw file bytes and header `Content-Type: <the same contentType you sent to presign>`. Do not send this through the Hatch API. The presigned URL expires in 300 seconds (5 minutes) — request it right before uploading.
3. `POST /media/:id/complete` — tell the backend the upload finished. Backend does a `HeadObject` call against S3 to verify the actually-uploaded object's size/content-type match what was promised at presign time, then flips the asset to `ready` and emits a `media.uploaded` event (triggers async post-processing like thumbnailing/dimension extraction). The `cdnUrl` returned here is the URL to use everywhere else in the app (avatar fields, post attachments, etc.) — it's stable and was already returned by presign, but only actually resolves once `complete` succeeds.

If you skip step 3, the asset stays `pending` forever and its `cdnUrl` will 404/not resolve on the CDN.

#### `POST /api/v1/media/presign`

**Auth:** default Bearer required, but exempt from onboarding gate (`@SkipOnboardingCheck()`) — needed so avatar upload works mid-onboarding.

Requests a presigned S3 PUT URL for a new media upload. Creates a `pending` media asset record server-side.

Consider sending an `Idempotency-Key` header — retrying this call without one on a flaky connection will create a second orphaned `pending` media row (and a second unused presigned URL) each time.

**Request body:** `PresignRequestDto`

```json
{
  "kind": "avatar",
  "contentType": "image/jpeg",
  "byteSize": 245678
}
```

- `kind`: one of `avatar`, `cover_image`, `post_media`, `event_poster`, `company_banner`, `company_logo`, `chat_image`, `chat_audio`, `chat_document`, `resume`. (These are the only values the request schema accepts — this is the exhaustive list for this endpoint.)
- `contentType`: string, must be one of the allowed MIME types for the given `kind` (see table below).
- `byteSize`: positive integer, must not exceed the cap for the given `kind` (see table below).

Per-`kind` caps and allowed content types:

| `kind`           | max bytes          | allowed content types                                                                                              |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `avatar`         | 5,000,000 (5 MB)   | `image/jpeg`, `image/png`, `image/webp`                                                                            |
| `cover_image`    | 10,000,000 (10 MB) | `image/jpeg`, `image/png`, `image/webp`                                                                            |
| `post_media`     | 50,000,000 (50 MB) | `image/jpeg`, `image/png`, `image/webp`, `video/mp4`                                                               |
| `event_poster`   | 10,000,000 (10 MB) | `image/jpeg`, `image/png`, `image/webp`                                                                            |
| `company_banner` | 10,000,000 (10 MB) | `image/jpeg`, `image/png`, `image/webp`                                                                            |
| `company_logo`   | 5,000,000 (5 MB)   | `image/jpeg`, `image/png`, `image/webp`, `image/svg+xml`                                                           |
| `chat_image`     | 20,000,000 (20 MB) | `image/jpeg`, `image/png`, `image/webp`                                                                            |
| `chat_audio`     | 25,000,000 (25 MB) | `audio/mpeg`, `audio/aac`, `audio/wav`, `audio/ogg`                                                                |
| `chat_document`  | 50,000,000 (50 MB) | `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` |
| `resume`         | 10,000,000 (10 MB) | `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` |

**Response `201`** (actual controller returns default 201 for POST — no `@HttpCode` override on this route):

```json
{
  "mediaId": "018f2c1a-9e00-7000-8b2e-...",
  "uploadUrl": "https://hatch-media.s3.ap-south-1.amazonaws.com/avatar/018f.../018f....jpg?X-Amz-Algorithm=...",
  "cdnUrl": "https://cdn.hatch.app/avatar/018f.../018f....jpg"
}
```

- `uploadUrl`: presigned S3 PUT URL, valid 300 seconds. `PUT` the raw bytes here with header `Content-Type` matching the `contentType` you sent.
- `cdnUrl`: the final URL the asset will be reachable at once `complete` succeeds — safe to store/display optimistically, but it won't actually resolve until then.

**Errors:**

- `422` — `kind` not one of the allowed enum values, `contentType` not a string, or `byteSize` not a positive integer (Zod validation).
- `400` — `byteSize` exceeds the cap for `kind` ("File size exceeds maximum of X bytes for {kind}"); `contentType` not in the allowed list for `kind` ("Content type X not allowed for {kind}").

---

#### `POST /api/v1/media/:id/complete`

**Auth:** default Bearer required, exempt from onboarding gate (`@SkipOnboardingCheck()`).

Call this immediately after the direct `PUT` to S3 succeeds. Backend re-validates the actual uploaded object (via S3 `HeadObject`) against what was promised at presign time, then marks the asset `ready` and emits `media.uploaded` for async post-processing (thumbnailing, dimension extraction, etc. depending on `kind`).

**Path params:**

- `id` — the `mediaId` returned by the presign call.

**Response `200`:**

```json
{ "cdnUrl": "https://cdn.hatch.app/avatar/018f.../018f....jpg" }
```

Calling `complete` again on an already-`ready` asset is safe and just returns the same `cdnUrl` (no-op, no re-validation, no duplicate event).

**Errors:**

- `400` — `mediaId` doesn't exist ("Media asset not found"); the current user doesn't own the asset ("Not owner of this media asset"); the object isn't actually present in the S3 bucket yet ("Object not found in storage bucket" — i.e. you called `complete` before the `PUT` finished/succeeded); or the uploaded object's actual size/content-type don't match what was declared at presign time ("Uploaded object metadata does not match presign request" — the asset is marked `failed` server-side in this case, so you must restart the whole flow from `presign` with a new `mediaId`).

---

### Notifications

Notification list pagination uses a simple **cursor = last item's `id`** scheme (not an opaque encoded token): pass the `nextCursor` value from the previous response verbatim as the `cursor` query param to get the next page. `null` `nextCursor` means no more pages. Page size is fixed at 20 server-side (not configurable by the client).

#### `GET /api/v1/notifications`

**Auth:** default Bearer required (onboarding gate applies).

Returns the current user's notification feed, optionally filtered by category and a date-range preset, cursor-paginated.

**Query params:**

- `category` (optional) — one of `activities`, `connections`, `events`, `mentions`. Omit for all categories.
- `datePreset` (optional, default `all`) — one of `today`, `last_7_days`, `last_30_days`, `all`.
- `cursor` (optional) — the `nextCursor` id from a previous response, to fetch the next page.

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f2c1a-....uuid",
      "recipientId": "018f2c1a-....uuid",
      "category": "connections",
      "notifType": "connection_request_accepted",
      "actorId": "018f2c1a-....uuid",
      "templateDisplayText": "Jane Doe accepted your connection request",
      "entityType": "connection",
      "entityId": "018f2c1a-....uuid",
      "aggregatedActorIds": null,
      "aggregateCount": 1,
      "isRead": false,
      "createdAt": "2026-07-10T09:00:00.000Z"
    }
  ],
  "nextCursor": "018f2c1a-....uuid"
}
```

- Rows are the raw `notifications` table records (see field list above) ordered newest-first. `templateDisplayText` is the pre-rendered, ready-to-display notification text — the frontend does not need to construct copy from `notifType`/`actorId` itself.
- `aggregatedActorIds` is a nullable JSON array (present when multiple actors were bundled into one notification, e.g. "Jane and 4 others liked your post"); `aggregateCount` reflects how many events were bundled.
- `nextCursor` is `null` when there are no more pages.

**Errors:**

- `422` — invalid `category` or `datePreset` value (not in the enum).

---

#### `GET /api/v1/notifications/unread-counts`

**Auth:** default Bearer required (onboarding gate applies).

Returns per-category unread counters, read from Redis (not computed from the notifications table on the fly — these are maintained incrementally as notifications are created/read elsewhere in the system).

**Response `200`:**

```json
{
  "all": 12,
  "activities": 3,
  "connections": 5,
  "events": 0,
  "mentions": 4
}
```

All fields are non-negative integers; missing Redis keys default to `0`.

**Errors:** none beyond generic auth/onboarding gate failures.

---

#### `PUT /api/v1/notifications/mark-read`

**Auth:** default Bearer required (onboarding gate applies).

Marks the given notification ids as read (only ones belonging to the current user and not already read are affected — ids that don't match are silently ignored, not errored). Decrements the Redis unread counters (`all` plus each affected notification's category) by the number actually marked.

**Request body:** `MarkReadBodyDto`

```json
{ "notificationIds": ["018f2c1a-....uuid", "018f2c1a-....uuid"] }
```

- `notificationIds`: array of UUID strings (can be empty).

**Response `200`** (normal case, at least one matched):

```json
{ "success": true, "markedCount": 2 }
```

**Response `200`** (empty input array, or none of the ids matched an unread notification owned by the user):

```json
{ "success": true }
```

Note the response shape differs slightly — `markedCount` is only present when something was actually marked. Treat `markedCount` as optional on the client.

**Errors:**

- `422` — any element of `notificationIds` is not a valid UUID string.

---

### Push Devices

Push-token registration for FCM (Android)/APNs (iOS) delivery. Register the device's push token after obtaining it from the platform's push SDK (Firebase/Expo notifications), and unregister on logout or when the OS invalidates the token.

#### `PUT /api/v1/devices`

**Auth:** default Bearer required (onboarding gate applies).

Registers (or re-registers) a push token for the current user. This is an upsert keyed by `pushToken`: if the same token was previously registered to a different user (common on shared/reset devices), it's reassigned to the current user. Calling this again with the same token just refreshes `lastSeenAt`.

**Request body:** `RegisterDeviceDto` (`registerDeviceSchema` in `src/modules/messaging/schemas/message.schema.ts`)

```json
{ "platform": "ios", "pushToken": "fcm_or_apns_token_string" }
```

- `platform`: `"ios"` or `"android"`.
- `pushToken`: string (the raw FCM/APNs/Expo push token).

**Response `200`:**

```json
{ "success": true }
```

**Errors:**

- `422` — `platform` not `ios`/`android`, or `pushToken` missing/wrong type.

---

#### `DELETE /api/v1/devices/:pushToken`

**Auth:** default Bearer required (onboarding gate applies).

Unregisters a push token for the current user (e.g. on logout). Only deletes the row if it belongs to the current user; deleting a token that doesn't exist or belongs to someone else is a silent no-op (still returns success).

**Path params:**

- `pushToken` — the raw push token string to remove (URL-encode if it contains special characters).

**Response `200`:**

```json
{ "success": true }
```

**Errors:** none beyond generic auth/onboarding gate failures — non-existent/foreign tokens do not error.
