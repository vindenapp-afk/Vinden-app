## Stage 9 — Work Section (Social & Engagement Layer)

A "work" is a `posts` row with `post_type='work'` plus a 1:1 `portfolios` detail row (title, description, blocks, links — created/edited via `POST`/`PATCH /portfolios`, documented in the Stage 3 section). Everything in this section is the **social/engagement layer built on top of existing works**: for works, and works only, the generic reaction endpoints (`POST/DELETE /posts/:id/reactions`, Stage 3) are replaced by **vouches** — a vouch validates that the work demonstrates a _specific skill_, not a generic "Like". Calling the generic react endpoint on a work returns `422 use_vouch_for_works`; unreacting still works (so a user can clean up a pre-Stage-9 like). Every other post type (`article`/`text`/`media`/`event`/`job`) keeps normal reactions completely unchanged — this replacement is scoped to works exclusively.

Beyond vouches, this module owns: per-work skill/intent management, per-community sharing of a work, view/link-click capture (with 6-hour view dedupe and recruiter detection), creator analytics (per-work + profile aggregate, with a nightly rollup for unique/recruiter view splits), and a ranked work feed with three scopes and three sorts.

All routes below require the default global auth (`Authorization: Bearer <clerk-session-jwt>`, 401 if missing/invalid) and are onboarding-gated (403 `pending_onboarding` unless already onboarded) — **no route in this module is `@Public()`**, including the "public" vouch-summary reads. Every error response uses the shared envelope: `{ type, title, status, detail, instance, request_id, errors? }`. For `DomainException`-raised errors (the semantic codes below), `title` is the human message, `detail` equals `title` unless `errors` is an array/object (then `detail` still equals the message and the structured payload rides in `errors`), and `type` is `https://api.hatch.app/errors/<code>`. For plain Nest exceptions (404/403 not backed by a semantic code), `title` is the exception class name (e.g. `NotFoundException`) and `type` is `https://api.hatch.app/errors/http-<status>`.

Two new rate-limit classes apply in this module (exact values from `src/common/interceptors/rate-limit.interceptor.ts`'s `RATE_LIMITS` map):

| Class        | Limit        | Window                           | Applied to                                                   |
| ------------ | ------------ | -------------------------------- | ------------------------------------------------------------ |
| `vouch`      | 10 requests  | 86,400,000 ms (24h / 10 per day) | `POST /works/:postId/vouches`                                |
| `engagement` | 240 requests | 60,000 ms (1 min)                | `POST /works/:postId/view`, `POST /works/:postId/link-click` |

All other routes in this module use the global `default` class (100/min/user). Every response carries `X-RateLimit-*` headers; breaching a class returns `429`.

Two distinct cursor shapes are used in this module — do not conflate them:

- **Plain keyset cursor** (`sort=newest`, `sort=most_vouched` on the feed; and the vouches list): base64url of a pipe-delimited string. `newest`/vouches-list: `${createdAt.toISOString()}|${id}`. `most_vouched`: `${vouchCount}|${createdAt.toISOString()}|${id}`.
- **Recommended-feed cursor** (`sort=recommended`, the default): base64url of a JSON object `{"t": "<ISO8601 t0 anchor>", "o": <integer offset>}` — i.e. the `{t0, offset}` shape referenced in the global conventions. `t0` is minted on the first (cursor-less) page and every subsequent page re-ranks the same t0-anchored 500-row pool and slices by `offset`; counter drift between pages may reorder results marginally (accepted V1 behavior, not a bug).

Both cursor decoders reject malformed input with `400` (`BadRequestException`, `title: "BadRequestException"`, `type: https://api.hatch.app/errors/http-400`, detail `"Invalid cursor"`).

The shared work-card `workMeta` shape (returned on every card in the home feed for work rows, and on every card in the ranked work feed):

```json
{
  "skills": ["react", "figma"],
  "intents": [
    { "intentType": "collaborators", "detail": "Backend Developer — FastAPI", "status": "open" },
    { "intentType": "feedback", "detail": null, "status": "filled" }
  ],
  "vouchCount": 8,
  "viewCount": 234,
  "myVouchedSkills": ["react"]
}
```

`myVouchedSkills` is the calling viewer's own vouched skills on that work (drives vouch-button state client-side). Work cards do **not** include `likeCount`/`myReaction` — those fields are dropped for `post_type='work'` rows only.

---

### Ranked Work Feed

#### `GET /api/v1/works/feed`

**Auth:** Bearer required (default)
**Rate limit class:** default (100/min/user)

Returns a paginated, ranked feed of works across three independent axes: `scope` (audience) and `sort` (ordering). This is the most complex endpoint in the module — read carefully.

**Query params:**

| Param    | Type                                    | Default       | Notes                                              |
| -------- | --------------------------------------- | ------------- | -------------------------------------------------- |
| `scope`  | `discover \| following \| communities`  | `discover`    | See below                                          |
| `sort`   | `recommended \| newest \| most_vouched` | `recommended` | See below                                          |
| `cursor` | opaque string                           | —             | Shape depends on `sort` (see cursor section above) |
| `limit`  | integer 1–50                            | `20`          |                                                    |

**Scopes:**

- `discover` — all visible, published works platform-wide (excludes the viewer's own works).
- `following` — works authored by the viewer's **accepted connections** only (Hatch has no follow mechanism; this is connections-based).
- `communities` — works posted directly in, **or explicitly shared to** (via `POST /works/:postId/share`), any community the viewer is an **active** member of.

**Cold-start fallback:** if `scope` is `following` or `communities`, the request has **no `cursor`** (i.e. it's the first page), and the scoped query returns zero items, the service **transparently reruns the same request with `scope=discover`** and returns those results instead, with `fallback: true` added to the response. Do not treat this as an error — render the discover-scope results, and the client MAY use `fallback` to show a "no connections/communities yet — here's what's popular" hint. `fallback` is **absent** (not `false`) on a normal response.

**Sorts:**

- `newest` — deterministic SQL keyset on `(created_at, id)` descending.
- `most_vouched` — deterministic SQL keyset on `(vouch_count, created_at, id)` descending (the live `portfolios.vouch_count` denorm).
- `recommended` (default) — a bounded-pool ranking: the 500 most recent eligible works with `created_at <= t0` are fetched once, scored in pure TypeScript (`src/lib/work-feed/scoring.ts`, weights `vouch .30 / comment .15 / engagement(views+clicks) .20 / recency .15 / affinity(connection+shared-community) .10 / skillMatch .10`), then a diversification pass caps any single author at 3 works within the top 20 positions (excess demoted, order otherwise preserved), then the page is sliced by `offset`.

All scopes/sorts run through the shared visibility predicate — blocked/muted/suspended authors and connections-only visibility rules are enforced identically to the home feed.

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f2f3a-...-work1",
      "postType": "work",
      "author": {
        "id": "018f...",
        "username": "jdoe",
        "firstName": "Jane",
        "lastName": "Doe",
        "avatarUrl": "https://cdn.hatch.app/...",
        "headline": "Product Designer",
        "isVerified": false
      },
      "title": "Redesigning the onboarding flow",
      "summary": "A case study on reducing drop-off by 30%.",
      "workType": "case_study",
      "coverMediaId": "018f...",
      "visibility": "everyone",
      "communityId": null,
      "workMeta": {
        "skills": ["ux research", "figma"],
        "intents": [{ "intentType": "feedback", "detail": null, "status": "open" }],
        "vouchCount": 8,
        "viewCount": 234,
        "myVouchedSkills": []
      },
      "counts": { "comment": 4 },
      "createdAt": "2026-07-01T10:00:00.000Z",
      "editedAt": "2026-07-02T09:00:00.000Z"
    }
  ],
  "nextCursor": "eyJ0IjoiMjAyNi0wNy0xMVQxMjowMDowMC4wMDBaIiwibyI6MjB9",
  "isEmpty": false
}
```

Add `"fallback": true` at the top level only on the cold-start-fallback case described above.

**Errors:**

- `400` — (`BadRequestException`) — malformed/undecodable `cursor` for the active sort's cursor shape.

---

### Vouches

A vouch is a viewer's public endorsement of one specific skill on someone else's work. One (voucher, work, skill) triple can only exist once — vouching again for the same skill on the same work is an idempotent success, not an error. A voucher may vouch multiple different skills on the same work (separate calls). There is no downvouch; withdrawing is the only reversal.

#### `GET /api/v1/users/:userId/vouches-received`

**Auth:** Bearer required (default) — data is public in nature (any authenticated user can read anyone's summary), but the route is still behind the standard guards (no `@Public()`).
**Rate limit class:** default

Per-skill micro-reference summary across all of a user's (non-deleted) works — the "UI/UX — vouched by 12 peers" line. Aggregated at read time (no summary table); ordered by vouch count desc, skill asc.

**Path params:** `userId` — target user's UUID.

**Response `200`:**

```json
[
  { "skill": "figma", "vouchCount": 14, "voucherCount": 11 },
  { "skill": "react", "vouchCount": 6, "voucherCount": 6 }
]
```

Empty array if the user has no vouches on any of their works.

**Errors:** none beyond the global auth/onboarding gates (an unknown `userId` simply yields `[]`, not a 404).

---

#### `POST /api/v1/works/:postId/vouches`

**Auth:** Bearer required (default)
**Rate limit class:** `vouch` (10 requests / 86,400,000 ms per user)

Vouches for one skill on a work. Validates the work is `post_type='work'`, published, non-deleted, and visible to the caller (blocks/mutes/suspension/connections-visibility all apply — any failure collapses to `404`, never revealing existence of an invisible work). The author and any listed `portfolio_contributors` may not vouch for their own work. The `skill` must already be attached to the work (via `work_skills`) — vouching for a skill not listed on the work fails. On a genuinely new (post, voucher, skill) row, emits `work.vouched {targetUserId, skill}` (routed to notifications, activity log, and the post-counters worker, which increments `portfolios.vouch_count`). A duplicate vouch (same voucher + work + skill already exists) is an **idempotent success** — HTTP 201 either way, no error, and the `note` is **not** updated on a duplicate call.

**Path params:** `postId` — the work's post UUID.

**Request body:** `createVouchSchema`

```json
{ "skill": "figma", "note": "Loved the interaction details" }
```

`skill`: string, trimmed, lowercased, 1–60 chars, required. `note`: string, trimmed, ≤140 chars, optional.

**Response `201`:**

```json
{ "vouched": true, "vouchCount": 9 }
```

`vouchCount` is the live count of `work_vouches` rows for this work (post-write).

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — work missing, wrong `post_type`, not published, soft-deleted, or not visible to the caller.
- `403` — `cannot_vouch_own_work` — caller is the work's author or a listed contributor.
- `422` — `skill_not_on_work` — `skill` is not present in this work's `work_skills` set.
- `429` — rate limit breached (10/day).

---

#### `DELETE /api/v1/works/:postId/vouches/:skill`

**Auth:** Bearer required (default) — no visibility gate on withdraw; a user may always remove their own vouch even if the work has since become invisible to them.
**Rate limit class:** default

Withdraws the caller's vouch for the given skill on the given work. Idempotent — deleting a vouch that doesn't exist still returns success. On an actual deletion, emits `work.vouch_withdrawn {skill}` (routed to the post-counters worker, which decrements `portfolios.vouch_count`, floored at 0).

**Path params:** `postId` — the work's post UUID. `skill` — the skill string (normalized server-side: trimmed + lowercased before matching, so case/whitespace in the URL segment don't need to match exactly).

**Response `200`:**

```json
{ "removed": true }
```

`removed` is `false` when there was nothing to delete (already withdrawn, or never vouched).

**Errors:**

- `400` — (`BadRequestException`, "skill is required") — the `:skill` path segment normalizes to an empty string.

---

#### `GET /api/v1/works/:postId/vouches`

**Auth:** Bearer required (default)
**Rate limit class:** default

Public, cursor-paginated list of vouches on a work (voucher identity + skill + optional note), newest first. Same visibility gate as vouching (404 if the work isn't visible to the caller).

**Path params:** `postId`.

**Query params:**

| Param    | Type          | Default | Notes                                             |
| -------- | ------------- | ------- | ------------------------------------------------- |
| `skill`  | string        | —       | Optional filter to one skill (trimmed/lowercased) |
| `cursor` | opaque string | —       | Plain keyset: base64url `${createdAt}\|${id}`     |
| `limit`  | integer 1–50  | `20`    |                                                   |

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f...-vouch1",
      "skill": "figma",
      "note": "Loved the interaction details",
      "createdAt": "2026-07-10T08:00:00.000Z",
      "voucher": {
        "id": "018f...",
        "username": "asmith",
        "firstName": "Alex",
        "lastName": "Smith",
        "avatarUrl": "https://cdn.hatch.app/...",
        "headline": "Senior Designer",
        "isVerified": false
      }
    }
  ],
  "nextCursor": "MjAyNi0wNy0xMFQwODowMDowMC4wMDBafDAxOGYtLi4uLXZvdWNoMQ",
  "isEmpty": false
}
```

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — same conditions as vouching (missing/wrong type/unpublished/deleted/invisible).
- `400` — (`BadRequestException`, "Invalid cursor") — malformed `cursor`.

---

### Skills & Intents

Owner-only replace-set endpoints for the two pieces of work metadata that power vouching and card intent badges. Both are **exempt from the 4-hour content-edit window** that gates `PATCH /portfolios/:id` — they're lifecycle actions, not content edits, and the exemption also lets pre-Stage-9 works be tagged retroactively.

#### `PUT /api/v1/works/:postId/skills`

**Auth:** owner-only (403 otherwise)
**Rate limit class:** default

Replaces the work's entire skill set. Additions are always allowed. **Removing a skill that has ≥1 existing vouch is rejected wholesale** — the whole request fails with `409` and the response lists every blocked skill; no partial apply.

**Path params:** `postId`.

**Request body:** `putWorkSkillsSchema`

```json
{ "skills": ["react", "figma", "typescript"] }
```

`skills`: array of strings (trimmed, lowercased, ≤60 chars each, deduped), max 10 items, defaults to `[]`.

**Response `200`:**

```json
{ "skills": ["react", "figma", "typescript"] }
```

The normalized, deduped set actually persisted.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — work missing / wrong `post_type` / soft-deleted (no visibility or published-status check here — the owner check runs regardless of publish state).
- `403` — (`ForbiddenException`, "You can only manage your own work") — caller is not the work's author.
- `409` — `skill_has_vouches` — request would remove a skill with ≥1 vouch. `errors` in the error envelope carries `{ "skills": ["figma"] }` — the exact blocked skill(s).

---

#### `PUT /api/v1/works/:postId/intents`

**Auth:** owner-only (403 otherwise)
**Rate limit class:** default

Replaces the work's entire intent set ("What do you want next?"). Removal is how an intent is "closed" — there's no separate closed status. Emits `work.intent_set {intentTypes: string[]}` (typed and dispatched, but currently has no downstream consumer — reserved for future matching features).

**Path params:** `postId`.

**Request body:** `putWorkIntentsSchema`

```json
{
  "intents": [
    { "intentType": "collaborators", "detail": "Backend Developer — FastAPI" },
    { "intentType": "feedback" }
  ]
}
```

`intentType`: one of exactly `showcasing | collaborators | opportunities | feedback | beta_testers | investors | hiring`. `detail`: string, trimmed, ≤120 chars, optional free text. Array max 7 items (one per type — see Errors), defaults to `[]`.

**Response `200`:**

```json
{
  "intents": [
    {
      "id": "018f...-int1",
      "intentType": "collaborators",
      "detail": "Backend Developer — FastAPI",
      "status": "open"
    },
    { "id": "018f...-int2", "intentType": "feedback", "detail": null, "status": "open" }
  ]
}
```

New intents always start `status: "open"`.

**Errors:**

- `404` — (`NotFoundException`, "Work not found").
- `403` — (`ForbiddenException`, "You can only manage your own work").
- `422` — validation error (standard Zod envelope, `title: "Validation Error"`) — duplicate `intentType` within the same request body (one intent per type is enforced at the schema level via `superRefine`, message "Duplicate intentType — one intent per type"), or more than 7 entries.

---

#### `PATCH /api/v1/works/:postId/intents/:intentId`

**Auth:** owner-only (403 otherwise)
**Rate limit class:** default

Flips a single intent's status — the `open → filled` lifecycle transition (also usable to revert `filled → open`). Both statuses are always returned on cards; the client renders `filled` struck-through/badged.

**Path params:** `postId`, `intentId` (the intent row's UUID, from the `PUT .../intents` response).

**Request body:** `patchIntentStatusSchema`

```json
{ "status": "filled" }
```

`status`: `open | filled`.

**Response `200`:**

```json
{
  "id": "018f...-int1",
  "intentType": "collaborators",
  "detail": "Backend Developer — FastAPI",
  "status": "filled"
}
```

**Errors:**

- `404` — (`NotFoundException`, "Work not found").
- `403` — (`ForbiddenException`, "You can only manage your own work").
- `404` — (`NotFoundException`, "Intent not found") — `intentId` doesn't belong to `postId`.

---

### Community Sharing

Sharing distributes ONE work post into a community's feed via a share-row (`work_community_shares`) — there is no duplicate/copy post. Engagement (vouches/views/comments) never splits across communities.

#### `POST /api/v1/works/:postId/share`

**Auth:** owner-only (403 otherwise)
**Rate limit class:** default

Shares the work into up to 5 communities in one call. The work must be **owned by the caller**, `post_type='work'`, **`status='published'`** (drafts cannot be shared), non-deleted — otherwise `404`. It must also have **`visibility='everyone'`** — a connections-only work cannot be shared into a community (would leak it to non-connection members) — otherwise `422 work_not_shareable`. Per requested community (processed independently, **not atomically** — one failing community does not block the others): the caller must be an active member of that community AND pass the community's posting-access gate, or the result for that community is `forbidden`/`not_found`; a duplicate share is a silent no-op (`already_shared`). On a genuinely new share, emits `work.shared_to_community {communityId}` (routed to activity log) and the work begins appearing in that community's feed, sorted by share time (not original publish time).

**Path params:** `postId`.

**Request body:** `shareWorkSchema`

```json
{ "communityIds": ["018f...-comm1", "018f...-comm2"] }
```

`communityIds`: array of UUID strings, 1–5 items (deduped server-side before processing).

**Response `201`:**

```json
{
  "results": [
    { "communityId": "018f...-comm1", "status": "shared" },
    { "communityId": "018f...-comm2", "status": "already_shared" }
  ]
}
```

`status` is one of `shared | already_shared | forbidden | not_found` — always check per-community; the overall HTTP call succeeds even if every individual community result is `forbidden`/`not_found`.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — work missing, wrong `post_type`, not `published`, or soft-deleted.
- `403` — (`ForbiddenException`, "You can only share your own work") — caller is not the author.
- `422` — `work_not_shareable` — work's `visibility` is not `everyone`.

---

#### `DELETE /api/v1/works/:postId/share/:communityId`

**Auth:** owner OR that community's admin/moderator
**Rate limit class:** default

Removes one community share. Unlike `share`/`listShares`, this lookup does **not** require the work to be currently `published` (a work can be unshared even after being unpublished). Idempotent.

**Path params:** `postId`, `communityId`.

**Response `200`:**

```json
{ "removed": true }
```

`removed: false` when the work doesn't exist/is deleted, or the share row didn't exist.

**Errors:**

- `403` — (`ForbiddenException`, "Only the owner or a community moderator can unshare") — caller is neither the work's author nor an active `admin`/`moderator` of the given community.

---

#### `GET /api/v1/works/:postId/shares`

**Auth:** owner-only (403 otherwise)
**Rate limit class:** default

Lists every community the work is currently shared to — powers a "manage shares" UI. Requires the work to be `published` (same gate as `share`).

**Path params:** `postId`.

**Response `200`:**

```json
{
  "shares": [
    {
      "communityId": "018f...-comm1",
      "communityName": "Design Systems Guild",
      "sharedAt": "2026-07-05T12:00:00.000Z"
    }
  ]
}
```

`communityName` is `null` if the community record can't be resolved.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — missing, wrong type, not published, or deleted.
- `403` — (`ForbiddenException`, "You can only share your own work") — same owner-check helper as `share`.

---

### Engagement Capture (views & link clicks)

Views and link clicks are inserted **directly** into their raw tables — there is no domain event on the bus for either (high write volume; the nightly rollup and the analytics endpoints are the only readers). Both endpoints require the work to exist, be published, non-deleted, and visible to the caller (`404` otherwise). **Self-engagement (the work's own author or any contributor) is silently not counted** for both views and link-clicks — this is not an error, it's a `204`.

#### `POST /api/v1/works/:postId/view`

**Auth:** Bearer required (default)
**Rate limit class:** `engagement` (240 requests / 60,000 ms per user)

Records one view of a work, with a **6-hour dedupe window per (viewer, work)** enforced via Redis (`SET workview:{postId}:{viewerId} NX EX 21600`). Client convention: fire this once, on card-leave/detail-close, with the accumulated dwell time — there is no separate "update dwell" call. On a newly-counted view, `is_recruiter` is computed **at view time** (true if the viewer holds `admin` or `moderator` role in any non-deleted company) and, in the same DB transaction as the `work_views` insert, `portfolios.view_count` is incremented by 1.

**Path params:** `postId`.

**Request body:** `recordViewSchema`

```json
{ "source": "feed", "dwellSeconds": 14, "communityId": "018f...-comm1" }
```

`source`: one of `feed | profile | community | search | direct` (required). `dwellSeconds`: integer 0–86,400, optional. `communityId`: UUID, optional (attaches the view to a community context, e.g. when viewed via a community feed — stored but not surfaced by any V1 read endpoint).

**Response `201`** (view counted):

```json
{ "counted": true, "viewCount": 235 }
```

**Response `204`** (not counted — self-view by author/contributor, OR a repeat view from this viewer within the 6h window): empty body.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — missing, wrong `post_type`, not published, deleted, or not visible to the caller.
- `429` — rate limit breached (240/min).

---

#### `POST /api/v1/works/:postId/link-click`

**Auth:** Bearer required (default)
**Rate limit class:** `engagement` (240 requests / 60,000 ms per user)

Records an outbound click on one of the work's external links. **No dedupe** — every click from a non-self viewer is counted (repeat clicks are meaningful signal, unlike views).

**Path params:** `postId`.

**Request body:** `recordLinkClickSchema`

```json
{ "linkType": "github" }
```

`linkType`: one of `github | figma | youtube`.

**Response `201`** (click counted):

```json
{ "counted": true }
```

**Response `204`** (not counted — self-click by author/contributor): empty body.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — same visibility/publish/existence conditions as `view`.
- `429` — rate limit breached (240/min).

---

### Creator Analytics

#### `GET /api/v1/works/:postId/analytics`

**Auth:** owner-only — `403` for any non-owner caller
**Rate limit class:** default

Per-work creator dashboard. `totals` are computed live (denorm counters + read-time aggregates) **except** `uniqueViews`/`recruiterViews`, which are summed from the nightly-rollup table (`work_daily_stats`) and are therefore **"as of yesterday"**, not real-time — the raw per-view uniqueness/recruiter-flag data is never aggregated on the hot path. `daily` is the last 30 `work_daily_stats` rows (may contain fewer than 30 if the work is newer than that, or none at all if the nightly rollup (`work-analytics.rollup`, 03:30 daily) hasn't run yet for this work).

**Path params:** `postId`.

**Response `200`:**

```json
{
  "totals": {
    "views": 234,
    "vouchCount": 9,
    "commentCount": 4,
    "linkClicks": 12,
    "uniqueViews": 180,
    "recruiterViews": 6,
    "vouchesBySkill": [
      { "skill": "figma", "count": 5 },
      { "skill": "react", "count": 4 }
    ]
  },
  "daily": [
    {
      "statDate": "2026-07-10",
      "views": 40,
      "uniqueViews": 32,
      "recruiterViews": 2,
      "linkClicks": 3,
      "vouchesGained": 2,
      "commentsGained": 1
    }
  ]
}
```

`views`, `vouchCount`, `commentCount`, `linkClicks`, `vouchesBySkill` are live. `uniqueViews`/`recruiterViews` in `totals` are sums over all `work_daily_stats` rows for this work (rollup-derived, "as of yesterday"). Every field inside `daily[]` comes straight from the rollup table for that calendar day.

**Errors:**

- `404` — (`NotFoundException`, "Work not found") — work missing, wrong `post_type`, or soft-deleted (no publish-status filter here — an owner can view analytics on a draft/unpublished work).
- `403` — (`ForbiddenException`, "You can only view analytics for your own work") — caller is not the work's author.

---

#### `GET /api/v1/me/work-analytics`

**Auth:** Bearer required (default) — implicitly scoped to the caller (`me`), no `:userId` param
**Rate limit class:** default

Profile-level aggregate across **all** of the caller's works (not per-work). All fields are computed live via `$queryRaw` sums.

**Response `200`:**

```json
{
  "viewsThisWeek": 512,
  "viewsThisMonth": 1830,
  "recruiterViewsThisWeek": 14,
  "trendingSkill": "figma"
}
```

`viewsThisWeek`/`recruiterViewsThisWeek`: sum of `work_daily_stats.views`/`recruiter_views` over the trailing 7 days across all the caller's (non-deleted) works. `viewsThisMonth`: same, trailing 30 days. `trendingSkill`: the skill with the most vouches (across all the caller's works) in the trailing 30 days, tie-broken alphabetically; `null` if there are zero vouches in that window. Because these are rollup-fed (views) and live-table (vouches for `trendingSkill`), the view figures share the same "as of yesterday" caveat as the per-work endpoint, while `trendingSkill` is live.

**Errors:** none beyond the global auth/onboarding gates.
