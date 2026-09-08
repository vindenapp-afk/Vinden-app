# API documentation

## Runtime reference — Swagger

The authoritative, always-current API reference is the **OpenAPI/Swagger UI the
backend serves at `/api/docs`** (`http://localhost:3000/api/docs` in local dev).
It is generated from the NestJS controllers + Zod schemas, so it never drifts
from the code.

All routes are under the `/api/v1` prefix.

## Design-time guides — `stage-*.md`

The `stage-0-1.md` … `stage-9.md` files in this folder are the **design-time API
guides** written per development stage. Each documents the endpoints introduced
in that stage: shapes, semantics, pagination, error cases, and the reasoning
behind the design. They are useful for understanding *why* an endpoint works the
way it does; for the exact current contract, use Swagger.

| Guide | Covers (roughly) |
|-------|------------------|
| `stage-0-1.md` | Bootstrap, identity/auth, `/auth/me` routing |
| `stage-2.md` | Onboarding, profile, connections, settings |
| `stage-3.md` | Content (posts/comments/reactions), feed, search |
| `stage-4.md` | Messaging, realtime gateway, notifications, devices/push |
| `stage-5.md` | Communities + moderation |
| `stage-6.md` | Events + RSVP + `.ics` export |
| `stage-7.md` | Jobs + ATS (applications, scoring) |
| `stage-8.md` | Company / recruiter panel |
| `stage-9.md` | Work portfolios + Vinden vouches |

## Conventions (all endpoints)

- **Auth**: `Authorization: Bearer <Clerk session JWT>`. `@Public()` routes are the exception.
- **Validation**: Zod via `nestjs-zod` — one schema per request/response.
- **Pagination**: opaque cursor (`?cursor=`), never offset; responses carry `nextCursor`.
- **Idempotency**: mutating routes honour an `Idempotency-Key` header.
- **Rate limiting**: per-principal (falls back to IP for unauthenticated); 429 with retry info.
- **IDs**: UUIDv7, generated app-side.
- **Errors**: RFC-7807-style problem details (`detail`, sometimes `redirect`).
