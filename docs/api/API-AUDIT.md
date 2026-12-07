# API audit (v1, 17 Oct 2026)

Every deviation from [API-GUIDELINES.md](API-GUIDELINES.md), from the generated
[routes.md](routes.md) / [openapi.json](openapi.json) and the controllers and services behind them.
207 operations: 71 GET, 77 POST, 18 PATCH, 15 PUT, 26 DELETE; 9 public.

Split: **(a)** non-breaking, fixed in this cleanup; **(b)** breaking, a proposal that needs a
coordinated client release or `/api/v2`, with the client call sites that would change.

## (a) Non-breaking — fix now

| # | Finding | Evidence | Fix | PR |
|---|---|---|---|---|
| A1 | OpenAPI showed **no auth** on any operation and **no error responses**. | 0/207 `security`, 0 error responses | Builder marks bearer security on 198 operations and `security: []` on the 9 `@Public()` ones (from route metadata), adds the `Problem` schema as every operation's `default` response. | B |
| A2 | The spec could drift from the code silently. | — | `docs/api/openapi.json` generated offline (Nest preview mode, no DB), compared in a unit test; `routes.md` likewise. | B |
| A3 | **Unbounded list queries**: 11 GET endpoints call `findMany` with no `take`. | `communities/mine`, `communities/recommended`, `communities/invites`, `communities/{id}/invites`, `communities/{id}/join-requests`, `companies/mine`, `applications/{id}/interviews`, `auth/sessions`, `settings/blocked`, `users/{userId}/vouches-received`, `works/{postId}/shares` | Server-side safety cap per query (constant, well above realistic sizes); response shape unchanged. Paginating them properly is (b) B4. | F |
| A4 | **Response bodies undocumented**: 1/207 operations declare a response schema. | openapi.json | New and touched endpoints declare zod response DTOs (`@ZodResponse`); backfill module by module. | F (start), ongoing |
| A5 | Summaries: 2/207 operations have one. | openapi.json | `@ApiOperation({ summary })` on touched controllers; backfill with A4. | ongoing |
| A6 | 6 cursor-paginated endpoints accept no `limit` (server default only). | `connections`, `notifications`, `posts/saved`, `posts/{id}/comments`, `profiles/{username}/timeline-activities`, `search` | Accept an optional `limit` with the standard 20/50 bounds (default unchanged). | F |

## (b) Breaking — proposals

| # | Proposal | Today | Why | Clients affected (`packages/api-client/src`) |
|---|---|---|---|---|
| B1 | DELETE returns **204** without body. | 26 DELETE endpoints return 200 (some with a body). | HTTP semantics; smaller responses. | every `delete*` call that reads the response: check `client.ts` `request()` handling of empty bodies first. |
| B2 | One paging vocabulary: `cursor` + `limit`, response `nextCursor` always present (`null` at the end). | `GET /conversations/{id}/messages` uses `before`; `GET /messages/sync` uses snake_case `since_id`; `nextCursor` is sometimes `null`, sometimes absent. | Predictable client hooks. | `messaging.ts` (history, sync); every `*.hooks.ts` infinite query relying on a falsy `nextCursor`. |
| B3 | Toggle endpoints as sub-resources: `PUT`/`DELETE /posts/{id}/save` (idempotent) instead of `POST` + `DELETE`. | `POST /posts/{id}/save`, `/jobs/{id}/save`, `/events/{id}/save`, `/comments/{id}/like`, `/users/{id}/block`. | Idempotent retries without an `Idempotency-Key`. | `content.ts`, `jobs.ts`, `events.ts`, `engagement.ts`, `connections.ts`. |
| B4 | Paginate the A3 lists (`cursor`/`limit`, `{ items, nextCursor }`). | Plain arrays / objects. | Lists can grow; the A3 cap truncates silently. | `communities.ts`, `company.ts`, `jobs.ts`, `settings`/`identity` modules in the client. |
| B5 | Stable machine error codes on every 4xx (`type: …/errors/<module>.<reason>`). | Most errors are Nest HTTP exceptions with generic `type` (`…/errors/bad-request`-style) and free-text `detail`. | Clients can branch reliably and localise messages. | `ApiError.ts` (parse `type`); UI error mapping. Non-breaking to add, breaking only if clients start depending on it, so start with the most common flows (auth, onboarding, posting). |
| B6 | Consistent casing in the error body (`requestId`). | `request_id` (snake) while every other field is camelCase. | Consistency. | `ApiError.ts`. Could add `requestId` alongside first (non-breaking), drop the old one in v2. |
| B7 | Realtime event names `resource:event` (Socket.IO convention). | UPPER_SNAKE (`MESSAGE_NEW`). | Convention only. | `realtime` client code in web and mobile. Low value, not recommended unless v2. |

## Verified OK
- Paths: plural, kebab-case, no verbs except deliberate actions; no casing outliers.
- Every body and query is validated by zod (`createZodDto`); two analytics endpoints use an inline
  `ZodValidationPipe` with a typed DTO (fine).
- Errors share one body shape (`HttpExceptionFilter`); malformed ids are mapped to client errors,
  not 500.
- Idempotency keys: supported globally; same key + different body → 409; in-flight → 409 with a
  "check status" message.
- Rate limiting: global limiter plus 25 routes with an explicit class (`auth`, uploads, messaging).
- Swagger is disabled in production unless `ENABLE_API_DOCS=true`.
