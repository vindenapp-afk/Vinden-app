# API guidelines (Hatch / Vinden API v1)

How this API is designed. The rules describe what the code already does, plus the standard for
new and changed endpoints. Where today's code deviates, [API-AUDIT.md](API-AUDIT.md) lists it.
Machine-readable contract: [openapi.json](openapi.json) (generated, CI-checked). Route table with
auth and rate limits: [routes.md](routes.md) (generated, CI-checked).

## 1. Base, versioning, compatibility
- Base path `/api/v1`, served same-origin with the web app (CloudFront routes `/api/*`).
- **v1 is stable.** Non-breaking changes only: new endpoints, new optional request fields, new
  response fields, new enum values that clients already tolerate. Removing or renaming anything,
  changing a status code, making a field required or tightening auth is breaking and needs a
  coordinated client release or a `/api/v2` route.
- A change to `openapi.json` that removes or alters an operation is breaking until proven otherwise;
  the drift test makes every such change visible in review.

## 2. Resources and URLs
- Plural nouns, kebab-case: `/posts`, `/join-requests`, `/work-analytics`.
- Identify items by id in the path: `/posts/{id}`. Nest sub-resources at most two levels:
  `/communities/{id}/members/{userId}`.
- The current user's own resources: `/me/...` or the resource with an implicit owner
  (`/settings/privacy`, `/jobs/preferences`).
- **Actions** that aren't CRUD use `POST /<resource>/{id}/<verb>` with no body
  (`/events/{id}/publish`, `/communities/{id}/join`). Toggleable states (save, like, block)
  use `POST` to set and `DELETE` on the same path to clear: `POST /posts/{id}/save`,
  `DELETE /posts/{id}/save`.

## 3. Methods and status codes
| Method | Use | Success status |
|---|---|---|
| GET | read, never changes state | 200 |
| POST | create, or perform an action | 201 for create (Nest default), 200 for actions via `@HttpCode(HttpStatus.OK)` |
| PUT | replace a whole sub-resource / settings document | 200 |
| PATCH | partial update | 200 |
| DELETE | remove or clear | 200 today; **new** endpoints return 204 with no body |

Errors: 400 malformed input, 401 not signed in, 403 signed in but not allowed, 404 not found
**or not visible to you** (never reveal existence across privacy boundaries), 409 conflict
(duplicate, state race), 413 payload too large, 422 validation failed, 429 rate limited,
503 dependency unavailable / feature not configured.

## 4. Requests
- JSON bodies, camelCase fields, validated by a **zod schema** on every body and query
  (`createZodDto`); invalid input → 422 with field errors. Path ids are validated too (malformed
  ids become 400/404, never 500; the exception filter maps Prisma malformed-input errors).
- Body size limit 1 MB; files never go through the API: `POST /media` returns a presigned S3 URL,
  the client PUTs the file to S3, then calls `POST /media/{id}/complete`.
- Mutating requests that can be retried by clients send an `Idempotency-Key` header (UUID).
  The same key with the same body replays the first response; with a different body → 409.

## 5. Responses
- JSON, camelCase. Timestamps are ISO-8601 UTC strings. Ids are opaque strings.
- **Lists** return `{ "items": [...], "nextCursor": "<opaque>" | null }`. Paginated endpoints
  accept `?cursor=<opaque>&limit=<n>`, validated by zod and capped by the server: default 20, max 50
  (the standard, used by 12 endpoints); message history uses 30/100, and the sync endpoint 500.
  No `nextCursor` (or `null`) means no more pages. Extra list metadata goes next to `items`
  (`isEmpty`, `recommendations`), never instead of it.
- Collections that can grow without bound must paginate. Small fixed-size lists
  (`/settings/interests`) may return `{ "items": [...] }` without a cursor.

## 6. Errors
Every error has the problem-details body written by `HttpExceptionFilter`
(`components.schemas.Problem` in openapi.json):

```json
{
  "type": "https://api.hatch.app/errors/validation-error",
  "title": "Validation Error",
  "status": 422,
  "detail": "The request parameters were invalid.",
  "instance": "/api/v1/posts",
  "request_id": "6f1c…",
  "errors": [{ "path": ["contentText"], "code": "too_big", "message": "…" }]
}
```
- `type` identifies the error kind; clients branch on `status` and `type`, never on `detail`
  text. Domain errors (`DomainException`) carry a stable code in `type`
  (`https://api.hatch.app/errors/<module>.<reason>`). New service code throws domain errors.
- 5xx bodies never contain internal details; `request_id` correlates with server logs.

## 7. Auth
- Every endpoint requires `Authorization: Bearer <session token>` unless marked `@Public()`.
  Public today: register, verify/resend OTP, login, Google, forgot/reset password, health, ready.
- Authorisation of resources (ownership, membership, role, privacy audience) happens in the
  service, not in guards. Not-visible resources answer 404.
- Accounts mid-onboarding can call only routes marked `@SkipOnboardingCheck()`; accounts pending
  deletion only `@AllowPendingDeletion()` routes.

## 8. Rate limits
- A global per-user/IP limiter applies to every route; sensitive routes add a class with
  `@RateLimit('<class>')` (`auth`, uploads, messaging, …). Over the limit → 429 with
  `Retry-After`. The edge WAF additionally limits each IP to 2,000 requests per 5 minutes.

## 9. Realtime
- Socket.IO at `/socket.io`, websocket transport, same origin; authenticated with the session
  token in `handshake.auth.token`. Server events are UPPER_SNAKE_CASE `<RESOURCE>_<EVENT>`
  (`MESSAGE_NEW`, `MESSAGE_UPDATED`, `MESSAGE_DELETED`, `CONVERSATION_NEW`,
  `CONVERSATION_UPDATED`, `NOTIFICATION_NEW`, `NOTIFICATION_BADGE`, `UNREAD_COUNTS`).
  Payloads mirror the REST representation of the resource.

## 10. Documentation
- Every controller has `@ApiTags`; every body and query has a zod DTO. New endpoints also
  declare their success response type (zod DTO + `@ZodResponse` / `@ApiOkResponse`), so the
  OpenAPI document describes responses, not only requests.
- After any route change run `npm run openapi:export` and `node scripts/api/routes.mjs`
  (from `services/api/`) and commit both outputs; CI fails if they are stale.
