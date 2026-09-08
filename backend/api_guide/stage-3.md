## Stage 3 — Content & Feed

### Posts (core)

#### `POST /api/v1/posts`

**Auth:** Bearer required

Creates a `text` or `media` post. Only these two post types are created through this endpoint — articles (blogs), portfolios (works), event cards, and job-share cards are created by their own dedicated flows and are never sent here. If `status` is `published` and the post carries no text and no media, it is rejected. A `media` post must include at least one `mediaId`. All `mediaIds` must already be uploaded, owned by the caller, of kind `post_media`, status `ready`, and `image/*` content type (V1 has no video/mixed carousels). If `communityId` is supplied, the caller must pass the community's posting-access gate (everyone/approved-members/admins-only, depending on community settings) or the request is rejected. If `status` is `scheduled`, `scheduledFor` is required, must be strictly in the future, and no more than 24 hours out — otherwise `400`.

**Request body:** `createPostSchema`

```json
{
  "postType": "media",
  "contentText": "Shipped the new onboarding flow today!",
  "visibility": "everyone",
  "communityId": null,
  "location": "Bengaluru, India",
  "tags": ["product", "launch"],
  "mediaIds": ["018f2f3a-....-uuid"],
  "status": "published",
  "scheduledFor": null
}
```

Field notes:

- `postType`: `"text" | "media"` (required).
- `contentText`: optional, ≤10,000 chars.
- `visibility`: `"everyone" | "connections"`, default `"everyone"`.
- `communityId`: optional UUID.
- `location`: optional, ≤120 chars.
- `tags`: optional array of strings (≤50 chars each), max 10 tags.
- `mediaIds`: optional array of media UUIDs, max 10.
- `status`: `"published" | "draft" | "scheduled"`, default `"published"`.
- `scheduledFor`: ISO8601 datetime, required only when `status="scheduled"`.

**Response `201`:** (shape below is the full post-read DTO — see `getPost`)

```json
{
  "id": "018f...uuid",
  "author": {
    "id": "018f...",
    "username": "asha_dev",
    "firstName": "Asha",
    "lastName": "Rao",
    "avatarUrl": "https://cdn.../avatar.jpg",
    "headline": "Product Engineer",
    "isVerified": false
  },
  "postType": "media",
  "contentText": "Shipped the new onboarding flow today!",
  "visibility": "everyone",
  "communityId": null,
  "location": "Bengaluru, India",
  "status": "published",
  "scheduledFor": null,
  "isRepostOf": null,
  "media": [{ "mediaId": "018f...", "ordinal": 0 }],
  "tags": ["product", "launch"],
  "counts": { "like": 0, "comment": 0, "repost": 0, "share": 0, "save": 0 },
  "createdAt": "2026-07-11T09:00:00.000Z",
  "editedAt": null,
  "myReaction": null,
  "isSaved": false,
  "isReposted": false
}
```

Note: for `postType: "event"`, the response additionally carries an `"event": {...}` object (event card DTO, or `null`); for `postType: "work"`, use the Portfolios read endpoint instead — work items are never created via this route.

**Errors:**

- `422` — validation error (missing text/media on publish, media post with no media, scheduled post missing `scheduledFor`)
- `422` — duplicate media ids / media not `ready` / media not `post_media` kind / non-image content type
- `403` — media not owned by caller, or community posting-access denied
- `404` — a referenced media id does not exist
- `400` — `scheduledFor` not in the future, or more than 24h ahead

---

#### `GET /api/v1/posts/company/:companyId`

**Auth:** Bearer required

Paginated "view all" feed for a company's Overview rail. Returns only `published`, `everyone`-visible posts whose `companyId` matches (in V1 this is populated by job-share cards; native posting-as-company ships later). `type=post` restricts to `text`/`media`/`job` post types; `type=blog` restricts to `article`; omitted/anything else returns the union.

**Path params:** `companyId` (UUID)
**Query params:**

- `type`: `"post" | "blog"` (optional — anything else, including omitted, behaves as "all")
- `cursor`: opaque string — the last item's `id` from the previous page (optional)

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f...",
      "postType": "job",
      "contentText": null,
      "jobId": "018f...",
      "createdAt": "2026-07-10T12:00:00.000Z"
    }
  ],
  "nextCursor": "018f...uuid-or-undefined"
}
```

**Errors:** none beyond standard auth (no 404 for an unknown/empty company — returns an empty `items` array).

---

#### `GET /api/v1/posts/:id`

**Auth:** Bearer required

Reads a single post. A non-author viewer must pass the shared visibility predicate (everyone-visible, own post, or connections-only + accepted connection; and not blocked/muted, and author not suspended, and community access allowed) — otherwise the post is reported as not found (no distinct "forbidden" leak). Soft-deleted posts (`deletedAt` set) always 404.

**Path params:** `id` (post UUID)

**Response `200`:** same shape as the create response above. If `postType === "event"`, an `event` object (or `null`) is included.

**Errors:**

- `404` — post not found, soft-deleted, or not visible to the viewer

---

#### `PATCH /api/v1/posts/:id`

**Auth:** Bearer required

Edits `contentText`, `visibility`, `location`, and/or `tags` (full tag-set replace). **Only the author** may edit, and **only within 4 hours of the post's `createdAt`** (`EDIT_WINDOW_MS = 4h`) — otherwise `403`. `postType`, media, and scheduling cannot be changed via this endpoint. If the post is currently `published`, a re-index event (`post.updated`) is emitted so full-text search stays current.

**Path params:** `id` (post UUID)
**Request body:** `updatePostSchema`

```json
{
  "contentText": "Shipped the new onboarding flow today! (updated with a demo link)",
  "visibility": "connections",
  "location": "Bengaluru, India",
  "tags": ["product", "launch", "ux"]
}
```

All fields optional; `tags` omitted leaves existing tags untouched, `tags: []` clears them.

**Response `200`:** full post-read DTO (same shape as `GET /posts/:id`).

**Errors:**

- `404` — post not found or already deleted
- `403` — not the author, or outside the 4-hour edit window ("Posts can only be edited within 4 hours of posting")
- `422` — validation error (e.g. tag count > 10, contentText > 10,000 chars)

---

#### `DELETE /api/v1/posts/:id`

**Auth:** Bearer required

Soft-deletes a post (`deletedAt` set) and soft-cascades all its comments. Idempotent — calling it again on an already-deleted (or nonexistent) post returns success rather than 404. Only the author may delete (moderator removal is a separate internal path not exposed here). Emits `post.deleted`.

**Path params:** `id` (post UUID)

**Response `200`:**

```json
{ "success": true }
```

**Errors:**

- `403` — caller is not the author (post still exists)

---

### Blogs

Blogs are Markdown-based long-form articles: a `posts` row with `postType="article"` paired 1:1 with a `blogs` row holding raw Markdown (`contentMd`). Rendering/preview is entirely client-side — the server stores and returns the Markdown string verbatim.

#### `POST /api/v1/blogs`

**Auth:** Bearer required

Creates an article. If `coverMediaId` is supplied it must be owned by the caller and `ready`. Same `status`/`scheduledFor` rules as posts (24h max ahead). On publish, emits `blog.published` and resolves `@mentions` inside `contentMd`.

**Request body:** `createBlogSchema`

```json
{
  "title": "Why we rebuilt our onboarding",
  "description": "A short teaser shown in feed/search cards",
  "contentMd": "# Heading\n\nSome **markdown** body...",
  "coverMediaId": "018f...uuid",
  "visibility": "everyone",
  "tags": ["engineering", "product"],
  "status": "published",
  "scheduledFor": null
}
```

Field notes: `title` required ≤200 chars; `description` optional ≤300 chars; `contentMd` required, min 1 char, no max; `coverMediaId` optional UUID; `visibility` `"everyone" | "connections"` default `"everyone"`; `tags` ≤10 of ≤50 chars; `status` `"published" | "draft" | "scheduled"` default `"published"`.

**Response `201`:**

```json
{
  "id": "018f...uuid",
  "author": {
    "id": "...",
    "username": "asha_dev",
    "firstName": "Asha",
    "lastName": "Rao",
    "avatarUrl": "...",
    "headline": "...",
    "isVerified": false
  },
  "postType": "article",
  "visibility": "everyone",
  "status": "published",
  "title": "Why we rebuilt our onboarding",
  "description": "A short teaser shown in feed/search cards",
  "contentMd": "# Heading\n\nSome **markdown** body...",
  "coverMediaId": "018f...uuid",
  "tags": ["engineering", "product"],
  "counts": { "like": 0, "comment": 0, "repost": 0, "share": 0, "save": 0 },
  "createdAt": "2026-07-11T09:00:00.000Z",
  "editedAt": null,
  "myReaction": null,
  "isSaved": false,
  "isReposted": false
}
```

**Errors:**

- `422` — validation error (empty title/contentMd, tag count, etc.)
- `403` — `coverMediaId` not owned by caller
- `422` — `coverMediaId` not `ready`
- `400` — bad `scheduledFor`

---

#### `GET /api/v1/blogs/:id`

**Auth:** Bearer required

Reads a single blog/article. Same visibility rules as posts (own post always visible; otherwise everyone/connections + block/mute/suspension/community checks).

**Path params:** `id` (post UUID)
**Response `200`:** same shape as the create response.
**Errors:** `404` — not found, deleted, or not visible.

---

#### `PATCH /api/v1/blogs/:id`

**Auth:** Bearer required

Edits `title`, `description`, `contentMd`, `coverMediaId`, `visibility`, and/or `tags` (full replace). Author-only, and only within the **4-hour edit window** from creation (`EDIT_WINDOW_MS`). If currently published, emits `post.updated` for re-indexing.

**Path params:** `id` (post UUID)
**Request body:** `updateBlogSchema` — all fields optional (same field set as create, minus `status`/`scheduledFor`).

```json
{
  "title": "Why we rebuilt our onboarding (v2)",
  "tags": ["engineering", "product", "design"]
}
```

**Response `200`:** full blog-read DTO.
**Errors:**

- `404` — not found (or not an `article` post)
- `403` — not the author, or outside the 4-hour edit window
- `403`/`422` — `coverMediaId` ownership/readiness failures

---

### Portfolios (Works)

A portfolio ("work") is a block-based editor entry: a `posts` row (`postType="work"`) + a `portfolios` row + an ordered set of `portfolio_blocks`. A user may hold **at most 20** work items. On every save (create and update), the client submits the **entire ordered block set** — the service clears and re-inserts blocks atomically ("last full save wins"); there is no partial block patch.

**Block types** (`portfolioBlockSchema.blockType`): `heading`, `paragraph`, `list`, `divider`, `tags`, `link`, `mention`, `button`, `image`, `code`, `file`, `embed`. Each block has `ordinal` (int ≥0 — the server re-normalizes to a dense 0..n-1 sequence in submitted order, so duplicate/sparse ordinals from the client are harmless), `blockType`, optional `contentText`, optional `mediaId`, and an optional free-form `meta` object (used e.g. by `embed` blocks to carry embed-specific data such as a GitHub/Figma/YouTube URL or embed provider metadata — the schema does not constrain `meta`'s inner shape beyond being a JSON object).

Top-level embed convenience fields — `githubUrl`, `figmaUrl`, `youtubeUrl` — are separate optional URL fields on the portfolio itself (in addition to whatever `embed`-type blocks the author places inline).

A work can optionally link to an existing `project` (`projectId`) or create a brand-new one inline (`newProject: { title, logoMediaId?, category }`, `category` ∈ `open_source | academic | company | startup | other`) — these are mutually exclusive; supplying both is a validation error. `contributorUserIds` (≤50 UUIDs) tags collaborators.

**Stage 9 addition — `skills` and `intents`:** every create/update accepts a `skills` array (free-text, lowercased, ≤60 chars each, ≤10 total, default `[]`) and an `intents` array (≤7 items, default `[]`, one entry per `intentType`) where `intentType` ∈ `showcasing | collaborators | opportunities | feedback | beta_testers | investors | hiring`, each with an optional `detail` string (≤120 chars). Duplicate `intentType` values in the same request are rejected. Because works are the same entity the vouch system endorses, skills carrying vouches from other users are protected: removing a vouched skill via this editor is possible in principle but is only actually blocked on the dedicated Works-API skill-management endpoints (`409 skill_has_vouches`) — not on this create/update route, which simply replaces the set (see Works API docs for the vouch-protected skill/intent management endpoints).

#### `POST /api/v1/portfolios`

**Auth:** Bearer required

Creates a work item. Rejects with `422` if the caller already has 20 work items. `coverMediaId` must be owned/ready if supplied. `visibility` ∈ `everyone | connections | only_me` (works add `only_me`, unlike posts/blogs). `status` ∈ `published | draft` (no `scheduled` option for works).

**Request body:** `createPortfolioSchema`

```json
{
  "title": "Realtime chat rewrite",
  "shortDescription": "Rebuilt the messaging pipeline on Socket.IO",
  "workType": "code",
  "startDate": "2026-01-05",
  "endDate": "2026-03-20",
  "isCurrent": false,
  "selfProject": true,
  "visibility": "everyone",
  "coverMediaId": "018f...uuid",
  "projectId": null,
  "newProject": null,
  "githubUrl": "https://github.com/org/repo",
  "figmaUrl": "https://figma.com/file/...",
  "youtubeUrl": "https://youtube.com/watch?v=...",
  "blocks": [
    { "ordinal": 0, "blockType": "heading", "contentText": "Overview" },
    { "ordinal": 1, "blockType": "paragraph", "contentText": "Some detail..." },
    {
      "ordinal": 2,
      "blockType": "embed",
      "meta": { "provider": "github", "url": "https://github.com/org/repo" }
    }
  ],
  "contributorUserIds": ["018f...uuid"],
  "status": "published",
  "skills": ["typescript", "websockets", "postgres"],
  "intents": [
    { "intentType": "collaborators", "detail": "Looking for a mobile dev" },
    { "intentType": "feedback" }
  ]
}
```

Field notes: `title` required ≤50 chars; `shortDescription` optional ≤100 chars; `workType` ∈ `case_study | research | code | marketing | other`; `startDate`/`endDate` are `YYYY-MM-DD` date strings (endDate must be after startDate if both present); `isCurrent`/`selfProject` default `false`; `blocks` default `[]`.

**Response `201`:**

```json
{
  "id": "018f...uuid",
  "author": {
    "id": "...",
    "username": "asha_dev",
    "firstName": "Asha",
    "lastName": "Rao",
    "avatarUrl": "...",
    "headline": "...",
    "isVerified": false
  },
  "postType": "work",
  "visibility": "everyone",
  "status": "published",
  "title": "Realtime chat rewrite",
  "shortDescription": "Rebuilt the messaging pipeline on Socket.IO",
  "workType": "code",
  "startDate": "2026-01-05T00:00:00.000Z",
  "endDate": "2026-03-20T00:00:00.000Z",
  "isCurrent": false,
  "selfProject": true,
  "coverMediaId": "018f...uuid",
  "project": null,
  "githubUrl": "https://github.com/org/repo",
  "figmaUrl": "https://figma.com/file/...",
  "youtubeUrl": "https://youtube.com/watch?v=...",
  "blocks": [
    {
      "ordinal": 0,
      "blockType": "heading",
      "contentText": "Overview",
      "mediaId": null,
      "meta": null
    },
    {
      "ordinal": 1,
      "blockType": "paragraph",
      "contentText": "Some detail...",
      "mediaId": null,
      "meta": null
    },
    {
      "ordinal": 2,
      "blockType": "embed",
      "contentText": null,
      "mediaId": null,
      "meta": { "provider": "github", "url": "https://github.com/org/repo" }
    }
  ],
  "contributorUserIds": ["018f...uuid"],
  "skills": ["postgres", "typescript", "websockets"],
  "intents": [
    {
      "id": "018f...",
      "intentType": "collaborators",
      "detail": "Looking for a mobile dev",
      "status": "open"
    },
    { "id": "018f...", "intentType": "feedback", "detail": null, "status": "open" }
  ],
  "vouchCount": 0,
  "viewCount": 0,
  "counts": { "like": 0, "comment": 0, "repost": 0, "share": 0, "save": 0 },
  "createdAt": "2026-07-11T09:00:00.000Z",
  "editedAt": null,
  "myReaction": null,
  "isSaved": false,
  "isReposted": false
}
```

Note: `counts.like` and `myReaction` are present in this DTO shape but are not meaningful for works in practice — see Engagement section: reacting to a work is rejected in favor of the vouch system.

**Errors:**

- `422` — already at the 20-work cap ("You can have at most 20 work items")
- `422` — validation error (both `projectId` and `newProject` given; `endDate` ≤ `startDate`; duplicate `intentType`; skill/intent count over cap)
- `403` — `coverMediaId` not owned, or `projectId` not owned by caller
- `422` — `coverMediaId` not `ready`

---

#### `GET /api/v1/portfolios/:id`

**Auth:** Bearer required

Reads a single work item, including its blocks (ordered), contributors, linked project, authored `skills`/`intents`, and the works-only denormalized `vouchCount`/`viewCount`. Same visibility rules as posts/blogs (own item always visible, else everyone/connections/block/mute/suspension checks — note `only_me` visibility means only the author ever passes).

**Path params:** `id` (post UUID)
**Response `200`:** same shape as create response above.
**Errors:** `404` — not found, deleted, or not visible.

---

#### `PATCH /api/v1/portfolios/:id`

**Auth:** Bearer required

Full replace-save: the entire body follows the **same schema as create** (`updatePortfolioSchema` = `createPortfolioSchema`), including `blocks` (full ordered set — clears and re-inserts), `contributorUserIds` (full set — clears and re-inserts), `skills`, and `intents` (both full replace-sets). Author-only, and only within the **4-hour edit window** from creation. Note: `skills`/`intents` replacement done here is the general editor path (not the vouch-protected owner-only endpoints in the Works API, which allow managing skills/intents outside the 4h window).

**Path params:** `id` (post UUID)
**Request body:** `updatePortfolioSchema` (identical shape to `createPortfolioSchema` — see above).
**Response `200`:** full portfolio-read DTO.
**Errors:**

- `404` — not found (or not a `work` post)
- `403` — not the author, or outside the 4-hour edit window ("Work items can only be edited within 4 hours of posting")
- `422`/`403` — same validation/ownership errors as create

---

### Engagement (reactions, comments, reposts, saves, shares, reports, mutes)

**IMPORTANT — works and reactions:** for any post with `postType: "work"`, `POST /posts/:id/react` is rejected with `422 use_vouch_for_works`. Use the Works API's vouch endpoints to endorse a work instead of reacting to it. `DELETE /posts/:id/react` (unreact) remains allowed on works, so a user can clean up a pre-existing reaction from before this rule existed.

Comments nest up to **3 levels deep** (depths 0, 1, 2 — replying to a depth-2 comment is rejected with `400`). Comment text is capped at **1000 characters**.

#### `GET /api/v1/posts/saved`

**Auth:** Bearer required

Lists the caller's saved posts, most-recently-saved first, cursor-paginated. Each item is the full post-read DTO (posts the viewer can no longer see, e.g. deleted, are silently filtered out of the page).

**Query params:** `cursor` (opaque string — the previous page's last saved post's `id`, optional)

**Response `200`:**

```json
{
  "posts": [/* full post-read DTOs, same shape as GET /posts/:id */],
  "nextCursor": "018f...uuid-or-undefined"
}
```

Page size is 20.

**Errors:** none beyond standard auth.

---

#### `POST /api/v1/posts/:id/react`

**Auth:** Bearer required

Adds or changes the caller's reaction on a post. Changing reaction type (e.g. `like` → `celebrate`) does not re-increment the like counter or re-notify the author — only a genuinely new reaction does. **Rejected for `postType: "work"`** (see note above).

**Path params:** `id` (post UUID)
**Request body:** `reactSchema`

```json
{ "reactionType": "celebrate" }
```

`reactionType` ∈ `like | celebrate | support | love | insightful | funny`.

**Response `200`:**

```json
{ "reacted": true, "reactionType": "celebrate" }
```

**Errors:**

- `422 use_vouch_for_works` — target post is a work item
- `404` — post not found or deleted
- `422` — invalid `reactionType`

---

#### `DELETE /api/v1/posts/:id/react`

**Auth:** Bearer required

Removes the caller's reaction, if any (no-op if none exists). Allowed even on works.

**Path params:** `id` (post UUID)
**Response `200`:**

```json
{ "reacted": false }
```

**Errors:** none beyond standard auth (missing post is not specially checked — deleting a nonexistent reaction is a silent no-op).

---

#### `POST /api/v1/posts/:id/comments`

**Auth:** Bearer required

Adds a top-level comment or a reply. `parentCommentId` makes it a reply; the reply's depth is `parent.depth + 1` and is rejected with `400` if the parent is already at depth 2 (i.e. max 3 levels total: 0, 1, 2). Resolves `@mentions` in the comment text and notifies the post author (top-level) or the parent comment's author (reply).

**Path params:** `id` (post UUID)
**Request body:** `createCommentSchema`

```json
{
  "contentText": "Great write-up, thanks for sharing!",
  "parentCommentId": null
}
```

`contentText`: required, trimmed, 1–1000 chars. `parentCommentId`: optional UUID.

**Response `201`:**

```json
{
  "id": "018f...uuid",
  "postId": "018f...uuid",
  "parentCommentId": null,
  "author": {
    "id": "...",
    "username": "asha_dev",
    "firstName": "Asha",
    "lastName": "Rao",
    "avatarUrl": "...",
    "isVerified": false
  },
  "contentText": "Great write-up, thanks for sharing!",
  "isDeleted": false,
  "depth": 0,
  "likeCount": 0,
  "likedByViewer": false,
  "createdAt": "2026-07-11T09:05:00.000Z"
}
```

**Errors:**

- `404` — post not found, or (when replying) parent comment not found
- `400` — max reply depth reached ("reply to the comment instead")
- `422` — empty/too-long `contentText`

---

#### `GET /api/v1/posts/:id/comments`

**Auth:** Bearer required

Lists comments on a post, oldest-first, cursor-paginated. Pass `parentCommentId` to list replies under a specific comment; omit it to list only top-level comments (i.e. this endpoint does not return a full nested tree in one call — the client fetches each depth's replies on demand).

**Path params:** `id` (post UUID)
**Query params:** `listCommentsSchema`

- `parentCommentId`: UUID, optional (omitted = top-level comments only)
- `cursor`: UUID, optional (previous page's last comment `id`)

**Response `200`:**

```json
{
  "comments": [
    {
      "id": "018f...uuid",
      "postId": "018f...uuid",
      "parentCommentId": null,
      "author": {
        "id": "...",
        "username": "asha_dev",
        "firstName": "Asha",
        "lastName": "Rao",
        "avatarUrl": "...",
        "isVerified": false
      },
      "contentText": "Great write-up, thanks for sharing!",
      "isDeleted": false,
      "depth": 0,
      "likeCount": 3,
      "likedByViewer": true,
      "createdAt": "2026-07-11T09:05:00.000Z"
    }
  ],
  "nextCursor": "018f...uuid-or-undefined"
}
```

Page size is 20. A deleted comment still appears in the list (to preserve reply threading) but with `contentText: null` and `isDeleted: true`.

**Errors:** `404` — post not found.

---

#### `DELETE /api/v1/comments/:id`

**Auth:** Bearer required

Soft-deletes the caller's own comment (idempotent — already-deleted/missing returns success). Emits `comment.deleted` so the post's comment counter self-corrects.

**Path params:** `id` (comment UUID)
**Response `200`:**

```json
{ "success": true }
```

**Errors:** `403` — not the comment's author.

---

#### `POST /api/v1/comments/:id/like`

**Auth:** Bearer required

Likes a comment (idempotent — already-liked returns `{ liked: true }` without error or re-notification).

**Path params:** `id` (comment UUID)
**Response `200`:**

```json
{ "liked": true }
```

**Errors:** `404` — comment not found or deleted.

---

#### `DELETE /api/v1/comments/:id/like`

**Auth:** Bearer required

Unlikes a comment (no-op if not liked).

**Path params:** `id` (comment UUID)
**Response `200`:**

```json
{ "liked": false }
```

**Errors:** none beyond standard auth.

---

#### `POST /api/v1/posts/:id/repost`

**Auth:** Bearer required

Toggles a repost of the target post for the caller: creates it if absent, removes it if present. Notifies the original author on a new repost.

**Path params:** `id` (post UUID)
**Response `200`:**

```json
{ "reposted": true }
```

(or `{ "reposted": false }` if this call removed an existing repost)

**Errors:** `404` — post not found or deleted.

---

#### `POST /api/v1/posts/:id/save`

**Auth:** Bearer required

Toggles saving the post for the caller (bookmarks). Same toggle semantics as repost.

**Path params:** `id` (post UUID)
**Response `200`:**

```json
{ "saved": true }
```

**Errors:** `404` — post not found or deleted.

---

#### `POST /api/v1/posts/:id/share`

**Auth:** Bearer required

Records a share event (for analytics/counters) and returns a shareable app-relative URL. Does not create a repost or new post.

**Path params:** `id` (post UUID)
**Response `200`:**

```json
{ "url": "/posts/018f...uuid" }
```

**Errors:** `404` — post not found or deleted.

---

#### `POST /api/v1/posts/:id/report`

**Auth:** Bearer required

Files a moderation report against the post. Reporting your own post is allowed but the response includes a `warning`. Duplicate reports by the same reporter for the same post are deduped (no duplicate `post.reported` event on a repeat report).

**Path params:** `id` (post UUID)
**Request body:** `reportPostSchema`

```json
{ "reason": "spam", "detail": "Repeated promotional content" }
```

`reason`: required, 1–200 chars. `detail`: optional, ≤1000 chars.

**Response `200`:**

```json
{ "success": true, "warning": "You are reporting your own post" }
```

(`warning` is omitted/`undefined` when reporting someone else's post)

**Errors:** `404` — post not found or deleted.

---

#### `POST /api/v1/comments/:id/report`

**Auth:** Bearer required

Files a moderation report against a comment (community scope is inherited from the comment's parent post).

**Path params:** `id` (comment UUID)
**Request body:** same as post report — `reportPostSchema`

```json
{ "reason": "harassment" }
```

**Response `200`:**

```json
{ "success": true }
```

**Errors:** `404` — comment not found or deleted.

---

#### `POST /api/v1/posts/:id/mute-author`

**Auth:** Bearer required

Mutes the post's author for the caller (upsert — calling twice is a no-op). A muted author's posts/comments disappear from the caller's feed and single-post reads via the shared visibility predicate. Cannot mute yourself.

**Path params:** `id` (post UUID)
**Response `200`:**

```json
{ "success": true, "mutedAuthorId": "018f...uuid" }
```

**Errors:**

- `400` — attempting to mute yourself ("You cannot mute yourself")
- `404` — post not found or deleted

---

#### `DELETE /api/v1/users/:id/mute`

**Auth:** Bearer required

Unmutes a previously-muted author. Idempotent (no-op if not muted).

**Path params:** `id` (the author's user UUID — **not** a post id)
**Response `200`:**

```json
{ "success": true }
```

**Errors:** none beyond standard auth.

---

### Home Feed

#### `GET /api/v1/feed/home`

**Auth:** Bearer required

Returns the caller's personalized home feed: `published`, non-deleted posts of any type that pass the shared visibility predicate, most-recent-first, cursor-paginated (keyset on `created_at, id` — never offset-based).

**Visibility rules (plain English), applied per post:**

- Visible if `visibility = "everyone"`.
- Always visible if the viewer is the author (any visibility, including a work's `only_me`).
- Visible if `visibility = "connections"` **and** the viewer has an accepted connection with the author.
- **Hidden regardless of the above** if: the viewer and author have a `blocked` connection edge in either direction; the viewer has muted the author; the author's account is `suspended`; or the post belongs to a community the viewer cannot access (private community and viewer is not an active member).

**Query params:** `homeFeedQuerySchema`

- `limit`: integer 1–50, default 20
- `cursor`: opaque base64url string encoding `${createdAt-ISO}|${postId}` (keyset), optional — pass the previous page's `nextCursor` verbatim

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f...uuid",
      "postType": "text",
      "author": {
        "id": "...",
        "username": "asha_dev",
        "firstName": "Asha",
        "lastName": "Rao",
        "avatarUrl": "...",
        "headline": "...",
        "isVerified": false
      },
      "contentText": "Shipped the new onboarding flow today!",
      "title": null,
      "summary": null,
      "visibility": "everyone",
      "communityId": null,
      "location": "Bengaluru, India",
      "isRepostOf": null,
      "media": [],
      "event": null,
      "workMeta": null,
      "counts": { "like": 12, "comment": 3, "repost": 1, "share": 0, "save": 2 },
      "signals": { "fromConnection": true, "topicMatch": false },
      "createdAt": "2026-07-11T09:00:00.000Z",
      "editedAt": null,
      "myReaction": "like",
      "isSaved": false,
      "isReposted": false
    }
  ],
  "nextCursor": "MjAyNi0wNy0xMVQwOTowMDowMC4wMDBafDAxOGYuLi4=",
  "isEmpty": false
}
```

`title`/`summary` are populated only for `postType: "article"` (blog title/description) or `postType: "work"` (work title/short description); otherwise `null`. `event` is a non-null event-card object only when `postType: "event"`. `signals.fromConnection`/`signals.topicMatch` are explainability flags (whether the author is an accepted connection of the viewer; whether the post shares a tag with one of the viewer's followed topics) — always `false` on the (currently unused-by-this-endpoint) community feed variant of this read model.

**Card-shape variant for `postType: "work"`:** work cards replace the reaction/like fields with a `workMeta` object and **omit `like` from `counts`** and **omit `myReaction`** entirely. The full shape for a work card is:

```json
{
  "id": "018f...uuid",
  "postType": "work",
  "author": { "...": "..." },
  "contentText": null,
  "title": "Realtime chat rewrite",
  "summary": "Rebuilt the messaging pipeline on Socket.IO",
  "visibility": "everyone",
  "communityId": null,
  "location": null,
  "isRepostOf": null,
  "media": [],
  "event": null,
  "workMeta": {
    "skills": ["postgres", "typescript", "websockets"],
    "intents": [
      { "intentType": "collaborators", "detail": "Looking for a mobile dev", "status": "open" }
    ],
    "myVouchedSkills": ["typescript"],
    "vouchCount": 4,
    "viewCount": 128
  },
  "counts": { "comment": 3, "repost": 1, "share": 0, "save": 2 },
  "signals": { "fromConnection": false, "topicMatch": true },
  "createdAt": "2026-07-11T09:00:00.000Z",
  "editedAt": null,
  "isSaved": true,
  "isReposted": false
}
```

Note `counts` for a work card has no `like` key, and there is no `myReaction` key at all — `isSaved`/`isReposted` still apply normally. `workMeta.myVouchedSkills` lists which of the work's skills the current viewer has personally vouched for.

**Errors:**

- `400` — malformed/undecodable `cursor`
- `422` — `limit` out of range (not 1–50)

---

### Search

#### `GET /api/v1/search`

**Auth:** Bearer required

Unified search across posts/blogs/portfolios (full-text via `search_documents.tsv`), people (trigram + prefix/substring match on username and name), communities (trigram on name), events, companies, and jobs. Every recorded query also gets appended to the caller's "recent searches" list (upserted, timestamp bumped on repeat). Content results are visibility-filtered with the same shared predicate as posts/feed. People results exclude the viewer and anyone blocked in either direction. Company/job results only include live (non-deleted) companies / active, non-deleted jobs at non-deleted companies. Event results exclude cancelled events and events whose `end_at` has passed, via a separate event-visibility predicate.

**Query params:** `searchQuerySchema`

- `q`: required, trimmed, 1–200 chars — the search text
- `type`: one of `all | posts | people | communities | blogs | events | company | job`, default `all`
- `cursor`: opaque string (base64 integer offset), optional

Note: `type=posts` searches **both** `post` and `portfolio` entities together (works are included in the generic "posts" bucket); `type=blogs` searches `article` entities only.

**Response `200` — `type=all`:** (bucketed, 5 results per bucket, no pagination — `posts`/`blogs`/`portfolios` are pooled together under `posts`)

```json
{
  "type": "all",
  "posts": [
    {
      "entityType": "post",
      "entityId": "018f...",
      "title": null,
      "body": "Shipped the new onboarding flow today!",
      "authorId": "018f..."
    }
  ],
  "people": [
    {
      "id": "018f...",
      "username": "asha_dev",
      "firstName": "Asha",
      "lastName": "Rao",
      "avatarUrl": "...",
      "headline": "...",
      "isVerified": false
    }
  ],
  "communities": [
    { "id": "018f...", "name": "Frontend Guild", "description": "...", "memberCount": 412 }
  ],
  "events": [
    {
      "eventId": "018f...",
      "title": "React Meetup",
      "startAt": "2026-08-01T18:00:00.000Z",
      "endAt": "2026-08-01T20:00:00.000Z",
      "timezone": "Asia/Kolkata",
      "venue": "WeWork Koramangala",
      "priceType": "free",
      "posterMediaId": null,
      "status": "upcoming",
      "isFull": false,
      "attendeeCount": 40,
      "capacity": 100,
      "communityId": null
    }
  ]
}
```

**Response `200` — any specific `type`:**

```json
{
  "type": "people",
  "results": [
    {
      "id": "018f...",
      "username": "asha_dev",
      "firstName": "Asha",
      "lastName": "Rao",
      "avatarUrl": "...",
      "headline": "...",
      "isVerified": false
    }
  ],
  "nextCursor": "MjA="
}
```

`results` shape varies by `type`:

- `posts`/`blogs`: `{ entityType, entityId, title, body, authorId }` (entityType is `post`, `blog`, or `portfolio`)
- `people`: `{ id, username, firstName, lastName, avatarUrl, headline, isVerified }`
- `communities`: `{ id, name, description, memberCount }`
- `events`: event-card DTO (`eventId, title, startAt, endAt, timezone, venue, priceType, posterMediaId, status, isFull, attendeeCount, capacity, communityId`)
- `company`: `{ id, name, tagline, logoMediaId, followerCount }`
- `job`: `{ id, roleTitle, companyId, companyName }`

Page size is 20 for single-type queries; `nextCursor` is present only when a full page (20 results) was returned.

**Errors:**

- `422` — `q` empty or > 200 chars
- `400` — malformed `cursor`

---

#### `GET /api/v1/search/recent`

**Auth:** Bearer required

Returns the caller's last 10 searched queries, most recent first.

**Response `200`:**

```json
{
  "recent": [
    { "query": "react meetup", "createdAt": "2026-07-11T08:50:00.000Z" },
    { "query": "asha", "createdAt": "2026-07-10T14:12:00.000Z" }
  ]
}
```

**Errors:** none beyond standard auth.

---

#### `DELETE /api/v1/search/recent`

**Auth:** Bearer required

Clears all of the caller's recent searches.

**Response `200`:**

```json
{ "success": true }
```

**Errors:** none beyond standard auth.
