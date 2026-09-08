## Stage 7 — Jobs & ATS (Seeker Side)

Source of truth: `src/modules/jobs/jobs.controller.ts`, `src/modules/jobs/schemas/job.schema.ts`, `src/modules/jobs/preferences.service.ts`, `src/modules/jobs/resume.service.ts`, `src/modules/jobs/discovery.service.ts`, `src/modules/jobs/applications.service.ts`, `src/modules/jobs/jobs.service.ts`, plus `src/modules/media/*` (résumé upload prerequisite) and `src/workers/resume-parse.worker.ts` (async résumé parsing).

> **ATS scoring is never seeker-visible.** `JobApplication` carries `match_score`, `skill_match_score`, `portfolio_relevance_score`, `experience_level_score`, and `profile_completeness_score` columns, all written asynchronously by a scoring worker after `POST /jobs/:id/apply`. None of these columns are selected or returned by any endpoint in this module (`GET /jobs/applied`, `GET /jobs/:id`, `POST /jobs/:id/apply` all project an explicit field list that omits them). They surface only on the recruiter/company side (Stage 8). Do not build any seeker UI that expects a score.

This entire controller sits behind the global `ClerkAuthGuard` + `OnboardingGuard` (no `@Public()` or `@SkipOnboarding()` anywhere) — every route below requires a fully onboarded user's Bearer token. All literal routes (`preferences`, `resume`, `saved`, `applied`) are registered before the `:id` wildcard, so e.g. `GET /jobs/saved` can never be mis-captured as `GET /jobs/:id` with `id="saved"`.

### Preferences

#### `GET /api/v1/jobs/preferences`

**Auth:** Bearer required (default).

Returns the caller's stored job-search preferences (one row per user). Used by the client to decide between an empty-state ("set your preferences") and the Discover feed.

**Path params:** none
**Query params:** none
**Request body:** none

**Response `200`** (no preferences saved yet):

```json
{ "preferencesSet": false, "preferences": null }
```

**Response `200`** (preferences saved):

```json
{
  "preferencesSet": true,
  "preferences": {
    "role": "Backend Engineer",
    "location": "Bengaluru",
    "salaryMin": 1200000,
    "salaryMax": 2200000,
    "skills": ["node.js", "postgresql"],
    "workModes": ["remote", "hybrid"],
    "markets": ["fintech"],
    "jobTypes": ["full_time", "contract"],
    "experience": "3-5",
    "companySize": "51-200",
    "investmentStage": "series_a",
    "onlyRemote": false,
    "onlyResponsive": true,
    "updatedAt": "2026-07-11T09:15:00.000Z"
  }
}
```

**Errors:**

- `401` — missing/invalid bearer token

---

#### `PUT /api/v1/jobs/preferences`

**Auth:** Bearer required (default).

Full-replace upsert of the caller's job preferences (one row per user, keyed on `userId`). Every call fully overwrites the previous row's optional fields — there is no partial-patch semantic; omit a field and it is stored as `null`/`false`/`[]` (whatever the schema default is), not left untouched. No domain event is emitted (private config). This response also drives the client's Empty-state vs Discover routing (`preferencesSet: true` once any PUT succeeds).

**Required trio** (spec empty-state gate — all three are mandatory on every PUT, not just the first): `role` (non-empty string) + `workModes` (≥1 entry) + `jobTypes` (≥1 entry). Missing/empty any of the three fails Zod validation → standard `422` envelope with per-field `errors` (e.g. `workModes` "at least 1" / `role` "required"), not a special error code.

**Path params:** none
**Query params:** none
**Request body:** Zod schema `putPreferencesSchema`

| Field             | Type                                      | Required | Notes                                                                                                                                                                                   |
| ----------------- | ----------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `role`            | string, 1–120 chars (trimmed)             | **yes**  | free text, ILIKE-matched against job titles in the feed                                                                                                                                 |
| `workModes`       | array of enum, min 1                      | **yes**  | enum: `onsite`, `hybrid`, `remote`                                                                                                                                                      |
| `jobTypes`        | array of enum, min 1                      | **yes**  | enum: `full_time`, `part_time`, `contract`, `internship`, `freelance`, `co_founder`                                                                                                     |
| `location`        | string, ≤120 chars                        | no       | free text; ignored for jobs whose `workMode === "remote"`                                                                                                                               |
| `salaryMin`       | int                                       | no       | ≥0; if both min & max given, min ≤ max (else `422 salary_range_invalid` on the field path)                                                                                              |
| `salaryMax`       | int                                       | no       | same refine as above                                                                                                                                                                    |
| `skills`          | array of string (1–60 chars each), max 20 | no       | lowercased + deduped server-side                                                                                                                                                        |
| `markets`         | array of string (1–60 chars each), max 10 | no       | matched against company `industry_tags` (jsonb overlap)                                                                                                                                 |
| `experience`      | enum                                      | no       | `fresher`, `1-2`, `3-5`, `6-10`, `15+` — **stored only, never used to filter the feed** (jobs carry no experience requirement)                                                          |
| `companySize`     | enum                                      | no       | `1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1001-5000`, `5000+` — mapped through a fixed bucket table to the company's own (different) size buckets and applied as a feed filter |
| `investmentStage` | enum                                      | no       | `seed`, `series_a`, `series_b`, `growth`, `ipo`, `acquired` — exact-match applied as a feed filter                                                                                      |
| `onlyRemote`      | boolean                                   | no       | default `false`; when `true`, forces `workMode = remote` and overrides `workModes`                                                                                                      |
| `onlyResponsive`  | boolean                                   | no       | default `false`; when `true`, restricts feed to jobs whose hiring contact was active in the last 7 days                                                                                 |

Example request:

```json
{
  "role": "Backend Engineer",
  "workModes": ["remote", "hybrid"],
  "jobTypes": ["full_time", "contract"],
  "location": "Bengaluru",
  "salaryMin": 1200000,
  "salaryMax": 2200000,
  "skills": ["Node.js", "PostgreSQL"],
  "markets": ["fintech"],
  "experience": "3-5",
  "companySize": "51-200",
  "investmentStage": "series_a",
  "onlyRemote": false,
  "onlyResponsive": true
}
```

**Response `200`:** same shape as `GET /jobs/preferences`'s "preferences saved" example above (echoes the just-saved row, `preferencesSet: true`).

**Errors:**

- `422` — Validation Error (missing required trio field, bad enum value, `skills`/`markets` over max length, `salary_range_invalid` on `salaryMin`/`salaryMax` if negative or min > max)
- `401` — missing/invalid bearer token

### Résumé

Résumé upload is a **two-step, cross-module flow**: the frontend must first presign + upload the file bytes through the **Media module**, then register the resulting media id here.

1. `POST /api/v1/media/presign` with body `{ "kind": "resume", "contentType": "application/pdf", "byteSize": 245000 }` → returns `{ mediaId, uploadUrl, cdnUrl }`. Accepted content types for `kind: "resume"`: `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (.doc/.docx). Max size: **10,000,000 bytes (10 MB)**. Oversized or wrong-type requests get `400` from the media presign endpoint before any upload happens.
2. `PUT` the raw file bytes directly to the returned `uploadUrl` (S3 presigned PUT) — bytes never transit the API server.
3. `POST /api/v1/media/{mediaId}/complete` — server re-validates via S3 `headObject` (size/content-type must match the presign promise) and flips the asset to `status: "ready"`. If this step is skipped or fails, the media asset stays `pending`/`failed` and cannot be registered as a résumé.
4. Only now call `PUT /api/v1/jobs/resume` with `{ "resumeMediaId": mediaId }`.

#### `GET /api/v1/jobs/resume`

**Auth:** Bearer required (default).

Returns the caller's current résumé record, including a fresh short-lived download URL. Résumés are private — never served via CDN URL, only a presigned GET valid for 300 seconds, freshly regenerated on every call to this endpoint.

**Path params:** none
**Query params:** none
**Request body:** none

**Response `200`** (no résumé uploaded):

```json
{ "uploaded": false }
```

**Response `200`** (résumé uploaded, parsing still in progress):

```json
{
  "uploaded": true,
  "resumeMediaId": "018f2c3a-...-uuid",
  "fileUrl": "https://s3.../resume/....pdf?X-Amz-Signature=...",
  "status": "processing",
  "keywords": [],
  "failureReason": null,
  "parsedAt": null
}
```

**Response `200`** (parsing finished successfully):

```json
{
  "uploaded": true,
  "resumeMediaId": "018f2c3a-...-uuid",
  "fileUrl": "https://s3.../resume/....pdf?X-Amz-Signature=...",
  "status": "ready",
  "keywords": ["node.js", "postgresql", "typescript"],
  "failureReason": null,
  "parsedAt": "2026-07-11T09:20:41.000Z"
}
```

**`status` enum:** `processing` → `ready` (success) or `failed` (terminal — sidecar returned an unparseable/unsupported document, or retries exhausted). `keywords` is capped at 10 lowercased strings and is **only populated once `status === "ready"`** — it will be `[]` while `processing` or `failed`.

**IMPORTANT — polling required.** `PUT /jobs/resume` returns immediately after the upload is registered; parsing happens asynchronously in a BullMQ worker (calls an external résumé-parsing sidecar, up to 3 attempts with backoff). There is no push/webhook to the client for this — **poll `GET /jobs/resume` (e.g. every 2–3 seconds) until `status` leaves `"processing"`**, then read `keywords`/`failureReason`. A `failed` status is terminal for that upload; the user must re-upload to retry.

**Errors:**

- `401` — missing/invalid bearer token

---

#### `PUT /api/v1/jobs/resume`

**Auth:** Bearer required (default).

Registers a completed media upload as the caller's profile résumé (one résumé per user, replace-only — no history). Replacing an existing résumé **immediately resets** `status` to `processing` and clears `keywords`/`failureReason`/`parsedAt`, and re-triggers the async parse pipeline (`resume.uploaded` domain event) so a stale keyword set can never linger. The response is identical to `GET /jobs/resume` immediately after the write (so expect `status: "processing"`, `keywords: []`).

**Path params:** none
**Query params:** none
**Request body:** Zod schema `putResumeSchema`

```json
{ "resumeMediaId": "018f2c3a-...-uuid" }
```

**Response `200`:**

```json
{
  "uploaded": true,
  "resumeMediaId": "018f2c3a-...-uuid",
  "fileUrl": "https://s3.../resume/....pdf?X-Amz-Signature=...",
  "status": "processing",
  "keywords": [],
  "failureReason": null,
  "parsedAt": null
}
```

**Errors:**

- `422 resume_media_not_found` — `resumeMediaId` doesn't exist, or exists but is owned by a different user
- `422 resume_media_wrong_kind` — the media asset was presigned with a `kind` other than `"resume"`
- `422 resume_media_not_ready` — step 3 (`POST /media/:id/complete`) was never called, or failed, so the asset is still `pending`/`failed`
- `422` — Validation Error if `resumeMediaId` is missing or not a UUID
- `401` — missing/invalid bearer token

### Job Discovery

#### `GET /api/v1/jobs`

**Auth:** Bearer required (default).

The seeker's main job discovery feed. **There are no filter query parameters** — despite having a rich `JobPreference` model, the feed takes only pagination params; all filtering is derived server-side from whatever the caller already saved via `PUT /jobs/preferences`, combined with their résumé keywords. To change what shows up in this feed, the frontend must update preferences (or upload/replace the résumé) — there is no per-request override.

**Path params:** none
**Query params:**

| Param    | Type      | Default | Notes                                                              |
| -------- | --------- | ------- | ------------------------------------------------------------------ |
| `cursor` | string    | none    | opaque base64url keyset cursor from a previous page's `nextCursor` |
| `limit`  | int, 1–50 | 20      | page size                                                          |

**Request body:** none

**Filtering rules actually applied** (server-derived, not client-specified):

- Base visibility: `status = 'active'`, job and company not soft-deleted, and excludes any job the viewer has hidden via `POST /jobs/:id/hide`.
- If the viewer has **no** saved preferences but **does** have parsed résumé keywords, those keywords alone act as an implicit skills filter (job must require at least one matching skill).
- If the viewer **has** saved preferences:
  - `onlyRemote: true` forces `workMode = remote` (overrides `workModes`).
  - `onlyResponsive: true` restricts to jobs whose hiring contact was active in the last 7 days.
  - `role` is an ILIKE substring match against the job title.
  - `location` matches job locations (ILIKE) OR passes automatically for remote jobs.
  - `salaryMin`/`salaryMax` require the job's disclosed salary range to overlap (jobs with no disclosed salary always pass).
  - Skill filter = union of preference `skills` + résumé keywords; job must require at least one.
  - `workModes`/`jobTypes` are ANY-match filters (skipped if `onlyRemote` already forced remote).
  - `investmentStage` (exact match), `markets` (jsonb overlap on company industry tags), `companySize` (bucket-mapped) all filter against the joined company row.
  - `experience` is **never** applied as a filter (stored only).
- Sort: `postedAt DESC, id DESC`.
- **No-match fallback:** on the first page (no `cursor`) with zero matching rows **and** at least one preference/résumé dimension actually applied, the response additionally includes a `recommendations` array (≤10 jobs, ranked by résumé-keyword overlap then recency, ignoring all preference filters except hide/visibility).

**Response `200`:**

```json
{
  "items": [
    {
      "jobId": "018f2c3a-...-uuid",
      "roleTitle": "Backend Engineer",
      "company": {
        "id": "018f...-uuid",
        "name": "Acme Fintech",
        "logoUrl": "https://cdn.example.com/company_logo/....png",
        "tagline": "Payments infra for Bharat",
        "industryTags": ["fintech"]
      },
      "workMode": "hybrid",
      "employmentType": "full_time",
      "locations": ["Bengaluru"],
      "salary": { "min": 1200000, "max": 2200000 },
      "salaryCurrency": "INR",
      "salaryPeriod": "yearly",
      "urgency": "hiring_urgently",
      "postedAt": "2026-07-05T10:00:00.000Z",
      "status": "active",
      "removed": false,
      "signals": {
        "recruiterActive": true,
        "hiringUrgently": true,
        "screeningStarted": false
      },
      "viewer": {
        "isSaved": false,
        "hasApplied": false,
        "matchedKeywords": ["node.js"]
      }
    }
  ],
  "nextCursor": "MjAyNi0wNy0wNVQxMDowMDowMC4wMDBafDAxOGYyYzNhLS4uLnV1aWQ",
  "viewer": {
    "resumeUploaded": true,
    "resumeStatus": "ready",
    "preferencesSet": true
  }
}
```

`nextCursor` is `undefined`/absent on the last page. When the no-match fallback fires, the response also includes `"recommendations": [ ...same card shape... ]` and `nextCursor` is omitted.

Hiring-signal fields (`signals` object on every card): `recruiterActive` ("Recruiter Active" — hiring contact seen in the last 7 days), `hiringUrgently` ("Hiring Urgently" — `urgency === "hiring_urgently"`), `screeningStarted` ("Screening Started" — at least one applicant on this job has moved past the `applied` status).

**Errors:**

- `422` — Validation Error (`limit` out of 1–50 range)
- `400` — malformed `cursor` (fails base64url decode / doesn't contain a `timestamp|id` pair)
- `401` — missing/invalid bearer token

### Saved & Applied Lists

#### `GET /api/v1/jobs/saved`

**Auth:** Bearer required (default).

Lists jobs the caller has saved via `POST /jobs/:id/save`, most-recently-saved first. Soft-deleted jobs (or jobs whose company was soft-deleted) are **excluded entirely** from this list (not shown as tombstones) — a saved job silently disappears once removed. Non-deleted jobs of any status (`active`, `closed`, `paused`) remain visible with their current `status` field.

**Path params:** none
**Query params:** same as `GET /jobs` (`cursor`, `limit`)
**Request body:** none

**Response `200`:**

```json
{
  "items": [
    {
      "jobId": "018f2c3a-...-uuid",
      "roleTitle": "Backend Engineer",
      "company": {
        "id": "...",
        "name": "Acme Fintech",
        "logoUrl": null,
        "tagline": null,
        "industryTags": []
      },
      "workMode": "hybrid",
      "employmentType": "full_time",
      "locations": ["Bengaluru"],
      "salary": null,
      "salaryCurrency": "INR",
      "salaryPeriod": "yearly",
      "urgency": "none",
      "postedAt": "2026-07-01T08:00:00.000Z",
      "status": "closed",
      "removed": false,
      "signals": { "recruiterActive": false, "hiringUrgently": false, "screeningStarted": false },
      "viewer": { "isSaved": true, "hasApplied": false, "matchedKeywords": [] }
    }
  ],
  "nextCursor": null
}
```

**Errors:**

- `422` — Validation Error (bad `limit`)
- `400` — malformed `cursor`
- `401` — missing/invalid bearer token

---

#### `GET /api/v1/jobs/applied`

**Auth:** Bearer required (default).

**Informational only — there is no re-apply, withdraw, or edit action anywhere in this module.** Lists every job the caller has applied to, most-recent application first, regardless of the job's current status. Unlike the saved list, soft-deleted jobs/companies are **not** excluded — they remain in the history as a tombstone: `removed: true` on the card. The frontend should render a tombstone state (e.g. "Position closed") when `removed === true`; for non-removed items, also check `card.status` (`closed`/`paused`) to show a similar "no longer active" treatment even though the job record itself still exists.

**Path params:** none
**Query params:** same as `GET /jobs` (`cursor`, `limit`)
**Request body:** none

**Response `200`:**

```json
{
  "items": [
    {
      "jobId": "018f2c3a-...-uuid",
      "roleTitle": "Backend Engineer",
      "company": {
        "id": "...",
        "name": "Acme Fintech",
        "logoUrl": null,
        "tagline": null,
        "industryTags": []
      },
      "workMode": "remote",
      "employmentType": "full_time",
      "locations": [],
      "salary": { "min": 1200000, "max": 2200000 },
      "salaryCurrency": "INR",
      "salaryPeriod": "yearly",
      "urgency": "none",
      "postedAt": "2026-06-20T08:00:00.000Z",
      "status": "closed",
      "removed": true,
      "signals": { "recruiterActive": false, "hiringUrgently": false, "screeningStarted": true },
      "viewer": { "isSaved": false, "hasApplied": true, "matchedKeywords": ["node.js"] },
      "application": {
        "id": "018f2c3b-...-uuid",
        "status": "under_review",
        "appliedAt": "2026-06-21T09:00:00.000Z"
      }
    }
  ],
  "nextCursor": null
}
```

`application.status` enum: `applied`, `under_review`, `shortlisted`, `interview`, `offered`, `rejected` (recruiter-driven pipeline from Stage 8; Stage 7 only ever writes `applied`).

**Errors:**

- `422` — Validation Error (bad `limit`)
- `400` — malformed `cursor`
- `401` — missing/invalid bearer token

### Job Detail

#### `GET /api/v1/jobs/:id`

**Auth:** Bearer required (default).

Full job detail. Visible statuses are `active`, `closed`, `paused` (never `draft`); job/company must not be soft-deleted. Includes a hiring-contact ("recruiter") card and viewer-specific state.

**Path params:**

- `id` (uuid, required) — job id

**Query params:** none
**Request body:** none

**Response `200`:**

```json
{
  "jobId": "018f2c3a-...-uuid",
  "roleTitle": "Backend Engineer",
  "employmentType": "full_time",
  "workMode": "hybrid",
  "salary": { "min": 1200000, "max": 2200000 },
  "salaryCurrency": "INR",
  "salaryPeriod": "yearly",
  "description": "We are looking for...",
  "visaSponsorship": false,
  "urgency": "hiring_urgently",
  "status": "active",
  "postedAt": "2026-07-05T10:00:00.000Z",
  "skills": ["node.js", "postgresql"],
  "locations": ["Bengaluru"],
  "company": {
    "id": "018f...-uuid",
    "name": "Acme Fintech",
    "logoUrl": "https://cdn.example.com/company_logo/....png",
    "tagline": "Payments infra for Bharat",
    "industryTags": ["fintech"]
  },
  "signals": {
    "recruiterActive": true,
    "hiringUrgently": true,
    "screeningStarted": false
  },
  "warnings": {
    "recruiterInactive": false,
    "expired": false
  },
  "viewer": {
    "isSaved": false,
    "isHidden": false,
    "hasApplied": false,
    "applicationStatus": null,
    "resumeUploaded": true,
    "matchedKeywords": ["node.js"]
  },
  "hiringContact": {
    "userId": "018f...-uuid",
    "name": "Priya Sharma",
    "avatarUrl": "https://cdn.example.com/avatar/....jpg",
    "headline": "Talent Lead @ Acme Fintech"
  }
}
```

`warnings.recruiterInactive` is true if the hiring contact hasn't been active in 30+ days (distinct from `signals.recruiterActive`'s 7-day window). `warnings.expired` is true if `postedAt` is more than 90 days old. `hiringContact` is `null` if the hiring-contact user was soft-deleted. `viewer.applicationStatus` is `null` until the caller has applied, then holds the current `ApplicationStatus` enum value.

**Errors:**

- `404` — job not found, soft-deleted, company soft-deleted, or job is still `draft`
- `401` — missing/invalid bearer token

### Apply, Save, Hide, Report

#### `POST /api/v1/jobs/:id/apply`

**Auth:** Bearer required (default).
**Idempotency:** **IMPORTANT** — send an `Idempotency-Key` header on this call. A genuine network retry of the same apply should replay the original response via the idempotency interceptor rather than hit the duplicate-apply check below.

Submits the caller's application to the job, snapshotting the current profile résumé's media id onto the application row immutably (later replacing the profile résumé does **not** change what was submitted). Emits `application.submitted`, which asynchronously triggers ATS scoring (see note at top of this section) and notifies the hiring contact — none of that is reflected synchronously in this response.

**Path params:**

- `id` (uuid, required) — job id

**Query params:** none
**Request body:** Zod schema `applySchema`

```json
{ "coverLetter": "I'd love to bring my Node.js experience to this role..." }
```

`coverLetter` is optional, ≤2000 chars. There is no separate structured screening-answers field in Stage 7 — only free-text `coverLetter`.

**Response `201`:**

```json
{
  "id": "018f2c3b-...-uuid",
  "status": "applied",
  "appliedAt": "2026-07-11T09:30:00.000Z",
  "resumeMediaId": "018f2c3a-...-uuid"
}
```

**Errors:**

- `404` — job not found, soft-deleted, company soft-deleted, or job is still `draft`
- `409 job_closed` — job status is `closed`
- `409 job_paused` — job status is `paused`
- `422 resume_required` — **the caller has never uploaded a résumé** (no `CandidateResume` row exists at all). Note: this check only requires a résumé record to _exist_ — it does **not** require `status === "ready"`; applying while the résumé is still `processing` (or even `failed`) is allowed as long as one was uploaded at some point.
- `409 already_applied` — caller already has an application on this job (unique constraint on `jobId` + `applicantId`); without an `Idempotency-Key`, a double-tap on the button surfaces this
- `401` — missing/invalid bearer token

---

#### `POST /api/v1/jobs/:id/save`

**Auth:** Bearer required (default).

Toggles save state (save if not saved, unsave if already saved). Job must be visible (`active`/`closed`/`paused`, not soft-deleted). Emits `job.saved` only when transitioning to saved (not on unsave).

**Path params:**

- `id` (uuid, required) — job id

**Query params:** none
**Request body:** none

**Response `200`** (now saved): `{ "saved": true }`
**Response `200`** (now unsaved): `{ "saved": false }`

**Errors:**

- `404` — job not found / not visible
- `401` — missing/invalid bearer token

---

#### `POST /api/v1/jobs/:id/hide`

**Auth:** Bearer required (default).

Toggles a private, per-viewer hide flag that excludes the job from `GET /jobs` (feed) and recommendations for that viewer only. Job must be visible (same gate as save).

**Path params:**

- `id` (uuid, required) — job id

**Query params:** none
**Request body:** none

**Response `200`** (now hidden): `{ "hidden": true }`
**Response `200`** (now unhidden): `{ "hidden": false }`

**Errors:**

- `404` — job not found / not visible
- `401` — missing/invalid bearer token

---

#### `POST /api/v1/jobs/:id/report`

**Auth:** Bearer required (default).

Files a report against the job (visible jobs only). Repeat reports by the same user against the same job are deduped — the second call succeeds but does not re-emit the event.

**Path params:**

- `id` (uuid, required) — job id

**Query params:** none
**Request body:** Zod schema `reportJobSchema`

```json
{
  "reason": "Misleading salary range",
  "detail": "Posting says 12-22 LPA but recruiter quoted 8 LPA on call."
}
```

`reason`: required, 1–200 chars. `detail`: optional, ≤1000 chars.

**Response `200`** (first report): `{ "success": true }`
**Response `200`** (duplicate report by same user): `{ "success": true, "warning": "Already reported" }`

**Errors:**

- `404` — job not found / not visible
- `422` — Validation Error (missing/empty `reason`, or over length limits)
- `401` — missing/invalid bearer token
