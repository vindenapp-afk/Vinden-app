## Stage 8 — Company & Recruiter Panel

All routes below live in `src/modules/company/company.controller.ts`, which declares **three** controllers: `@Controller('companies')`, `@Controller('applications')`, `@Controller('interviews')`. All are behind the global `ClerkAuthGuard` (401 if missing/invalid token) and `OnboardingGuard` (403 if the caller is `pending_onboarding`) — no route in this file is `@Public()`.

### Recruitment isolation (read this before building any recruiter UI)

Every job-management and member-management endpoint asserts the caller's row in `company_members` for **that specific `:id` in the URL** — never a global "is a recruiter somewhere" flag. There are exactly two gates, both implemented in `src/lib/company-access/company-access.ts`:

- **`assertRecruiter`** — role must be `admin` or `moderator`. Else `403 not_company_recruiter`. Used by: list/add is admin-only (see below), members list, company interviews list, all job-panel routes (create/update/status/delete/share/summary/applicants), and all of the `applications`/`interviews` controllers (which resolve the owning company internally from the application/interview row, then apply the same check).
- **`assertAdmin`** — role must be `admin`. Else `403 not_company_admin`. Used by: `PATCH /companies/:id`, `DELETE /companies/:id`, add/update/remove member.

Being a member of Company A grants **zero** access to Company B's jobs, applicants, members, or interviews — every recruiter route re-derives the company from the path/body and re-checks membership per request. There is no cross-company recruiter role. Frontend implication: hide/disable all "Job Panel", "Team", "Applicants", "Interviews (admin)" UI for a company unless `GET /companies/:id` (or `/members`) shows the viewer's `role` as `admin` or `moderator` for that exact company; a user can simultaneously be `admin` at one company and have no relationship at another.

Members are managed by admins only — there is no self-service join/invite/accept flow in V1; `POST /companies/:id/members` requires an existing platform `userId` and is admin-gated.

The last remaining `admin` of a company can never be demoted or removed (`422 last_admin`) — a company can never be left unrecruitable.

---

### Company Profile

#### `GET /api/v1/companies/mine`

**Auth:** Bearer required (any authenticated, onboarded user).

Returns the companies where the caller has the `admin` role (i.e. "my companies" for the recruiter panel switcher). Not paginated.

**Response `200`:**

```json
{
  "items": [
    {
      "id": "018f2c9a-...-uuid",
      "name": "Acme Robotics",
      "tagline": "Building the future of warehouse automation",
      "description": "We make autonomous forklifts.",
      "logoUrl": "https://cdn.hatch.app/media/abc.png",
      "bannerUrl": "https://cdn.hatch.app/media/def.png",
      "industryTags": ["robotics", "logistics"],
      "followerCount": 128,
      "memberCount": 6
    }
  ]
}
```

**Errors:** none beyond global auth.

---

#### `POST /api/v1/companies`

**Auth:** Bearer required.

Creates a company. The creator is inserted into `company_members` as `admin` (title `"Founder"`) in the same transaction. Company name must be unique (case-insensitive) among live (non-deleted) companies. Emits `company.created`.

**Request body:** `createCompanySchema`

```json
{
  "name": "Acme Robotics",
  "logoMediaId": "018f2c9a-0000-7000-8000-000000000001",
  "bannerMediaId": "018f2c9a-0000-7000-8000-000000000002",
  "tagline": "Building the future of warehouse automation",
  "description": "We make autonomous forklifts.",
  "industryTags": ["robotics", "logistics"],
  "size": "s10_20",
  "companyType": "startup",
  "websiteUrl": "https://acme.example",
  "investmentStage": "series_a",
  "locations": ["Bengaluru, India", "Remote"],
  "socialLinks": [{ "platform": "linkedin", "url": "https://linkedin.com/company/acme" }],
  "benefits": ["Health insurance", "Remote-first"],
  "cultureMediaIds": ["018f2c9a-0000-7000-8000-000000000003"]
}
```

Field notes:

- Only `name` is required (1–100 chars). Everything else is optional at create time.
- `size` enum: `only_me | s1_5 | s5_10 | s10_20 | s20_50 | s50_plus`.
- `companyType` enum: `startup | smb | enterprise | education | non_profit`.
- `investmentStage` enum: `seed | series_a | series_b | growth | ipo | acquired`.
- `socialLinks[].platform` enum: `linkedin | x | instagram | github` — no duplicate platforms in one array.
- `logoMediaId`/`bannerMediaId`/`cultureMediaIds` must reference media the caller owns, of the matching kind (`company_logo`, `company_banner`, or one of `company_logo|company_banner|post_media|cover_image` for culture media), with `status: 'ready'` — else `422`.
- Limits: `industryTags` ≤10, `locations` ≤10, `benefits` ≤15, `cultureMediaIds` ≤10.

**Response `201`:** same shape as `GET /companies/:id` (see below) — the full header, freshly created.

**Errors:**

- `422 media_not_found` / `422 media_wrong_kind` / `422 media_not_ready` — bad logo/banner/culture media reference.
- `422 duplicate_culture_media` — repeated media id in `cultureMediaIds`.
- `409 company_name_taken` — name collides case-insensitively with a live company.

---

#### `GET /api/v1/companies/:id`

**Auth:** Bearer required (any authenticated user — public profile header).

Company header/hero for the profile page. Includes the viewer's follow state, role (if a member), and a mutual-connections preview (up to 3, drawn from company members the viewer is connected to).

**Path params:** `id` — company UUID.

**Response `200`:**

```json
{
  "id": "018f2c9a-...-uuid",
  "name": "Acme Robotics",
  "tagline": "Building the future of warehouse automation",
  "description": "We make autonomous forklifts.",
  "logoUrl": "https://cdn.hatch.app/media/abc.png",
  "bannerUrl": "https://cdn.hatch.app/media/def.png",
  "industryTags": ["robotics", "logistics"],
  "locations": ["Bengaluru, India", "Remote"],
  "employeeCount": 6,
  "followerCount": 128,
  "isVerified": false,
  "viewer": { "isFollowing": true, "role": "admin" },
  "mutualConnections": {
    "count": 2,
    "preview": [{ "userId": "018f...-uuid", "name": "Priya Sharma", "avatarUrl": "https://cdn..." }]
  }
}
```

Notes: `isVerified` is always `false` in V1 (no verification workflow exists yet). `viewer.role` is `null` if the caller isn't a company member.

**Errors:**

- `404 company_not_found` — deleted or nonexistent.

---

#### `PATCH /api/v1/companies/:id`

**Auth:** required role — company **admin** (`assertAdmin`).

Full-replace update. Every field is optional, but at least one must be present. Any provided child-collection array (`locations`, `socialLinks`, `benefits`, `cultureMediaIds`) fully replaces the existing set (delete-then-insert) rather than merging. Emits `company.updated` with `changedFields`.

**Path params:** `id` — company UUID.

**Request body:** `updateCompanySchema` — same field set as create minus `name` requirement, e.g.:

```json
{ "tagline": "New tagline", "locations": ["Remote"], "benefits": [] }
```

**Response `200`:** same shape as `GET /companies/:id`, refreshed.

**Errors:**

- `403 not_company_admin` — caller isn't an admin of this company.
- `404 company_not_found`
- `422 empty_update` — body has zero keys.
- `422 media_not_found` / `422 media_wrong_kind` / `422 media_not_ready` / `422 duplicate_culture_media`
- `409 company_name_taken`

---

#### `DELETE /api/v1/companies/:id`

**Auth:** required role — company **admin**.

Soft-deletes the company (`deleted_at` set). Emits `company.deleted`.

**Path params:** `id` — company UUID.

**Response `200`:**

```json
{ "success": true }
```

**Errors:**

- `403 not_company_admin`
- `404 company_not_found`

---

### Follow & Report

#### `POST /api/v1/companies/:id/follow`

**Auth:** Bearer required.

Toggles the caller's follow state on the company (no request-body field actually branches behavior — it's a pure toggle based on current DB state) and adjusts the denormalized `followerCount`. Emits `company.followed` only on a fresh follow (not on unfollow).

**Path params:** `id` — company UUID.

**Request body:** `followSchema` (accepted but not used to decide follow/unfollow — the endpoint toggles):

```json
{ "following": true }
```

**Response `200`:**

```json
{ "following": true }
```

or `{ "following": false }` after unfollowing.

**Errors:**

- `404 company_not_found`

---

#### `POST /api/v1/companies/:id/report`

**Auth:** Bearer required.

Files a report against the company. Idempotent per reporter — a second report from the same user returns a warning instead of creating a duplicate. Emits `company.reported` only when a new report row was created.

**Path params:** `id` — company UUID.

**Request body:** `reportCompanySchema`

```json
{ "reason": "Fraudulent job postings", "detail": "Optional extra context, up to 1000 chars" }
```

**Response `200`:**

```json
{ "success": true }
```

or, on repeat report:

```json
{ "success": true, "warning": "Already reported" }
```

**Errors:**

- `404 company_not_found`

---

### Team & People

#### `GET /api/v1/companies/:id/people`

**Auth:** Bearer required (public People tab — no recruiter role needed).

Full team roster plus a "people you may know" subset (V1 definition: team members the viewer is already connected to). Cursor-paginated over `company_members`.

**Path params:** `id` — company UUID.
**Query params:** `listQuerySchema` — `cursor?` (opaque base64url), `limit?` (1–50, default 20).

**Response `200`:**

```json
{
  "teamMembers": [
    {
      "userId": "018f...-uuid",
      "name": "Priya Sharma",
      "avatarUrl": "https://cdn...",
      "headline": "Senior Backend Engineer",
      "location": "Bengaluru, India",
      "connectionCount": 340,
      "title": "Engineer",
      "role": "member",
      "viewer": { "isConnected": true, "hasPendingRequest": false, "isSelf": false }
    }
  ],
  "peopleYouMayKnow": [/* subset of teamMembers where viewer.isConnected === true */],
  "nextCursor": "eyJ0cyI6Ii4uLiJ9"
}
```

**Errors:**

- `404 company_not_found`

---

#### `GET /api/v1/companies/:id/overview`

**Auth:** Bearer required.

Public profile "Overview" tab — content rails filtered to this company (highlights/posts/blogs, each capped at 10) plus upcoming company events. `communities` is always `[]` in V1 — no company↔community association exists yet.

**Path params:** `id` — company UUID.

**Response `200`:**

```json
{
  "highlights": [
    {
      "postId": "...",
      "postType": "highlight",
      "contentText": "...",
      "createdAt": "2026-07-01T10:00:00.000Z",
      "job": null
    }
  ],
  "posts": [
    {
      "postId": "...",
      "postType": "post",
      "contentText": "...",
      "createdAt": "2026-07-01T10:00:00.000Z",
      "job": {
        "jobId": "...",
        "roleTitle": "Backend Engineer",
        "status": "active",
        "available": true
      }
    }
  ],
  "blogs": [],
  "events": [],
  "communities": []
}
```

Notes: when a post is a shared job card (`post.job` non-null) and the underlying job was later closed or deleted, `job.available` flips to `false` so the client can render a "no longer available" state without a second lookup.

**Errors:**

- `404 company_not_found`

---

#### `GET /api/v1/companies/:id/about`

**Auth:** Bearer required.

Public profile "About" tab — round-trips the same fields captured on the create/update form.

**Path params:** `id` — company UUID.

**Response `200`:**

```json
{
  "description": "We make autonomous forklifts.",
  "industryTags": ["robotics", "logistics"],
  "locations": ["Bengaluru, India", "Remote"],
  "size": "s10_20",
  "companyType": "startup",
  "investmentStage": "series_a",
  "websiteUrl": "https://acme.example",
  "socialLinks": [{ "platform": "linkedin", "url": "https://linkedin.com/company/acme" }],
  "benefits": ["Health insurance", "Remote-first"],
  "cultureMedia": [{ "mediaId": "018f...-uuid", "url": "https://cdn.hatch.app/media/xyz.jpg" }],
  "followerCount": 128,
  "memberCount": 6
}
```

**Errors:**

- `404 company_not_found`

---

#### `GET /api/v1/companies/:id/members`

**Auth:** required role — company **admin or moderator** (`assertRecruiter`).

Admin-panel member roster (distinct from the public People tab — this is recruiter-gated and returns the same underlying rows with roster framing). Cursor-paginated.

**Path params:** `id` — company UUID.
**Query params:** `listQuerySchema` — `cursor?`, `limit?` (default 20, max 50).

**Response `200`:**

```json
{
  "items": [
    {
      "userId": "018f...-uuid",
      "role": "moderator",
      "title": "Talent Partner",
      "name": "Priya Sharma",
      "avatarUrl": "https://cdn...",
      "headline": "Senior Backend Engineer"
    }
  ],
  "nextCursor": "eyJ0cyI6Ii4uLiJ9"
}
```

**Errors:**

- `403 not_company_recruiter` — caller is not admin/moderator of this company.
- `404 company_not_found`

---

#### `POST /api/v1/companies/:id/members`

**Auth:** required role — company **admin** (`assertAdmin`).

Adds an existing platform user as a company member. No invite/accept flow — this directly creates the membership row. `userId` must reference a live (non-deleted) user.

**Path params:** `id` — company UUID.

**Request body:** `addMemberSchema`

```json
{ "userId": "018f...-uuid", "role": "moderator", "title": "Talent Partner" }
```

`role` enum: `admin | moderator | member`, defaults to `member` if omitted.

**Response `201`:**

```json
{ "success": true }
```

**Errors:**

- `403 not_company_admin`
- `404 company_not_found`
- `422 user_not_found` — `userId` doesn't reference a live user.
- `409 already_member` — user is already a member of this company.

---

#### `PATCH /api/v1/companies/:id/members/:userId`

**Auth:** required role — company **admin**.

Changes a member's role and/or display title. Blocks demoting the company's last remaining `admin` to any other role.

**Path params:** `id` — company UUID. `userId` — target member's user UUID.

**Request body:** `updateMemberSchema` (at least one field required)

```json
{ "role": "admin" }
```

or

```json
{ "title": "Head of Talent" }
```

`title` accepts `null` to clear it.

**Response `200`:**

```json
{ "success": true }
```

**Errors:**

- `403 not_company_admin`
- `404 company_not_found`
- `404 member_not_found` — `userId` is not a member of this company.
- `422 empty_update`
- `422 last_admin` — attempting to demote the sole remaining admin.

---

#### `DELETE /api/v1/companies/:id/members/:userId`

**Auth:** required role — company **admin**.

Removes a member. Blocks removing the company's last remaining `admin`.

**Path params:** `id` — company UUID. `userId` — target member's user UUID.

**Response `200`:**

```json
{ "success": true }
```

**Errors:**

- `403 not_company_admin`
- `404 company_not_found`
- `404 member_not_found`
- `422 last_admin` — attempting to remove the sole remaining admin.

---

### Job Panel (create/manage/share jobs)

> `POST /companies/:id/jobs` is the **only** way to create a job — there is no other job-creation route anywhere in the API. `companyId` comes from the path, not the body.

#### `POST /api/v1/companies/:id/jobs`

**Auth:** required role — company **admin or moderator**.

Creates a job for this company. `status` defaults to `draft`; passing `status: "active"` publishes immediately (sets `postedAt`, emits `job.published`). The `hiringContactId` **must be an existing member of this company** (checked before the create) — else `422`.

**Path params:** `id` — company UUID.

**Request body:** `createJobBodySchema`

```json
{
  "roleTitle": "Backend Engineer",
  "employmentType": "full_time",
  "workMode": "hybrid",
  "salaryMin": 1800000,
  "salaryMax": 2600000,
  "salaryCurrency": "INR",
  "salaryPeriod": "yearly",
  "visaSponsorship": false,
  "description": "We're looking for a backend engineer to...",
  "urgency": "hiring_urgently",
  "hiringContactId": "018f...-uuid",
  "skills": ["node.js", "postgresql", "typescript"],
  "locations": ["Bengaluru, India"],
  "status": "draft"
}
```

Field notes:

- Required: `roleTitle` (1–120 chars), `employmentType`, `workMode`, `hiringContactId`, `skills` (1–20 items).
- `employmentType` enum: `full_time | part_time | contract | internship | freelance | co_founder`.
- `workMode` enum: `onsite | hybrid | remote`.
- `salaryPeriod` enum: `yearly | monthly | hourly` (default `yearly`); `salaryCurrency` defaults `"INR"` (3-letter code, uppercased).
- `salaryMin`/`salaryMax`: both optional; if both present, `salaryMin` must be ≤ `salaryMax`; negative values rejected. Omitting both means "salary not disclosed".
- `urgency` enum: `none | hiring_urgently` (default `none`).
- `status` enum for create: `draft | active` only (default `draft`) — you cannot create directly into `paused`/`closed`.
- `locations` ≤5 items; `skills` ≤20 items (deduped, lower-cased server-side).

**Response `201`:**

```json
{ "id": "018f...-uuid", "status": "draft" }
```

**Errors:**

- `403 not_company_recruiter`
- `404 company_not_found`
- `422 hiring_contact_not_member` — `hiringContactId` is not a member of this company.
- `422` validation errors for salary range / field limits (Zod).

---

#### `GET /api/v1/companies/:id/jobs/panel`

**Auth:** required role — company **admin or moderator**.

Recruiter admin panel job list — includes draft/paused/closed jobs (unlike the public Jobs tab). Each item carries a live applicant count and hiring-contact card.

**Path params:** `id` — company UUID.
**Query params:** `panelListSchema` — `tab?` (`all|active|draft|closed|paused`, default `all`), `window?` (`7|30|90|all`, default `all`, filters by job `createdAt`), `cursor?`, `limit?` (default 20, max 50).

**Response `200`:**

```json
{
  "items": [
    {
      "jobId": "018f...-uuid",
      "roleTitle": "Backend Engineer",
      "status": "active",
      "urgency": "hiring_urgently",
      "applicantCount": 14,
      "postedAt": "2026-07-01T09:00:00.000Z",
      "createdAt": "2026-06-30T18:00:00.000Z",
      "hiringContact": {
        "userId": "018f...-uuid",
        "name": "Priya Sharma",
        "avatarUrl": "https://cdn..."
      }
    }
  ],
  "nextCursor": "eyJ0cyI6Ii4uLiJ9"
}
```

**Errors:**

- `403 not_company_recruiter`
- `404 company_not_found`

---

#### `GET /api/v1/companies/:id/jobs`

**Auth:** Bearer required (public Jobs tab — no recruiter role needed).

**Important routing note:** this literal path is declared _after_ `jobs/panel` in the controller so Express matches the literal segment first; functionally this route only ever returns **active** jobs for the company (draft/paused/closed jobs never appear here — use the panel route for those).

**Path params:** `id` — company UUID.
**Query params:** `listQuerySchema` — `cursor?`, `limit?` (default 20, max 50).

**Response `200`:**

```json
{
  "items": [
    {
      "jobId": "018f...-uuid",
      "roleTitle": "Backend Engineer",
      "company": {
        "id": "018f...-uuid",
        "name": "Acme Robotics",
        "logoUrl": "https://cdn...",
        "tagline": "...",
        "industryTags": ["robotics"]
      },
      "workMode": "hybrid",
      "employmentType": "full_time",
      "locations": ["Bengaluru, India"],
      "salary": { "min": 1800000, "max": 2600000 },
      "salaryCurrency": "INR",
      "salaryPeriod": "yearly",
      "urgency": "hiring_urgently",
      "postedAt": "2026-07-01T09:00:00.000Z",
      "status": "active",
      "removed": false,
      "signals": { "recruiterActive": true, "hiringUrgently": true, "screeningStarted": true },
      "viewer": { "isSaved": false, "hasApplied": false, "matchedKeywords": [] }
    }
  ],
  "nextCursor": "eyJ0cyI6Ii4uLiJ9"
}
```

**Errors:**

- `404 company_not_found`

---

#### `GET /api/v1/companies/:id/jobs/:jobId/summary`

**Auth:** required role — company **admin or moderator**.

Admin job-detail header: job meta, per-status applicant counts, and a preview of the top 3 ranked applicants.

**Path params:** `id` — company UUID. `jobId` — job UUID (must belong to `:id`, else `404`).

**Response `200`:**

```json
{
  "job": {
    "jobId": "018f...-uuid",
    "roleTitle": "Backend Engineer",
    "status": "active",
    "urgency": "hiring_urgently",
    "postedAt": "2026-07-01T09:00:00.000Z",
    "createdAt": "2026-06-30T18:00:00.000Z"
  },
  "counts": {
    "total": 14,
    "applied": 6,
    "under_review": 3,
    "shortlisted": 2,
    "interview": 2,
    "offered": 1,
    "rejected": 0
  },
  "applicants": [
    {
      "applicationId": "018f...-uuid",
      "status": "shortlisted",
      "matchScore": 87,
      "appliedAt": "2026-07-02T08:00:00.000Z",
      "profile": {
        "userId": "018f...-uuid",
        "name": "Rahul Verma",
        "avatarUrl": "https://cdn...",
        "headline": "Backend Engineer",
        "currentRole": "Backend Engineer · Foo Inc"
      }
    }
  ]
}
```

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found` — job doesn't exist, is deleted, or belongs to a different company.

---

### Applicants & ATS Ranking

#### `GET /api/v1/companies/:id/jobs/:jobId/applicants`

**Auth:** required role — company **admin or moderator**.

Returns the applicant list for a job, **ranked by ATS `match_score` descending** (ties broken by `appliedAt` descending, then `applicationId` descending). Applicants with no score yet (`matchScore: null`, not-yet-scored by the async ATS worker) sort **last**. The response includes both the overall score (`matchScore`) at the list level and, on the single-application detail endpoint, the full score breakdown.

**Path params:** `id` — company UUID. `jobId` — job UUID (must belong to `:id`).
**Query params:** `applicantListSchema`:

- `status?` enum `all | new | applied | under_review | shortlisted | interview | offered | rejected` (default `all`) — `new` is an alias for `applied` server-side.
- `cursor?`, `limit?` (1–50, default 20).

**Response `200`:**

```json
{
  "items": [
    {
      "applicationId": "018f...-uuid",
      "status": "shortlisted",
      "matchScore": 87,
      "appliedAt": "2026-07-02T08:00:00.000Z",
      "profile": {
        "userId": "018f...-uuid",
        "name": "Rahul Verma",
        "avatarUrl": "https://cdn...",
        "headline": "Backend Engineer",
        "currentRole": "Backend Engineer · Foo Inc"
      }
    },
    {
      "applicationId": "018f...-uuid-2",
      "status": "applied",
      "matchScore": null,
      "appliedAt": "2026-07-03T08:00:00.000Z",
      "profile": null
    }
  ],
  "nextCursor": "eyJlZmYiOiI4NyJ9"
}
```

Note: `profile: null` means the applicant's account has been deleted — render "Profile unavailable" rather than erroring.

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found`

---

#### `GET /api/v1/applications/:id`

**Auth:** required role — company **admin or moderator** of the company that owns this application's job (resolved server-side from `application → job → companyId`, then `assertRecruiter` against that company).

Full applicant detail: public profile snapshot, résumé (time-limited presigned URL, never CDN — résumés are private), cover letter, and the full ATS score breakdown, plus this application's scheduled interviews.

**Path params:** `id` — application UUID.

**Response `200`:**

```json
{
  "applicationId": "018f...-uuid",
  "status": "shortlisted",
  "appliedAt": "2026-07-02T08:00:00.000Z",
  "job": { "jobId": "018f...-uuid", "roleTitle": "Backend Engineer", "companyId": "018f...-uuid" },
  "profile": {
    "id": "018f...-uuid",
    "firstName": "Rahul",
    "lastName": "Verma",
    "headline": "Backend Engineer",
    "location": "Bengaluru, India",
    "aboutMe": "...",
    "avatarUrl": "https://cdn...",
    "connectionCount": 210,
    "experiences": [
      {
        "jobTitle": "Backend Engineer",
        "company": "Foo Inc",
        "employmentType": "full_time",
        "startDate": "2023-01-01T00:00:00.000Z",
        "endDate": null,
        "isCurrent": true
      }
    ],
    "educations": [
      {
        "institution": "IIT Bombay",
        "degree": "B.Tech",
        "course": "CSE",
        "startDate": "2015-08-01T00:00:00.000Z",
        "endDate": "2019-05-01T00:00:00.000Z"
      }
    ],
    "skills": [{ "skill": "node.js" }],
    "socialLinks": [{ "platform": "github", "url": "https://github.com/rahul" }]
  },
  "resumeUrl": "https://s3.hatch.app/resumes/....pdf?X-Amz-...",
  "coverLetter": "I'm excited to apply because...",
  "scores": {
    "overall": 87,
    "skill": 90,
    "portfolio": 80,
    "experienceLevel": 85,
    "profileCompleteness": 95
  },
  "interviews": [
    {
      "id": "018f...-uuid",
      "applicationId": "018f...-uuid",
      "scheduledAt": "2026-07-10T10:00:00.000Z",
      "durationMinutes": 45,
      "mode": "online",
      "locationOrLink": "https://meet.example/abc",
      "assignedTo": "018f...-uuid",
      "status": "scheduled",
      "notes": null,
      "createdBy": "018f...-uuid",
      "createdAt": "2026-07-05T10:00:00.000Z",
      "updatedAt": "2026-07-05T10:00:00.000Z"
    }
  ]
}
```

Notes: `profile` is `null` when the applicant's account was deleted ("Profile unavailable"). `resumeUrl` is `null` when the résumé media was purged ("Resume not uploaded"). `resumeUrl` is a 5-minute presigned S3 GET URL, not cacheable long-term.

**Errors:**

- `403 not_company_recruiter`
- `404 application_not_found`

---

### Application Status Pipeline

#### `PATCH /api/v1/applications/:id/status`

**Auth:** required role — company **admin or moderator** of the owning company.

Advances an application through the ATS pipeline. Emits `application.status_changed` (notifies the applicant) on any real transition; a no-op (`to` equals current status) is treated as idempotent success and emits nothing.

**Legal-transition graph** (enforced in `src/modules/jobs/jobs.service.ts::assertLegalTransition`):

- Pipeline rank order: `applied`(0) → `under_review`(1) → `shortlisted`(2) → `interview`(3) → `offered`(4). `rejected` has no rank.
- **Forward-only**, any number of steps may be skipped: e.g. `applied → shortlisted`, `applied → interview`, `under_review → offered` are all legal since the target rank is strictly greater than the current rank.
- **Backward moves are always illegal** (`409 illegal_transition`), e.g. `shortlisted → applied`, `interview → under_review`.
- **`rejected` is reachable from any non-terminal status** (`applied`, `under_review`, `shortlisted`, `interview`) regardless of rank.
- **`offered` and `rejected` are terminal** — once an application is in either state, _any_ further status-change request (including another `rejected`) is rejected with `409 illegal_transition`.
- Setting the same status the application is already in returns `200` with `changed: false` (idempotent no-op), not an error.
- Note the request schema itself (`applicationStatusSchema`) only allows `to` ∈ `under_review | shortlisted | interview | offered | rejected` — you can never target `applied` at all, even as a 422 (it's excluded from the enum, not just blocked by the state machine).
- Scheduling an interview (`POST /applications/:id/interviews`) auto-advances the application to `interview` if it is currently below that rank — this happens as a side effect of that endpoint, not this one.

**Path params:** `id` — application UUID.

**Request body:** `applicationStatusSchema`

```json
{ "to": "shortlisted" }
```

**Response `200`:**

```json
{ "id": "018f...-uuid", "status": "shortlisted", "changed": true }
```

**Errors:**

- `403 not_company_recruiter`
- `404 application_not_found`
- `409 illegal_transition` — backward move, or move attempted from a terminal (`offered`/`rejected`) status.
- `422` — `to` not in the allowed enum (Zod).

---

### Interviews

#### `GET /api/v1/companies/:id/interviews`

**Auth:** required role — company **admin or moderator**.

Company-wide interview list (across all jobs at the company), tab-filtered.

**Path params:** `id` — company UUID.
**Query params:** `interviewListSchema` — `tab?` (`upcoming|completed|cancelled`, default `upcoming`; `upcoming` maps to DB status `scheduled`, and the list is ordered ascending by `scheduledAt` for that tab only — `completed`/`cancelled` sort descending), `cursor?`, `limit?` (default 20, max 50).

**Response `200`:**

```json
{
  "items": [
    {
      "interviewId": "018f...-uuid",
      "applicationId": "018f...-uuid",
      "scheduledAt": "2026-07-10T10:00:00.000Z",
      "durationMinutes": 45,
      "mode": "online",
      "status": "scheduled",
      "assignedTo": "018f...-uuid",
      "roleTitle": "Backend Engineer",
      "candidate": {
        "userId": "018f...-uuid",
        "name": "Rahul Verma",
        "headline": "Backend Engineer",
        "connectionCount": 210
      }
    }
  ],
  "nextCursor": "eyJ0cyI6Ii4uLiJ9"
}
```

**Errors:**

- `403 not_company_recruiter`
- `404 company_not_found`

---

#### `GET /api/v1/applications/:id/interviews`

**Auth:** required role — company **admin or moderator** of the owning company.

All interviews scheduled for one application, oldest first. Not paginated (interview counts per application are small).

**Path params:** `id` — application UUID.

**Response `200`:**

```json
[
  {
    "id": "018f...-uuid",
    "applicationId": "018f...-uuid",
    "scheduledAt": "2026-07-10T10:00:00.000Z",
    "durationMinutes": 45,
    "mode": "online",
    "locationOrLink": "https://meet.example/abc",
    "assignedTo": "018f...-uuid",
    "status": "scheduled",
    "notes": null,
    "createdBy": "018f...-uuid",
    "createdAt": "2026-07-05T10:00:00.000Z",
    "updatedAt": "2026-07-05T10:00:00.000Z"
  }
]
```

**Errors:**

- `403 not_company_recruiter`
- `404 application_not_found`

---

#### `POST /api/v1/applications/:id/interviews`

**Auth:** required role — company **admin or moderator** of the owning company.

Schedules a new interview for an application. **Side effects:**

- Blocks scheduling if the application is already terminal (`offered`/`rejected`) — `409 application_terminal`.
- **Auto-advances** the application's status to `interview` if it's currently ranked below `interview` (i.e. `applied`, `under_review`, or `shortlisted`) — this emits `application.status_changed` (from the prior status to `interview`) in the same request. If the application is already at `interview` or `offered`-adjacent ranks ≥3, no status event fires.
- Always emits `interview.scheduled`.
- **Conflict-blocked**, company-scoped: rejects if the same candidate, or the same `assignedTo` interviewer, already has an overlapping `scheduled` interview _at this company_ (back-to-back slots where one ends exactly when the next starts are allowed — strict interval overlap only). A candidate's interviews at _other_ companies are invisible to this check (recruitment isolation).
- `assignedTo`, if provided, must be a member of this company (`422 assignee_not_member`).
- `scheduledAt` must be strictly in the future (`400 scheduled_at_in_past`).

**Path params:** `id` — application UUID.

**Request body:** `scheduleInterviewSchema`

```json
{
  "scheduledAt": "2026-07-10T10:00:00.000Z",
  "durationMinutes": 45,
  "mode": "online",
  "locationOrLink": "https://meet.example/abc",
  "assignedTo": "018f...-uuid",
  "notes": "Focus on system design"
}
```

`durationMinutes` 1–480, default 30. `mode` enum `online | in_person`, default `online`. `assignedTo` and `notes` optional.

**Response `201`:**

```json
{ "id": "018f...-uuid", "status": "scheduled" }
```

**Errors:**

- `403 not_company_recruiter`
- `404 application_not_found`
- `400 scheduled_at_in_past`
- `409 application_terminal` — application already `offered` or `rejected`.
- `422 assignee_not_member`
- `409 interview_conflict` — overlapping scheduled interview for the candidate or assignee at this company.

---

#### `PATCH /api/v1/interviews/:id`

**Auth:** required role — company **admin or moderator** of the company owning the interview's application/job (resolved server-side).

Reschedule / change mode / reassign / add notes / mark completed or cancelled. **Rules:**

- Once an interview's status is `completed` or `cancelled` ("frozen"), only `notes` may still be edited — any other field in the same request throws `409 interview_frozen`.
- `status` may only be set to `completed` or `cancelled` via this endpoint (never back to `scheduled`) — any other value is `409 illegal_interview_status`.
- If the reschedule (new time/duration/assignee) collides with another `scheduled` interview for the same candidate or assignee at the company, `409 interview_conflict` (same overlap rule as create).
- `assignedTo`, if changed, must be a company member (`422 assignee_not_member`).
- Cancelling emits `interview.cancelled`. Rescheduling/notes-only edits do not emit events on their own (no dedicated "rescheduled" event exists).

**Path params:** `id` — interview UUID.

**Request body:** `updateInterviewSchema` (at least one field required)

```json
{ "scheduledAt": "2026-07-11T10:00:00.000Z", "durationMinutes": 60 }
```

or

```json
{ "status": "cancelled" }
```

or (frozen interview — only this is allowed post-completion/cancellation)

```json
{ "notes": "Candidate was strong on system design" }
```

Nullable fields: `locationOrLink`, `assignedTo`, `notes` (pass `null` to clear).

**Response `200`:**

```json
{ "id": "018f...-uuid", "status": "cancelled" }
```

**Errors:**

- `403 not_company_recruiter`
- `404 interview_not_found`
- `422 empty_update`
- `409 interview_frozen` — attempting a non-notes edit on a completed/cancelled interview.
- `409 illegal_interview_status` — attempting to set `status` to anything other than `completed`/`cancelled`.
- `422 assignee_not_member`
- `409 interview_conflict`

---

### Job Panel — remaining write/share endpoints

#### `PATCH /api/v1/companies/:id/jobs/:jobId`

**Auth:** required role — company **admin or moderator**.

Edits a job. All fields optional (at least one required). Diffs against the stored row to compute `changedFields` for the emitted `job.updated` event (a no-op edit still succeeds but changes nothing / emits an empty diff). Never resets `postedAt`. If `hiringContactId` is changed, the new contact must be a member of this company.

**Path params:** `id` — company UUID. `jobId` — job UUID (must belong to `:id`).

**Request body:** `updateJobSchema` (from `src/modules/jobs/schemas/job.schema.ts`)

```json
{
  "roleTitle": "Senior Backend Engineer",
  "salaryMax": 3000000,
  "skills": ["node.js", "postgresql", "aws"]
}
```

Same field/enum rules as create (salary refine, ≤20 skills, ≤5 locations); nullable fields (`salaryMin`, `salaryMax`, `description`) accept `null` to clear.

**Response `200`:**

```json
{ "id": "018f...-uuid", "changedFields": ["roleTitle", "salary", "skills"] }
```

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found`
- `422 hiring_contact_not_member`
- `422 salary_range_invalid` / other Zod validation errors

---

#### `POST /api/v1/companies/:id/jobs/:jobId/status`

**Auth:** required role — company **admin or moderator**.

Transitions a job's lifecycle status. **Legal moves** (`JOB_STATUS_MOVES` in `jobs.service.ts`):

- `draft → active` (publish: sets `postedAt` once if unset, emits `job.published`)
- `active → paused`, `active → closed`
- `paused → active`, `paused → closed`
- `closed` is terminal — no further moves.

Any move not in this table is `409 illegal_status_change`. Non-publish transitions emit `job.status_changed` with `{ from, to }`; pausing/resuming never touches `postedAt` (only the initial `draft→active` publish sets it).

**Path params:** `id` — company UUID. `jobId` — job UUID.

**Request body:** `setJobStatusSchema`

```json
{ "to": "paused" }
```

`to` enum: `active | paused | closed` (note: you cannot target `draft` via this endpoint — draft only exists pre-publish).

**Response `200`:**

```json
{ "id": "018f...-uuid", "status": "paused" }
```

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found`
- `409 illegal_status_change`

---

#### `DELETE /api/v1/companies/:id/jobs/:jobId`

**Auth:** required role — company **admin or moderator**.

Soft-deletes a job. Idempotent — deleting an already-deleted job returns success without erroring. Emits `job.deleted` (notifies applicants) on the first delete only.

**Path params:** `id` — company UUID. `jobId` — job UUID.

**Response `200`:**

```json
{ "id": "018f...-uuid", "deleted": true }
```

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found`

---

#### `POST /api/v1/companies/:id/jobs/:jobId/share`

**Auth:** required role — company **admin or moderator**.

Shares an **active** job as a post. Three sharing dimensions, all driven off one request:

1. **Always** creates one feed post on the caller's own timeline, with the chosen `audience` (`everyone` or `connections`).
2. **Optionally** creates one additional post per community id in `communityIds` (each posted with audience `everyone` regardless of the top-level `audience`), gated by that community's normal posting-access check (`assertCanPostInCommunity`) — per-community failures (e.g. not a member) are reported individually and do not abort the others (non-atomic by design).
3. There is no "external link" mode in this schema — sharing always produces in-app feed post(s); the resulting post's permalink is the closest thing to an external share link.

Only jobs with `status: "active"` can be shared (`409 job_not_active`).

**Path params:** `id` — company UUID. `jobId` — job UUID.

**Request body:** `shareJobSchema`

```json
{ "audience": "everyone", "communityIds": ["018f...-uuid-community1", "018f...-uuid-community2"] }
```

`audience` enum: `everyone | connections` (default `everyone`). `communityIds` optional, ≤5, deduped server-side.

**Response `200`:**

```json
{
  "feedPostId": "018f...-uuid",
  "communities": [
    { "communityId": "018f...-uuid-community1", "ok": true, "postId": "018f...-uuid" },
    { "communityId": "018f...-uuid-community2", "ok": false, "reason": "not_community_member" }
  ]
}
```

**Errors:**

- `403 not_company_recruiter`
- `404 job_not_found`
- `409 job_not_active` — job is draft/paused/closed.
