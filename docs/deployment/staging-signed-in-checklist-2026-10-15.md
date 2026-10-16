# Staging signed-in checklist — 2026-10-15

This adds to `staging-smoke-test-2026-10-15.md` and doesn't replace it.

**Status: all signed-in checks NOT TESTED so far.** They need someone at the signed-in browser. The automated agent has no session there: the Claude in Chrome tools are unavailable in its session, and it has no password. Nothing below has been run yet.

- URL: `https://drz54yqbiwoeg.cloudfront.net`
- Signed in as the bootstrap admin (`…@vindenapp.com`)
- API: `hatch-api:2`. Source `main` @ `a49366d`; frontend built from `2e77a92` (frontend unchanged since).

## Before you start

- **The database is empty apart from the admin.** No migration inserts content and nothing seeds staging. Communities, events, work, jobs, search, notifications and messages should all show a **clean empty state**. Empty is a PASS. It's a **FAIL** if you see an error box, a spinner that never ends, a blank screen, or a failing request.
- **Detail pages** (community, event, work, job, post, conversation) need content that doesn't exist yet. Mark them **BLOCKED**, unless creating a clearly labelled test record is approved first.
- **Evidence:** DevTools → Network, filter **Fetch/XHR**, tick **Preserve log**. Console filtered to **Errors**. For each failure note the request path and status, the problem response's `title`/`detail`, and a screenshot. **Never copy the `Authorization` header, cookies, `localStorage` or response tokens.**
- **Viewing writes nothing, with these exceptions:** clicking a notification marks it read; opening a conversation marks it read; opening a work item records a view. All of these only affect the admin's own data.
- **Don't press** Post, Create, Join, Save, Apply, Vouch, Send, Delete or Leave unless a write test has been approved.

## Checks (fill in the result)

| # | Area / route | Steps | Expect (empty database) | Requests to watch | Result | Notes / evidence |
|---|---|---|---|---|---|---|
| 1 | Home `/home` | Open; scroll; open the **Add New** menu, then close it **without posting** | Header, empty feed or "no posts" state, Add New menu opens | `GET /api/v1/feed/home` 200, `/notifications/unread-counts` 200, `/conversations/unread-counts` 200 | | |
| 2 | Communities `/community` | Open; toggle search | Empty "my communities" and recommended lists | `GET /api/v1/communities…` 200 | | |
| 3 | Community detail `/community/:id` | Needs a community | — | — | BLOCKED (no data) | |
| 4 | Events `/events`, `/events/all/<section>` | Open; tap a "View all" | Empty sections | `GET /api/v1/events…` 200 | | |
| 5 | Event detail `/events/:id` | Needs an event | — | — | BLOCKED (no data) | |
| 6 | Work `/work`, `/work/analytics` | Open both | Empty work feed; analytics with zero values or an empty state | `GET /api/v1/works/feed` 200, analytics 200 | | |
| 7 | Jobs `/jobs`, `/jobs/preferences` | Open; open preferences, then leave **without saving** | Empty job list; preferences form loads | `GET /api/v1/jobs…` 200, `/jobs/preferences` 200, `/jobs/resume` 200 or 404 by design | | |
| 8 | Job detail `/jobs/:id` | Needs a job | — | — | BLOCKED (no data) | |
| 9 | Search `/search` | Type a word, e.g. `test` | "No results" state; recent searches list | `GET /api/v1/search?q=…` 200, `/search/recent` 200 | | |
| 10 | Notifications `/notifications` | Open (don't click items) | Empty state | `GET /api/v1/notifications…` 200 | | |
| 11 | Messages | Open the messages list from the home header | Empty conversations list | `GET /api/v1/conversations` 200 | | |
| 12 | Profile `/profile` | Open | Admin profile (name "Admin", username `admin`), empty activity | profile request 200 | | |
| 13 | Settings `/settings` and sub-pages: account, privacy, notifications, security, data-legal | Open each, **don't save** | Pages load real values | `GET /api/v1/settings/account`, `/privacy`, `/notifications` 200 | | |
| 14 | **Settings → Profile** `/settings/profile` | Open; look at the name fields | See suspected issue S1 | No API call expected (see S1) | | |
| 15 | Refresh and navigation | Reload on 3 different routes; use back and forward | Stays signed in; same page re-renders | `GET /api/v1/auth/me` 200 after each reload | | |
| 16 | Mobile | DevTools device toolbar (e.g. Pixel 10); repeat 1, 2, 10 | Usable layout, no horizontal scroll | — | | |
| 17 | Logout | **Last, and only when approved.** Sign out, then press Back and reload `/home` | Back on sign-in; `/home` shows sign-in, not cached data | `POST /api/v1/auth/logout` 200; then `/auth/me` 401 or not called | NOT TESTED (awaiting approval) | |

## Suspected issues to confirm (found by reading the code, not yet seen at runtime)

- **S1 (Medium, frontend): Settings → Profile shows demo data and doesn't save.**
  - `frontend/src/features/profile/SettingsProfileScreen.jsx` fills each name field from the profile it's given, falling back to a hard-coded demo name in `data/profileData.js` ("Jizan K").
  - Its Save button only updates local browser state and calls no API.
  - **Expected symptoms:** for the admin (first name `Admin`, no last name) the last-name field shows **"K"**, and edits disappear after a reload.
  - **To confirm:** open `/settings/profile`, note the field values, and check that pressing Save sends **no** request. Change nothing you'd mind losing.
- **S2 (Low, frontend): Billing shows a static demo invoice** ("14 October 2025", from `data/settingsData.js`). Integrations and feed-settings option lists are static by design.

## Results summary (fill in afterwards)

PASS __ · FAIL __ · BLOCKED __ (3 detail pages expected) · NOT TESTED __ (logout until approved)
