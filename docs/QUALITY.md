# Quality, evidence and release readiness

Reviewed **10 December 2026**; rows say when each piece of evidence was last run. **The project is in development and runs only on the local Docker stack; nothing is deployed and no deployment is planned.** The product is Jobs + Work (see [PRD](PRD.md)); events, text posts, connections and messaging were removed, so older evidence about them no longer applies. The staging findings V-01, V-02 and V-04 from 18 Oct 2026 were retested on the local stack on 10 Dec and pass. See [DEVELOPMENT](DEVELOPMENT.md) for repeatable commands.

> **Automated tests.** The large Jest, Testcontainers, AI and frontend suites were removed on 25 Oct 2026 (git tag `tests-archive-2026-10-25`). What runs now is listed under [Current evidence](#current-evidence). New automated tests are on hold by the owner's instruction (8 Dec 2026); verification relies on the existing checks plus live checks on the stack.

## Evidence policy

Separate source implementation, unit assertions, real API journeys on the stack, browser checks, builds and physical-device checks. A route rendering or an observed request does not prove every button or state works. Record the commit, environment, accounts, actions, assertions, failures and remaining limits. An earlier passing run does not cover later source changes.

| Layer | What it establishes | What it does not establish |
|---|---|---|
| Unit tests (`node:test`) | Validation, state transitions, failure handling in the tested units | Live providers or cross-feature behaviour |
| Stack journeys (`stack smoke`, `scripts/stack/e2e.mjs`) | Real client/API writes, reads, uploads and sockets through the edge | Every hidden state or control unless asserted |
| Browser QA (playwright-core, `.local/qa-tools/`) | Rendered interactions and layout at the tested widths | Native behaviour, screen readers |
| Fault drills (`stack chaos`) | Behaviour of the stack under a named fault | Other faults, other hardware, real traffic |
| Build/export | The candidate compiles and bundles | Installed-device behaviour, performance |

## Current evidence

| Check | Result |
|---|---|
| CI (`bash scripts/ci/local.sh all`) | *9-10 Dec, branch `improve/quality`:* all areas green: tooling (docs links, module map), secrets scan, backend (typecheck, lint, 10 `node:test` files in `services/api/test`), api-client (route contract and mapper tests), AI sidecar tests, frontend (lint, build, web bundle guard), mobile (typecheck, contrast, web and Android exports, Android bundle guard), sandbox runner tests |
| Full stack (`stack smoke`) | *10 Dec:* 13/13 |
| Stack end-to-end (`scripts/stack/e2e.mjs`) | *10 Dec:* 88/88. Covers removed routes answering 404, privacy, GitHub status without a token, the unverifiable path, comments, saves, block/unblock, communities, company, jobs, apply, applicant pipeline, interviews and notifications |
| Browser QA, two accounts | *10 Dec:* V-01, V-02, V-04 and the branch journeys pass at 1071x666 and 390x844 (details below) |
| Fault drills | *12 Oct:* api kill, worker kill, cache/queue Redis, MinIO, AI, Postgres, queue loss and replay, backup and restore. Not re-run since the Jobs + Work changes |
| Physical Android | *12 Oct:* Expo Go on a phone. Not re-run since the redesign |

## Release-bundle guards

`EXPO_PUBLIC_*` and `VITE_*` values are compiled into the JavaScript bundle, so a release built on a machine with a dev token or a LAN API URL in its environment ships them. Both clients read their dev token only in development builds (see [DEVELOPMENT](DEVELOPMENT.md#mobile-expo-go-on-a-physical-phone-default)), and the CI script checks both production bundles. Never use a real token for these checks.

- **Web** (`scripts/ci/web-bundle-guard.sh`, frontend area): builds with a sentinel `VITE_DEV_TOKEN` and a CI API URL; fails if the sentinel is in the output or the API URL is missing (proving the build saw the environment).
- **Mobile** (`scripts/ci/android-bundle-guard.sh` and `scripts/mobile/check-release-bundle.mjs`, mobile area): a production Android export (`--no-bytecode --clear`) with a sentinel token and a CI API URL fails if the sentinel is present, the URL is missing, or `http://localhost:<port>` (React Native's own `:8081` excepted), `10.0.2.2` or a plain-HTTP private-LAN host appears.

The guards cover release builds. For the Docker stack image, the root `.dockerignore` keeps every `.env` file out of the build context (Q-01).

## Manual QA and reliability tools

These scripts are run by hand and record evidence in `.local/`.

| Script | Purpose |
|---|---|
| `scripts/stack/stack.mjs` | Start, stop, `smoke`, `chaos` and status for the local stack |
| `scripts/stack/e2e.mjs`, `seed-demo.mjs` | End-to-end API journeys; demo accounts and data |
| `scripts/qa/audit-controls.cjs` | Inventory of interactive controls (coverage list, not test evidence) |
| `scripts/qa/screen-inventory.cjs`, `design-reference-inventory.cjs` | Static route and design-reference inventory |
| `scripts/qa/web-reference-icons.cjs` | Regenerates the browser icon set from the Expo icon paths |
| `scripts/qa/compress-web-fonts.py` | Rebuilds lossless WOFF font assets (needs `fonttools`) |
| `scripts/reliability/inventory.cjs` | Static capability inventory |

## Release blockers

| Priority | Open issue / acceptance needed |
|---|---|
| High | **Legal content:** Terms of Service and Privacy Policy text is not written; retention windows (180 / 730 days) need legal review |
| High | **Real GitHub and AI runs:** no GitHub App is configured locally, so a real submission, verification and AI interview have not run end-to-end; interview speech uses fake providers |
| High | **Owner decisions** still open in `.local/improve/PLAN.md` (ownership checks, outage handling, prompt injection and cost caps are done, see [D13](DECISIONS.md#d13--verification-hardening-round-2); non-Latin names and missing interview scores are done, see [D14](DECISIONS.md#d14-names-in-any-script-and-a-missing-interview-score-is-not-0); the interview time limit, sandbox failures and report labels are done, see [D15](DECISIONS.md#d15-interview-time-limit-stated-sandbox-failures-not-scored-honest-report-labels); evidence protection and comment like counts are done, see [D16](DECISIONS.md#d16-evidence-and-its-access-log-cannot-be-removed-by-accident-comment-like-counts)); the GitHub account ownership check is untested end-to-end until a GitHub App is configured |
| High | **Devices and accessibility:** physical Android acceptance and a screen-reader pass since the redesign |
| Medium | **Mobile parity:** the interview, report and evidence screens were added on 11 Dec 2026 and pass typecheck, lint and the web export; they are not yet tested on a device |
| Medium | **Media safety:** uploads are type and size checked, not malware-scanned |
| Medium | **Duplicates:** push and export are at-least-once (a crash between effect and marker can repeat them); provider calls may repeat after crashes |
| Medium | **Capacity:** no load test since the October laptop run (p95 332 ms vs the 300 ms target) |
| Low | Open product choices in [DECISIONS](DECISIONS.md#open-decisions) |

## Local-stack QA, 10 Dec 2026

Branch `improve/quality` at `7c6385f`, stack started with `--fake-llm`, system Chrome through playwright-core, two demo accounts (candidate and recruiter), viewports 1071x666 and 390x844. Raw results and screenshots are in `.local/qa/2026-12-10/`.

| ID | Finding (18 Oct staging test) | Status |
|---|---|---|
| V-01 | Comment box hidden on desktop | **Pass:** visible at both widths; a sent comment appears |
| V-02 | Job preferences failed silently when min salary exceeds max | **Pass:** visible error; the invalid range is not saved |
| V-04 | Notifications had no actor and clicking did nothing | **Pass:** "Ravi Demo commented on your post"; clicking opens the work |
| V-03, V-05 to V-11 | Copy, form errors, avatars, feed, loading shell, device marker, unnamed controls | Not re-run one by one; most of those screens (events, attendees, feed, composer) were removed or redesigned |

Branch journeys, all **pass**: work status badge, verification panel and AI interview card for the owner; apply preview lists résumé, profile and verified works, and Cancel does not apply; data export download on Data & Legal; recruiter applicant detail shows the evidence legend and the self-reported profile label; Reject asks for confirmation.

| ID | New finding | Severity | Status |
|---|---|---|---|
| Q-01 | On the Docker stack the web bundle connects the socket to `ws://localhost:3000`, so every page logs a refused WebSocket connection and live updates need a reload. `.dockerignore` does not exclude `apps/web/.env`, so the developer `VITE_WS_URL` is baked into the stack image (no token was found in the bundle) | Medium | **Fixed 10 Dec:** `.dockerignore` excludes `**/.env` and `**/.env.*`; after a rebuild the socket connects to `ws://localhost:8080/socket.io/`, a new notification appears without a reload, and no console errors |

## Local-stack regression, 11 Dec 2026

Branch `improve/round-3` (from `main` at `3c6a0bf`), stack started with `--fake-llm`, system Chrome through playwright-core at 1071x666 and 390x844. Fresh `qa-r3-*` accounts plus the demo candidate and recruiter. Failed writes, outages and slow responses were injected in the browser only (route intercepts). Auth and default rate-limit keys in the local cache Redis were cleared between suites so the suites could run back to back. Scripts are in `.local/qa-tools/r3-*.mjs`; results and screenshots in `.local/qa/2026-12-11/regression/`.

| Suite | Checks | Result |
|---|---|---|
| Auth: signup, OTP, resend cooldown, interrupted onboarding, returning login, reset | 15 | All pass |
| Sessions: list, revoke another device, self sign-out, broken token, account switch with socket isolation, deletion | 12 | 11 pass; R-01 |
| Profile and identity across screens; web evidence badge | 12 | 10 pass; R-03, R-08 |
| Vouch, save, share, copy link, rollback, comment pagination, empty, error and loading states | 13 | 9 pass; R-05, R-06, R-07, R-10 |
| Community roles and moderation | 12 | 11 pass; R-11 (R-04 seen while passing); R-01 to R-08 and R-11 fixed afterwards, see the table |
| Back, close, cancel, search and confirm controls | 26 | 23 pass, F7 not re-run; R-02, R-09 |

The web evidence package fix on this branch was checked live: a work at 45 shows "Not verified · 45/100" and "Checked on", a work at 82 shows "Verified · 82/100".

| ID | Finding | Severity / status |
|---|---|---|
| R-01 | After "Delete Account" the screen says "Log back in any time before then to cancel", but login is refused with "Invalid email or password" and the web has no cancel control. The cancel API works only with a session that still exists | High; **Fixed 11 Dec:** signing in (password or Google) during the grace period cancels the deletion and reactivates the account; verified in the browser. **Follow-up, round 6:** Google sign-in skipped an email/password account in its grace period (its `deletedAt` is set) and could create a second account; it now links to it and the sign-in cancels the deletion. Email signup likewise refuses an address owned by a Google account in its grace period. Signup checked through the API (409, no second row); the Google lookup checked against the local database, because a real Google token cannot be issued locally |
| R-02 | Deleting your own work from the post menu happens on one click, with no confirmation (a deleted GitHub work still counts against the free limit) | High; **Fixed 11 Dec:** the post menu asks "Delete this work?" first; Cancel sends nothing |
| R-03 | The recruiter applicants list shows "Candidate" for every applicant and name search finds nobody: the screen reads `applicant.name`, the API sends `profile.name`. The applicant detail shows the right name | Medium; **Fixed 11 Dec:** the shared client maps `profile` to `applicant`; list, job view and search show the name (web and mobile) |
| R-04 | Join requests in the moderator panel show "Member" instead of the requester; the API returns only `userId`, so an admin cannot tell whom they approve | Medium; **Fixed 11 Dec:** the API returns the requester's name, username, avatar and headline; web and mobile show them |
| R-05 | The vouch sheet shows "Thanks, your vouch helps..." on a timer even when the server rejects the vouch; the count stays unchanged | Medium; **Fixed 11 Dec:** the sheet waits for the server; a failure shows the error and keeps the form (mobile already waited) |
| R-06 | The comments screen shows only the first 20 comments; there is no way to load the rest (the API returns `nextCursor`) | Medium; **Fixed 11 Dec:** "Load more comments" on the web (mobile already had it); 22 of 22 reachable |
| R-07 | "Copy Link" on a work card (profile, community) copies the page URL, not the work | Medium; **Fixed 11 Dec:** Copy Link copies `/work/<id>`. Correction: the profile case in the first run clicked the profile's own menu, whose link is correct |
| R-08 | Clearing headline, about, location or pronouns in Edit Profile does not clear them: the web sends no value, while the API clears with an empty string | Medium; **Fixed 11 Dec:** the web sends an empty string, which clears the field (mobile already did) |
| R-09 | Back on a deep link opened in a new tab leaves the app (`about:blank`) | Low; **Fixed 11 Dec:** every in-app Back, Close and Cancel goes to the landing page when there is no earlier in-app page |
| R-10 | "Share" on the post screen gives no feedback and the share count does not update | Low; **Fixed 11 Dec:** Share opens the system share sheet or copies the work link and says "Link copied"; the count goes up at once. Copy Link also confirms |
| R-11 | The web has no control to remove or ban a community member (the API supports both) | Medium; **Fixed 11 Dec:** the web members screen has a per-member menu (admins: remove and ban; moderators: ban plain members) with a confirmation; checked live with owner, moderator and member accounts. The mobile members screen has the same control since round 5 (typecheck and export only, not tried on a device) |
| R-12 | Removing an experience or education row has no confirmation | Low; **Fixed 11 Dec:** a "Remove this experience/education?" dialog; Cancel keeps the row |
| R-13 | A moderator sees the role selects; the API refuses the change with a visible error | Low; **Fixed 11 Dec:** non-admins see the roles read-only with a note; admins keep the selects |
| R-14 | Applicant header runs headline and location together ("QA headline 20365Pune, India") | Low; **Fixed 11 Dec:** separate lines |
| R-15 | Other sessions are labelled with the raw status "active" | Low; **Fixed 11 Dec:** "This device" or "Other device" (web and mobile; the API sends no device name) |
| R-16 | A 429 while loading the app shows "Could not connect / Rate limit exceeded" | Low; **Fixed 11 Dec:** "Please wait a moment" with a wait-and-retry message |
| R-17 | After sign-out and a new login (even as another account) the app reopens the previous URL | Low; **Fixed 11 Dec:** sign-out resets the URL, so the next sign-in starts on the landing page. A deep link opened while signed out is still kept |
| R-18 | Reloading during onboarding restarts at the name step and drops typed data | Low; **Fixed 11 Dec:** the draft (step and answers) is kept in this tab's session storage per account and restored on reload |
| R-19 | Preset avatars and vouch skill chips are clickable `div`s without a role, so keyboards and screen readers cannot use them | Low; **Fixed 11 Dec:** both are buttons with a pressed state; toasts are announced (`role=status`) |
| R-20 | A failed save rolls back silently, with no message | Low; **Fixed 11 Dec:** a failed save or unsave (work, post, job) shows "Could not update Saved" |
| R-21 | Recruiter evidence cards keep candidate wording ("matches your account"), and the "Verified evidence" heading now also lists not-verified works | Low; **Fixed 11 Dec:** the recruiter view rewords signals in the third person at display time (the frozen snapshot is unchanged) under the heading "Shared evidence"; the candidate's own copy keeps its wording |

Round 5 (11 Dec) fixed R-09, R-10 and R-12 to R-21 and checked each live in the browser (`r5-fixes`, 16 of 16; R-11 re-run 8 of 8). Mobile changes (member remove/ban, session labels, evidence wording) pass typecheck and the web and Android export; they were not tried on a device.

Side effects on local data: the R-02 check deleted the demo candidate's second work and a test avatar was uploaded; both were restored on 11 Dec (the work by clearing its `deleted_at` in the local database, because `seed-demo.mjs --extra-work` cannot submit the same commit twice). `qa-r3-*` and `qa-r4-*` accounts remain; test comments, communities and works were removed.

## Critical journeys and regression checklist

Use isolated data and at least two accounts. Test from the visible UI, then verify the stored data, reload and related screens. `[x]` = accepted on the local stack on 10 Dec 2026 (browser or `e2e.mjs`); unchecked items are not yet accepted end to end.

- [x] Signup, OTP, resend, reset in the browser; invalid input, cooldown, interrupted onboarding, returning login *(11 Dec)*.
- [x] Expired or revoked sessions, account switching, socket isolation *(11 Dec)*.
- [x] Profile name, avatar, about, skills, links, experience; the same identity on work, job and applicant screens *(11 Dec; R-03 and R-08 fixed)*.
- [x] Work submission states: pending verification hidden from others, unverifiable path, owner status and panel.
- [ ] Real GitHub submission, commit lock, one-time verification, AI interview, report *(needs a GitHub App and a real LLM run)*.
- [x] Comments, saves, block and unblock; notification destinations and mark-as-read.
- [ ] Vouches and shares; failed-write rollback, pagination, empty, error and loading states *(11 Dec: states pass; R-05, R-06, R-07, R-10 and R-20 fixed; a real share from a phone share sheet not tried)*.
- [x] Community create, join, invite, member count; job cards shared into communities.
- [x] Community roles and moderation in the browser *(11 Dec; R-04, R-11 and R-13 fixed)*.
- [x] Jobs, preferences, apply preview, apply with résumé, "Evidence you shared"; recruiter applicants, pipeline, interviews, evidence package.
- [x] Data export with a download link; account purge after the grace period.
- [x] Account deletion and cancel through the UI; session list and self-revocation *(11 Dec; R-01 fixed: signing in again cancels)*.
- [x] Every back, close, cancel, save, delete, search and confirm control has the correct effect *(11 Dec: R-02, R-09 and R-12 fixed)*.
- [x] Live updates in the browser (new notification without a reload).

## Release checklist

Nothing is deployed and no deployment is planned. Before any future release:

- [ ] Close the High blockers and record accepted risks with owners.
- [ ] Run the regression checklist and the full CI script against the **final** candidate; keep failures and skips.
- [ ] Physical Android and responsive browser states; a screen-reader pass.
- [ ] A real GitHub App and LLM provider run end to end.
- [ ] Re-run the fault drills and a backup and restore drill; agree RTO and RPO.
- [ ] Legal, product and security acceptance and an explicit deployment approval from the owner.
