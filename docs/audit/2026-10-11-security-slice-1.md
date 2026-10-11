# Security audit — slice 1 (authorization, auth, transport, supply chain)

Date: 11 October 2026. Target: local working tree (uncommitted), API on `localhost:3000` against the Docker dev stack (Postgres, two Redis, MinIO). Test accounts were synthetic `loadtest_*` users created with `backend/scripts/seed-load-users.ts` plus two unconnected "stranger" users; all fixtures were purged afterwards. Harness scripts live in `.local/` (not committed).

Labels: **VERIFIED** = reproduced against the running API. **SOURCE** = read in code, not exercised live. **NOT VERIFIED** = not tested.

## Summary

| ID | Severity | Finding | Status |
|---|---|---|---|
| S1-01 | P1 High | Any authenticated user could `decline`/`withdraw` any connection by id (incl. accepted ones; counts not decremented) | **Fixed + verified** |
| S1-02 | P2 Medium | Link-preview fetcher validates DNS then `fetch` re-resolves (DNS-rebinding TOCTOU) | **Fixed** (see below) |
| S1-07 | P2 Medium | Live sockets survived logout, session revoke and account-deletion request, so a revoked session kept receiving private events; removed group members stayed in the typing room | **Fixed + verified live** |
| S1-08 | **P1 High** | Engagement writes ignored post visibility: with only a post id, any user could react to, comment on, save, repost, share, list comments of, or report posts they were not allowed to read (connections-only, private community, author who blocked them) | **Fixed + verified live** |
| S1-09 | P3 Low | A blocked user could still open the blocker's profile (their posts were already hidden) | **Fixed + verified live** |
| S1-10 | P2 Medium | Privacy settings `postsVisibility`, `communityVisibility`, `contactVisibility` are stored and returned but enforced nowhere; only `showOnProfile` (location/school/companies) is applied | **Not fixed — needs product semantics** |
| S1-03 | P2 Medium | Session JWT lifetime is 720 h (30 days) | Not changed — needs product/security decision |
| S1-04 | P3 Low | Private community name, description and member count are visible to any authenticated user and the community is returned by search (`limited: true` preview) | Not changed — looks intentional; confirm |
| S1-05 | P3 Low | Media `complete` on another user's asset returns 400 "Not owner" rather than 403/404 | Not changed — denied correctly |
| S1-06 | P2 Medium | 20 high / 20 moderate findings in `npm audit --omit=dev`; all highs are Expo/Metro/React-Native build tooling; backend runtime has 0 high (9 moderate, OpenTelemetry instrumentation) and frontend has 1 high (`source-map-js`, DoS) | Not fixed |

## S1-01 — connection decline/withdraw IDOR (fixed)

- **Location:** `backend/src/modules/connections/connections.service.ts`, `updateConnection`.
- **Cause:** only `accept` verified the caller was one of the two parties. `decline`/`withdraw` checked who the requester was, but never that the caller belonged to the connection, nor that it was still `pending`.
- **Reproduction (VERIFIED):** stranger2 sends a request to A. `stranger` (a third party) calls `PATCH /connections/:id {"action":"decline"}` → **200 `{"state":"removed"}`** and the row is deleted.
- **Impact:** anyone who learns a connection id can delete other people's pending requests, and could delete an **accepted** connection without the `connectionCount` decrement that `DELETE /connections/:id` performs (silent counter drift).
- **Fix:** reject non-parties up front (403) and require `state === 'pending'` for decline/withdraw (accepted rows go through `DELETE`, which keeps counts correct).
- **Tests:** 5 new unit tests in `connections.service.spec.ts` (non-party × accept/decline/withdraw, accepted × decline/withdraw). Connections suite 61/61. Live re-run: third-party accept and decline both **403**.

## What was tested and held (VERIFIED)

Unauthenticated + garbage-token sweep over all 205 parsed routes: every non-public route → 401 (the only non-401 results were parser mis-attributions in multi-controller files).

Cross-user (stranger / non-member / non-admin) denials, 70+ cases, all denied: post edit/delete; connections-only and draft post reads; comment delete; community edit/delete/role/ban/members/feed/analytics/join-requests/reports; company edit/delete/members/job create/panel/interviews; job edit/status/delete/applicants/summary; draft event read/edit/publish/cancel/RSVP; direct and group conversation read/send/read-receipt/rename/add/remove/role, message delete/forward/in-conversation search; application read/status/interviews/schedule; applicant moving their own application; connection delete; header-spoofing (`x-user-id`) ignored; mass assignment on `PATCH /profiles/me` and `POST /posts`; DM content not found via global search.

Auth/transport: JWT `alg=none`, payload tamper, bad signature, expired claim, RS256 header confusion, token in query string → all 401. Login failure message identical for known/unknown email. Login limited to 5 attempts per 15 min **per IP and per account**; rotating `X-Forwarded-For` did not bypass the account budget (12/12 blocked after the budget was spent). Helmet headers present (nosniff, HSTS, frame, CSP, referrer); no `x-powered-by`; error bodies do not leak stacks; 2 MB body and malformed JSON → 4xx.

Static: no tracked secrets matched high-signal patterns; no `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `frontend/src` or `mobile`. `.env.development` is tracked (documented dev-only values; production config rejects dev defaults, `LOAD_TEST_AUTH_BYPASS` and wildcard CORS).

## S1-02 — DNS rebinding in link preview (fixed)

`lib/link-preview/ssrf.ts` resolves the host and rejects private/reserved addresses, and the worker re-validates every redirect hop with `redirect: 'manual'`, a timeout and a byte cap. The remaining gap: `assertPublicHttpUrl` resolves once, then `fetch` resolves again, so an attacker-controlled DNS name can return a public address for the check and `169.254.169.254` for the connection. **Fix:** `guardedFetch` in `ssrf.ts` uses undici's own `fetch` with an `Agent` whose `connect.lookup` (`safeLookup`) rejects any blocked address at connect time, plus a literal-IP/scheme pre-check; the worker uses it for every hop. Added `undici@7.30.0` as a declared backend dependency (7.x chosen because 8.x requires Node ≥ 22.19; Node's built-in fetch rejects an npm undici dispatcher, so the built-in cannot be used). Verified: `localhost`, `127.0.0.1`, `::1`, `169.254.169.254`, `file:` rejected; `https://example.com` still fetches. 50 tests across `ssrf.spec` and `link-preview.worker.spec`.

## S1-07 — sockets outlive the session (fixed)

- **Cause:** the gateway authenticated only at handshake and never recorded which session a socket belonged to; nothing disconnected sockets on logout, `DELETE /auth/sessions/:id`, or `requestAccountDeletion`. Removing a member from a group left their socket in `conversation:<id>`.
- **Fix:** `client.data.sessionId` recorded at handshake; `RealtimeEmitter.disconnectUser(userId, sessionId?)` (cluster-wide through the Redis adapter) called from `IdentityService.revokeSession`, `purgeAccount` and `SettingsService.requestAccountDeletion`; `evictFromConversation` called from `removeParticipant`. All best-effort — a Redis failure never blocks the revoke.
- **Verified live:** login → socket connects → `POST /auth/logout` → server closes the socket (`io server disconnect`). 7 new unit tests; identity/settings/realtime/messaging suites 122/122.
- **Residual:** an *admin-side* suspension path was not found in code, so there is no hook for it yet; a token's 30-day lifetime (S1-03) still bounds exposure for sockets opened before this change until they reconnect.

## Not verified in this slice

- SSRF behaviour end-to-end (guard unit tests exist; the worker was not driven live).
- Websocket authorization per room/event, upload content sniffing beyond the size/type check on `complete`, admin/moderation report-action authorization beyond the cases above, notification/export/verification endpoints, search authorization for blocked/private users, and the `/health` + metrics port exposure (`:9464`).
- Production behaviour behind the real proxy: `trust proxy: 1` is correct for exactly one proxy hop; with CloudFront in front of an ALB the limiter would key on the edge IP.
- Presigned-upload PUT path: the dev presign URL embeds a stale LAN IP (`10.51.11.77`), so uploads were not exercised.
- Redis pre-effect claim recovery (QUALITY.md High blocker) — design work, not started.

## Test-environment notes

- The seeded users form a ring mesh, so every seeded pair is connected; unconnected "stranger" users had to be created to test non-member paths.
- `LOAD_TEST_AUTH_BYPASS=true` is set in the dev `.env`; this is the documented fixture mechanism and is rejected by production config.

## S1-08 — engagement bypassed post visibility (fixed)

- **Location:** `backend/src/modules/content/engagement.service.ts`, `requirePost` (used by react, comment, list-comments, save, repost, share, report, mute) plus `likeComment` / `reportComment`.
- **Cause:** `requirePost` verified only that the post existed and was published. `ContentService.getPost` additionally applies `postVisibilityPredicate` (connections-only, community membership, blocks); the write paths did not.
- **Reproduction (VERIFIED, before fix):** `stranger` — who gets 404 on `GET /posts/:id` — received **201** on `POST /posts/:id/react`, `/comments`, `/save`, `/repost` for (a) a connections-only post, (b) a post inside a private community, and (c) a public post whose author had blocked them. Comments also notify the post author, so this was a harassment vector that survived blocking.
- **Fix:** `requirePost` now runs the same shared predicate for non-authors; `likeComment`/`reportComment` resolve the parent post through it.
- **Tests:** new `engagement.service.spec.ts` (11 tests: 7 write paths + likeComment + reportComment refused with 404 and no writes/events; visible post passes; author skips the extra query). Live re-run: all denied cases now 404, while the author and a connected friend still get 201.
- **Cost note:** one extra indexed `SELECT` per engagement action by a non-author.

## S1-09 — blocked user could open the blocker's profile (fixed)

`ProfileService.getProfileByUsername` now returns 404 when the connection row is `blocked` and the blocker (`requested_by`) is the profile owner; the blocker can still open the blocked user's profile to review or lift the block. 2 new tests; profile suite 84/84.

## S1-10 — privacy settings that do nothing (open)

`PUT /settings/privacy` accepts and persists `postsVisibility` (`everyone|communities|connections`), `communityVisibility` and `contactVisibility`, and `GET` returns them, but no code path reads them (grep: only `settings.service.ts`). A user who sets "posts: connections only" sees the setting saved while a stranger still sees their public posts on their profile (VERIFIED). Enforcing it needs product definitions — e.g. does `communities` mean "viewers who share a community", and does it cover the profile posts tab only or also feeds/search — so it was not guessed at. Until then the UI promises a restriction the API does not apply.
