## Stage 2 — Onboarding, Profile, Connections & Settings

### Onboarding

The onboarding flow is a **resumable, step-ordered wizard**. Every user starts with `accountStatus: 'pending_onboarding'` and `onboardingStep: 0`. Each step endpoint advances `users.onboarding_step` on success and returns `{ nextStep, user }` so the client always knows where to resume (e.g. after an app restart, re-fetch `/identity/me` or similar and route based on the last successful step's response, or simply drive the wizard by the `nextStep` value returned from the last call). Step numbering: `1 = profile-base`, `2 = role`, `3 = interests`, `4 = communities`, `5`/`'done' = complete`. **Students skip the communities step** — after `interests` (step 3), a student's `nextStep` is `5` (i.e., go straight to `complete`), while all other roles get `nextStep: 4` (communities).

All onboarding endpoints are decorated `@SkipOnboardingCheck()` at the controller level — this is expected and required, since the whole point of these routes is to be usable _while_ `accountStatus === 'pending_onboarding'`. The global `ClerkAuthGuard` still applies (Bearer token required); only the `OnboardingGuard` block is bypassed.

> **Known gap:** `PUT /onboarding/profile-base` accepts `avatarMediaId` (a UUID referencing a previously-uploaded `MediaAsset`) in its request schema, but `OnboardingService.updateProfileBase` **never reads or resolves it**. Only the raw `avatarUrl` string field is persisted (`const avatarUrl = data.avatarUrl; // We can integrate MediaAsset resolution here if needed`). If the frontend uploads an avatar via the media/presigned-URL flow during onboarding and only has a `avatarMediaId`, sending it here will silently do nothing to the user's avatar. Until this is wired up, the only way to set an avatar during onboarding is to pass a direct `avatarUrl` (e.g., a CDN URL obtained by first reading the MediaAsset back out yourself, if you have another way to get its `cdnUrl`).

#### `PUT /api/v1/onboarding/profile-base`

**Auth:** Bearer required. Exempt from `OnboardingGuard` (onboarding route).

Sets the user's first/last name and (optionally) avatar, and auto-generates a `username` if the user doesn't have one yet (`firstname+lastname` lowercased, alphanumeric-only, + random 4-digit suffix). Advances `onboardingStep` to `1`.

**Request body:** `ProfileBaseDto`

```json
{
  "firstName": "Jordan",
  "lastName": "Lee",
  "avatarUrl": "https://cdn.hatch.app/avatars/abc123.jpg"
}
```

Fields:

- `firstName` (string, required, 1-50 chars, letters/spaces only — regex `^[A-Za-z\s]+$`)
- `lastName` (string, optional, max 50 chars, same letters/spaces regex)
- `avatarMediaId` (UUID, optional) — **accepted by validation but currently a no-op server-side; see known gap above**
- `avatarUrl` (string URL, optional) — the only field that actually sets the avatar

**Response `200`:**

```json
{
  "nextStep": 2,
  "user": {
    "id": "018f...",
    "firstName": "Jordan",
    "lastName": "Lee",
    "avatarUrl": "https://cdn.hatch.app/avatars/abc123.jpg",
    "username": "jordanlee4821",
    "onboardingStep": 1,
    "accountStatus": "pending_onboarding",
    "...": "full users row"
  }
}
```

**Errors:**

- `422` — validation failure (missing `firstName`, invalid name characters, invalid URL/UUID)
- `400` — `User not found` (should not occur for an authenticated principal in practice)

---

#### `POST /api/v1/onboarding/role`

**Auth:** Bearer required. Exempt from `OnboardingGuard`.

Upserts a `RoleProfile` row for the user's chosen role (one of 4 discriminated payload shapes, keyed by `role`). Advances `onboardingStep` to `2`. Calling this again with the same `role` updates the existing role profile (idempotent per role).

**Request body:** `RoleDto` — a Zod discriminated union on `role`. Exactly one of the four shapes below:

`role: "student"`

```json
{
  "role": "student",
  "eduLevel": "Undergraduate",
  "field": "Computer Science",
  "year": "3",
  "degree": "B.Tech",
  "collegeEmail": "jordan@university.edu"
}
```

- `eduLevel` must be one of `"Graduate" | "Undergraduate" | "High School"`.
- **If `eduLevel` is `Graduate` or `Undergraduate`, `field`, `year`, and `degree` become required** (schema `.refine` — a 422 is thrown otherwise, message: "College variants require field, year, and degree"). For `High School`, all three stay optional.
- `collegeEmail` optional, must be a valid email if present.

`role: "founder"`

```json
{
  "role": "founder",
  "startupName": "Acme Robotics",
  "industry": "Robotics",
  "stage": "seed",
  "teamSize": "5-10",
  "fundingStage": "pre-seed",
  "website": "https://acme.example.com"
}
```

- `startupName`, `industry`, `stage`, `teamSize`, `fundingStage` required strings; `website` optional URL.

`role: "professional"`

```json
{
  "role": "professional",
  "jobTitle": "Product Manager",
  "industry": "SaaS",
  "experienceLevel": "mid",
  "employmentType": "full_time",
  "careerGoals": ["leadership", "career-switch"]
}
```

- `jobTitle`, `industry`, `experienceLevel`, `employmentType` required strings; `careerGoals` array of strings, max 5 items.

`role: "freelancer"`

```json
{
  "role": "freelancer",
  "primarySkill": "UI Design",
  "category": "Design",
  "freelanceType": "part_time",
  "minRate": 20,
  "maxRate": 60,
  "portfolioUrl": "https://portfolio.example.com"
}
```

- `primarySkill`, `category`, `freelanceType` required strings; `minRate`/`maxRate` optional non-negative numbers; if both present, `minRate <= maxRate` is enforced (422 "minRate must be <= maxRate" otherwise). `portfolioUrl` optional URL.

**Response `200`:**

```json
{
  "nextStep": 3,
  "user": { "onboardingStep": 2, "...": "full users row" }
}
```

**Errors:**

- `422` — schema/refine validation failure (missing discriminant `role`, unknown role literal, missing conditionally-required student fields, `minRate > maxRate`, invalid URL/email)

---

#### `POST /api/v1/onboarding/interests`

**Auth:** Bearer required. Exempt from `OnboardingGuard`.

Records the user's selected interest topics as `UserTopic` rows (`skipDuplicates: true` — safe to resubmit). Advances `onboardingStep` to `3`. Emits a `user.topics_set` domain event (payload: `{ topics }`) when topics are actually submitted (not emitted when `skipped: true`).

**Request body:** `InterestsDto`

```json
{
  "topics": ["product-management", "startups", "ux-design"]
}
```

Fields:

- `topics` (string array, optional at the schema level, but **effectively required — must contain at least 3 entries unless `skipped: true`**)
- `skipped` (boolean, optional) — set `true` to skip topic selection entirely instead of providing `topics`

Validation rule (schema `.refine`): if `skipped` is not `true`, `topics` must be present with **length >= 3** (422 "Must provide at least 3 topics unless skipped" otherwise).

To skip:

```json
{ "skipped": true }
```

**Response `200`:**

```json
{
  "nextStep": 4,
  "user": { "onboardingStep": 3, "roleProfiles": [{ "role": "professional", "...": "..." }] }
}
```

Note: `nextStep` is `5` instead of `4` if the user's role is `student` (communities step is skipped for students).

**Errors:**

- `422` — fewer than 3 topics and `skipped` is not `true`

---

#### `POST /api/v1/onboarding/communities`

**Auth:** Bearer required. Exempt from `OnboardingGuard`.

Joins the user to each seeded/recommended `Community` in `communityIds` (calls the Communities module's `join()` — public communities join immediately and increment `memberCount`; the join is idempotent, already-active memberships are no-ops). Advances `onboardingStep` to `4`. Duplicate IDs in the payload are deduplicated before joining. (To discover which communities to show here, fetch the recommended list from the Communities module — out of scope for this doc.)

**Request body:** `CommunitiesDto`

```json
{
  "communityIds": ["018f2a1e-...-uuid1", "018f2a1e-...-uuid2"]
}
```

- `communityIds`: array of UUID strings (can be empty — submitting `[]` simply advances the step with no joins).

**Response `200`:**

```json
{
  "nextStep": 5,
  "user": { "onboardingStep": 4, "roleProfiles": ["..."] }
}
```

**Errors:**

- `422` — non-UUID entries in `communityIds`
- `403` — attempting to join a community you're banned from (`ForbiddenException`, bubbled from the Communities module)

---

#### `POST /api/v1/onboarding/complete`

**Auth:** Bearer required. Exempt from `OnboardingGuard`.

Finalizes onboarding: sets `isOnboardingComplete: true` and `accountStatus: 'active'`. This is what lifts the `OnboardingGuard` block on every other route. Emits an `onboarding.completed` domain event. **No request body.**

**Response `200`:**

```json
{
  "nextStep": "done",
  "user": { "isOnboardingComplete": true, "accountStatus": "active", "...": "full users row" }
}
```

**Errors:** none beyond standard auth failures (no step-order enforcement is done here — calling `complete` early is technically possible and will mark onboarding done regardless of which steps were actually finished; the frontend is responsible for driving the wizard in order).

---

### Profile

#### `GET /api/v1/profiles/:username`

**Auth:** Bearer required (standard — user must be onboarded).

Returns another (or your own) user's public profile: base user fields plus experiences, educations, skills, social links, the viewer's connection state relative to that user, and a Stage-9 "vouched skills" trust summary.

**Path params:** `username` (string)

**Response `200`:**

```json
{
  "user": {
    "id": "018f...",
    "username": "jordanlee4821",
    "firstName": "Jordan",
    "lastName": "Lee",
    "avatarUrl": "https://cdn.hatch.app/avatars/abc123.jpg",
    "headline": "Product Manager @ Acme",
    "pronouns": "she/her",
    "location": "Bangalore, India",
    "aboutMe": "Building products people love.",
    "coverImageUrl": "https://cdn.hatch.app/covers/xyz.jpg",
    "connectionCount": 42,
    "experiences": [
      {
        "id": "...",
        "jobTitle": "PM",
        "company": "Acme",
        "employmentType": "full_time",
        "startDate": "2022-01-01T00:00:00.000Z",
        "endDate": null,
        "isCurrent": true,
        "location": "Remote",
        "workMode": "remote",
        "description": "..."
      }
    ],
    "educations": [
      {
        "id": "...",
        "institution": "IIT Bombay",
        "degree": "B.Tech",
        "course": "CS",
        "startDate": "2016-08-01T00:00:00.000Z",
        "endDate": "2020-05-01T00:00:00.000Z",
        "isCurrent": false,
        "description": null
      }
    ],
    "skills": [{ "userId": "018f...", "skill": "Product Strategy" }],
    "socialLinks": [
      { "userId": "018f...", "platform": "linkedin", "url": "https://linkedin.com/in/jordanlee" }
    ]
  },
  "connectionState": "accepted",
  "vouchedSkills": [
    { "skill": "Product Strategy", "vouchCount": 12, "voucherCount": 9 },
    { "skill": "UX Research", "vouchCount": 4, "voucherCount": 4 }
  ]
}
```

- `connectionState` is one of `"none" | "pending" | "accepted" | "blocked"` (derived by looking up any `UserConnection` row between viewer and profile owner, in either direction).
- `vouchedSkills` (Stage 9 Work module embed) is capped at the top 5 skills by vouch count, each with `vouchCount` (total vouches) and `voucherCount` (distinct vouchers), ordered by `vouchCount` desc.

**Errors:**

- `404` — no user with that `username`, or the user is soft-deleted (`deletedAt` set)

---

#### `GET /api/v1/profiles/:username/timeline-activities`

**Auth:** Bearer required.

Cursor-paginated feed of the user's `ActivityLog` entries (page size 20), newest first.

**Path params:** `username` (string)
**Query params:** `cursor` (string, optional — an `ActivityLog.id` UUID to page from)

**Response `200`:**

```json
{
  "activities_log": [
    {
      "id": "018f...",
      "userId": "018f...",
      "activityType": "experience_added",
      "entityType": "UserExperience",
      "entityId": "018f...",
      "displayString": "Jordan added a new experience at Acme",
      "createdAt": "2026-07-10T09:00:00.000Z"
    }
  ],
  "nextCursor": "018f...-or-undefined"
}
```

- `nextCursor` is `undefined`/absent when there are no more pages.

**Errors:**

- `404` — no user with that `username`

---

#### `GET /api/v1/profiles/:username/posts`

**Auth:** Bearer required.

The profile "posts" tab: the user's own published content (post types `text`, `media`, `article`, `work`, `event`, and share-`job` cards) as home-feed cards, most-recent-first, cursor-paginated. This reuses the **exact same read model and card DTO as `GET /api/v1/feed/home`** (documented in the Stage 3 section) — including the `postType: "work"` variant that carries `workMeta` (skills / intents / `vouchCount` / `viewCount` / `myVouchedSkills`) and drops `like`/`myReaction`. Refer to the home-feed card shape for the full per-item structure; only the filtering differs.

**Filtering (how this differs from the home feed):**

- Scoped to a single author — only posts where `author_id` = the profile owner.
- **Community-scoped posts are excluded** (`community_id IS NULL`), so a visitor cannot enumerate which communities the user posts in. A work the user _shared_ into a community still appears here, because the work post itself is a personal post (the share is a separate row).
- The **same visibility predicate applies against the caller** (the viewer), not the profile owner: a non-connection sees only the owner's `everyone` posts; an accepted connection also sees `connections` posts; the owner viewing their own profile sees everything they authored. Blocked/muted/suspended rules still apply.

**Path params:** `username` (string)

**Query params:** `profilePostsQuerySchema`

- `limit`: integer 1–50, default 20
- `cursor`: opaque base64url string encoding `${createdAt-ISO}|${postId}` (keyset) — pass the previous page's `nextCursor` verbatim. Same cursor shape as the home feed.

**Response `200`:** `{ items: [...cards...], nextCursor?, isEmpty }` — identical envelope and card shapes to `GET /api/v1/feed/home`. `nextCursor` is absent when there are no more pages.

**Errors:**

- `400` — malformed/undecodable `cursor`
- `404` — no user with that `username`, or the user is soft-deleted

---

#### `PATCH /api/v1/profiles/me`

**Auth:** Bearer required.

Updates the caller's own basic profile fields. Emits a `profile.updated` domain event on success. All fields are optional/partial — omitted fields are left unchanged.

> **Known gap:** There is **no way to change the avatar after onboarding**. `updateProfileSchema` has no `avatarUrl` or `avatarMediaId` field at all, and `ProfileService.updateProfile` only ever writes `headline`, `pronouns`, `location`, `aboutMe`, `coverImageUrl`. The only avatar-setting path in the entire codebase is the one-time `PUT /onboarding/profile-base` call (and even that only works via raw `avatarUrl`, per the onboarding gap above). If product requires "edit avatar" as a Settings/Profile feature, it is **not implemented yet** — do not build a UI affordance for it against this endpoint.

**Request body:** `UpdateProfileDto`

```json
{
  "headline": "Product Manager @ Acme",
  "pronouns": "she/her",
  "location": "Bangalore, India",
  "aboutMe": "Building products people love.",
  "coverImageUrl": "https://cdn.hatch.app/covers/xyz.jpg"
}
```

Fields (all optional):

- `headline` (string, max 100)
- `pronouns` (string, max 50)
- `location` (string, max 100)
- `aboutMe` (string, max 1500)
- `coverImageUrl` (string URL) — note: cover image _can_ be set here, unlike the avatar

**Response `200`:** the updated `users` row (same shape as `user` in the profile-base response above).

**Errors:**

- `404` — user not found or soft-deleted
- `422` — field too long / invalid URL

---

#### `POST /api/v1/profiles/me/experiences`

**Auth:** Bearer required.

Adds one work-experience entry to the caller's profile. Emits an `experience.added` domain event. Max 50 experiences per user.

**Request body:** `UserExperienceDto`

```json
{
  "jobTitle": "Product Manager",
  "company": "Acme Robotics",
  "employmentType": "full_time",
  "startDate": "2022-01-01T00:00:00.000Z",
  "endDate": null,
  "isCurrent": true,
  "location": "Remote",
  "workMode": "remote",
  "description": "Owned the core platform roadmap."
}
```

Fields:

- `jobTitle` (string, required, 1-100 chars)
- `company` (string, optional, max 100)
- `employmentType` (optional enum: `full_time | part_time | contract | internship | freelance`)
- `startDate` / `endDate` (optional ISO8601 datetime strings; if both present, `endDate` must be >= `startDate` — 422 "endDate must be after startDate" otherwise)
- `isCurrent` (boolean, defaults to `false`)
- `location` (string, optional, max 100)
- `workMode` (optional enum: `onsite | hybrid | remote`)
- `description` (string, optional, max 1000)

**Response `201`/`200`:** the created `UserExperience` row (id, userId, and all submitted fields plus `createdAt`). _(Controller does not set an explicit `@HttpCode`, so Nest's default for `@Post` is `201`.)_

**Errors:**

- `400` — `Maximum of 50 experiences allowed`
- `422` — `endDate` before `startDate`, invalid enum values, string-length violations

---

#### `DELETE /api/v1/profiles/me/experiences/:id`

**Auth:** Bearer required.

Deletes an experience owned by the caller. Silently succeeds (no error) even if `id` doesn't exist or belongs to someone else — the delete is scoped by `{ id, userId }` and simply matches zero rows in that case.

**Path params:** `id` (UUID of the `UserExperience` row)

**Response `200`:** `{ "success": true }`

**Errors:** none specific (auth/validation only).

---

#### `POST /api/v1/profiles/me/educations`

**Auth:** Bearer required.

Adds one education entry. Max 20 educations per user.

**Request body:** `UserEducationDto`

```json
{
  "institution": "IIT Bombay",
  "degree": "B.Tech",
  "course": "Computer Science",
  "startDate": "2016-08-01T00:00:00.000Z",
  "endDate": "2020-05-01T00:00:00.000Z",
  "isCurrent": false,
  "description": "Focused on distributed systems."
}
```

Fields:

- `institution` (string, required, 1-100 chars)
- `degree`, `course` (strings, optional, max 100)
- `startDate` / `endDate` (optional ISO8601 datetime; same `endDate >= startDate` rule as experiences, 422 otherwise)
- `isCurrent` (boolean, default `false`)
- `description` (string, optional, max 1000)

**Response `201`:** the created `UserEducation` row.

**Errors:**

- `400` — `Maximum of 20 educations allowed`
- `422` — date-order / length / type violations

---

#### `DELETE /api/v1/profiles/me/educations/:id`

**Auth:** Bearer required.

Deletes an education owned by the caller (same silent-no-match semantics as experience delete).

**Path params:** `id` (UUID of the `UserEducation` row)
**Response `200`:** `{ "success": true }`

---

#### `POST /api/v1/profiles/me/skills`

**Auth:** Bearer required.

Adds a skill string to the caller's profile. Max 50 skills per user; duplicate skill names rejected.

**Request body:** `UserSkillDto`

```json
{ "skill": "Product Strategy" }
```

- `skill` (string, required, 1-50 chars)

**Response `201`:** the created `UserSkill` row: `{ "userId": "018f...", "skill": "Product Strategy" }`

**Errors:**

- `409` — `Skill already exists` (same `(userId, skill)` pair already present)
- `400` — `Maximum of 50 skills allowed`
- `422` — empty/too-long skill string

---

#### `DELETE /api/v1/profiles/me/skills/:skill`

**Auth:** Bearer required.

Removes a skill by exact name match (case-sensitive, since it's a plain string param, not normalized server-side). Silent no-op if not found.

**Path params:** `skill` (string, URL-encode if it contains spaces/special characters)
**Response `200`:** `{ "success": true }`

---

#### `POST /api/v1/profiles/me/social-links`

**Auth:** Bearer required.

Adds a social link. Max 10 links per user. Uniqueness is enforced both by a DB constraint on `(userId, platform)` (the primary key) and a separate unique constraint on `(platform, url)` — so you cannot add the same platform twice for a user, nor reuse the exact same `(platform, url)` pair that already exists elsewhere in the table.

**Request body:** `UserSocialLinkDto`

```json
{ "platform": "linkedin", "url": "https://linkedin.com/in/jordanlee" }
```

- `platform` (string, required, 1-50 chars — free text, not a fixed enum)
- `url` (string, required, valid URL)

**Response `201`:** the created `UserSocialLink` row: `{ "userId": "018f...", "platform": "linkedin", "url": "https://linkedin.com/in/jordanlee" }`

**Errors:**

- `409` — `Social link already exists for this platform or URL` (Postgres `P2002` unique-violation, on either the `(userId, platform)` primary key or the `(platform, url)` unique constraint)
- `400` — `Maximum of 10 social links allowed`
- `422` — invalid URL / empty platform

---

#### `DELETE /api/v1/profiles/me/social-links/:platform`

**Auth:** Bearer required.

Removes a social link by platform name (silent no-op if not found).

**Path params:** `platform` (string)
**Response `200`:** `{ "success": true }`

---

### Connections

Connections are modeled as a single `UserConnection` row per pair, keyed by an ordered `(userId, connectionId)` tuple where `userId` is whoever initiated the row (not necessarily the current "requester" semantically — see `requestedBy`), with a `state` of `pending | accepted | blocked`. A DB check constraint prevents self-connections (`chk_no_self_connect`) and a normalized-pair unique constraint prevents duplicate rows for the same pair in either direction.

State machine:

- **`pending`** — created by `POST /connections`. Only the _other_ party (not `requestedBy`) may `accept`. Either party can transition out via `PATCH .../:id` (`decline` by the non-requester, `withdraw` by the requester) which **deletes** the row entirely (no "declined" terminal state is persisted).
- **`accepted`** — reached via `accept`; increments `connectionCount` on both users. Removable via `DELETE /connections/:id` (decrements `connectionCount` on both).
- **`blocked`** — reached via the separate block endpoints (not via `PATCH .../:id`). Blocking an existing `accepted` connection decrements `connectionCount` first, then flips the row's `state` to `blocked` and sets `requestedBy` to the blocker. Blocking with no prior row creates a new `blocked` row directly.

Self-connect and duplicate requests are both rejected: `POST /connections` with `targetUserId === self` throws immediately, and if any row (pending/accepted/blocked) already exists between the two users, a `409` is thrown naming the existing state.

Blocking gates visibility/interaction in other modules (e.g., messaging refuses to start/send/forward DMs between a blocked pair) — those checks live outside this module; this doc only covers the connections endpoints themselves.

#### `POST /api/v1/connections`

**Auth:** Bearer required.

Creates a pending connection request from the caller to `targetUserId`. Emits `connection.requested`. Runs inside a `Serializable` transaction to defend against race conditions on the existence check.

**Request body:** `CreateConnectionDto`

```json
{ "targetUserId": "018f2a1e-...-uuid" }
```

**Response `201`:** the created `UserConnection` row:

```json
{
  "id": "018f...",
  "userId": "<caller>",
  "connectionId": "018f2a1e-...-uuid",
  "state": "pending",
  "requestedBy": "<caller>",
  "createdAt": "2026-07-11T10:00:00.000Z",
  "updatedAt": "2026-07-11T10:00:00.000Z"
}
```

**Errors:**

- `409` — `Cannot connect to yourself` (self-connect)
- `409` — `Connection already exists in state: <state>` (any existing row between the pair)
- `409` — `Connection request invalid or already exists` (DB-level race: unique violation / check-constraint violation / serialization failure)

---

#### `PATCH /api/v1/connections/:id`

**Auth:** Bearer required.

Transitions a pending connection: `accept`, `decline`, or `withdraw`.

**Path params:** `id` (UUID of the `UserConnection` row)
**Request body:** `UpdateConnectionDto`

```json
{ "action": "accept" }
```

- `action`: one of `"accept" | "decline" | "withdraw"`

Behavior:

- `accept` — requires `state === 'pending'` and caller must be the _non_-requester party (and must be one of the two users on the row). Sets `state: 'accepted'`, increments `connectionCount` on both users, emits `connection.accepted`.
- `decline` — caller must be the non-requester party (requester cannot decline their own request). Deletes the row.
- `withdraw` — caller must be the requester (`requestedBy === userId`). Deletes the row.

**Response `200`:**

```json
{ "success": true, "state": "accepted" }
```

or for decline/withdraw:

```json
{ "success": true, "state": "removed" }
```

**Errors:**

- `404` — connection `id` not found
- `400` — `Connection is not in pending state` (accepting a non-pending row)
- `403` — `Cannot accept your own request` / `Not authorized` (not a party to the connection) / `Only the requester can withdraw` / `Requester cannot decline`

---

#### `DELETE /api/v1/connections/:id`

**Auth:** Bearer required.

Removes an existing (typically `accepted`) connection. Decrements `connectionCount` on both users. Emits `connection.removed` (payload includes the _other_ party's id as `targetUserId`).

**Path params:** `id` (UUID)
**Response `200`:** `{ "success": true }`

**Errors:**

- `404` — connection not found
- `400` — `Cannot remove a blocked connection via this endpoint` (use the block/unblock endpoints instead)
- `403` — caller is not a party to the connection

---

#### `GET /api/v1/connections`

**Auth:** Bearer required.

Lists the caller's connections, cursor-paginated (page size 20, newest first). By default excludes `blocked` rows.

**Query params:** `ListConnectionsDto`

- `state` (optional enum: `pending | accepted | blocked`) — filter to one state. **Note:** when filtering `state=blocked`, results are further restricted to rows where `requestedBy === caller` (i.e., you only ever see blocks _you_ placed, never that you were blocked by someone — the blocked party isn't shown they were blocked).
- `cursor` (optional UUID) — a `UserConnection.id` to page from

**Response `200`:**

```json
{
  "connections": [
    {
      "id": "018f...",
      "userId": "018f...",
      "connectionId": "018f...",
      "state": "accepted",
      "requestedBy": "018f...",
      "createdAt": "2026-07-01T00:00:00.000Z",
      "updatedAt": "2026-07-02T00:00:00.000Z"
    }
  ],
  "nextCursor": "018f...-or-undefined"
}
```

Note: the row doesn't tell you which side is "you" vs "the other person" — compare `userId`/`connectionId` against your own principal id to determine the other party.

**Errors:** `422` — invalid `state` enum value or non-UUID `cursor`.

---

#### `POST /api/v1/users/:id/block`

**Auth:** Bearer required.

Blocks the target user (see state machine above for accepted→blocked transition and count adjustment). Emits `user.blocked`.

**Path params:** `id` (target user's UUID)
**Response `200`:** `{ "success": true, "state": "blocked" }`

**Errors:**

- `409` — `Cannot block yourself`

---

#### `DELETE /api/v1/users/:id/block`

**Auth:** Bearer required.

Unblocks a user. Only the party who _placed_ the block can remove it (`requestedBy` must equal the caller) — the blocked party cannot unilaterally unblock themselves. Fully deletes the `UserConnection` row (so a fresh connection request can be made afterward).

**Path params:** `id` (target user's UUID)
**Response `200`:** `{ "success": true }`

**Errors:**

- `404` — `Block record not found or not created by you` (no blocked row exists between the pair, or it exists but the caller wasn't the one who created it)

---

### Settings

#### `GET /api/v1/settings/notifications`

**Auth:** Bearer required.

Returns the caller's notification preferences, lazily creating a default row (all toggles `true`) on first access.

**Response `200`:**

```json
{
  "userId": "018f...",
  "allEnabled": true,
  "newFollowers": true,
  "newConnections": true,
  "mentions": true,
  "messages": true,
  "events": true
}
```

---

#### `PUT /api/v1/settings/notifications`

**Auth:** Bearer required.

Upserts notification toggle preferences (partial update — omitted fields keep their existing/default value on create, and are left untouched on update since the service spreads only the submitted fields).

**Request body:** `UpdateNotificationSettingsDto`

```json
{
  "allEnabled": true,
  "newFollowers": false,
  "newConnections": true,
  "mentions": true,
  "messages": true,
  "events": false
}
```

All fields optional booleans: `allEnabled`, `newFollowers`, `newConnections`, `mentions`, `messages`, `events`.

**Response `200`:** the updated `UserNotificationSettings` row (same shape as GET above).

**Errors:** `422` — non-boolean values.

---

#### `PUT /api/v1/settings/interests`

**Auth:** Bearer required.

Adds topics to the caller's interest set (`UserTopic` rows, `skipDuplicates: true` — this is additive, **not** a full replace; it does not remove topics missing from the payload).

**Request body:** `UpdateInterestsDto`

```json
{ "topics": ["product-management", "ai"] }
```

- `topics`: array of strings, **min length 1** (required, unlike onboarding's 3-minimum)

**Response `200`:** `{ "success": true }`

**Errors:** `422` — empty `topics` array.

---

#### `DELETE /api/v1/settings/interests/:topicName`

**Auth:** Bearer required.

Removes a single interest topic by exact name. Silent no-op if not present.

**Path params:** `topicName` (string, URL-encode special characters)
**Response `200`:** `{ "success": true }`

---

#### `POST /api/v1/settings/account/export`

**Auth:** Bearer required.

Enqueues an async data-export job (currently piggy-backs on the `ACTIVITY_LOG` BullMQ queue as a placeholder — the job payload is just `{ userId }`). No file/download URL is returned synchronously; presumably a notification or email follows once the job completes, but that delivery mechanism is not implemented in this service method.

**Response `200`:**

```json
{ "success": true, "message": "Export job enqueued. You will be notified when it is ready." }
```

---

#### `POST /api/v1/settings/account/delete`

**Auth:** Bearer required.

Requests account deletion. **Important behavioral detail:** this immediately sets `accountStatus: 'pending_deletion'` **and** `deletedAt` to the current timestamp (both happen synchronously in this call, not after a grace period). Because `deletedAt` is set right away:

- The global `ClerkAuthGuard` will **reject all subsequent requests with `401`** for this user (any route not decorated `@AllowPendingDeletion()`), effectively locking the account out immediately after this call — not after 30 days.
- The user's own profile becomes unreachable via `GET /profiles/:username` immediately, since that lookup filters `deletedAt: null`.
- The response message says "Account scheduled for deletion in 30 days," but **no actual delayed purge job is scheduled** in the current implementation (there's a code comment noting this is a TODO: `// In a full implementation, you'd use DelayedJobHelper to schedule the 30-day purge`). Treat the "30 days" figure as aspirational copy only, not an enforced mechanic — data is not automatically hard-deleted after any interval today.

The only way back is the cancel endpoint below, which is exempt from the login block.

**Response `200`:**

```json
{ "success": true, "message": "Account scheduled for deletion in 30 days." }
```

---

#### `POST /api/v1/settings/account/delete/cancel`

**Auth:** Bearer required, but decorated `@AllowPendingDeletion()` — this is the **one route reachable while `accountStatus === 'pending_deletion'`**, since `ClerkAuthGuard` special-cases it to not 401-block. Every other route (including all other Settings/Profile/Connections endpoints) will 401 for a `pending_deletion` account.

Reverses the deletion request: sets `accountStatus: 'active'` and clears `deletedAt` back to `null`.

**Response `200`:**

```json
{ "success": true, "message": "Account deletion cancelled." }
```

**Errors:** none beyond standard auth (note: if the account is _not_ currently `pending_deletion`, this still runs and simply re-confirms `active`/`null` — no guard against calling it unnecessarily).
