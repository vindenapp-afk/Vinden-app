# Quality, evidence and release readiness

Reviewed **5 October 2026**. Overall status: **NOT PRODUCTION READY**. Local changes have useful scoped evidence, but no whole-application or physical-device PASS is claimed. See [PROJECT](PROJECT.md) for capability boundaries and [DEVELOPMENT](DEVELOPMENT.md) for repeatable commands.

## Evidence policy and test strategy

Separate source implementation, unit/component assertions, fixture-browser interactions, real API/SQL journeys, exports/builds, physical-device checks and production operations. A route rendering, static inventory or observed request does not prove every button or state works. Record artifact/version, environment, data isolation, actions, assertions, failures and remaining limits. An earlier passing build does not cover later source changes.

| Layer | What it establishes | What it does not establish |
|---|---|---|
| Schema/service/component tests | Validation, state transitions, callbacks and failure handling | Live providers or all cross-feature behavior |
| Testcontainers integration | Real migrations, SQL/cache/queue semantics using disposable services | Production infrastructure or live customer data |
| Fixture-browser QA | Selected rendered interactions, layout and injected failures | Live persistence or native permissions |
| Real end-to-end journeys | Actual client/API writes, reads, reload and account boundaries | Every hidden state/control unless explicitly asserted |
| Build/export | Candidate compiles and bundles | Installed device behavior, performance or deployment |
| Device/load/restore drills | Measured behavior in the recorded environment | Untested platforms, traffic or providers |

## Latest useful evidence

These are dated local observations, not a newly rerun entire backend audit:

- **5 October, mobile icons:** all 108 registry entries rendered through the actual three SVG components on light/dark backgrounds at 320, 393 and 430 pixels (216 SVGs per viewport, no collapsed geometry, horizontal overflow or runtime errors). Mobile typecheck and all design-system verification gates passed; Android/web exports completed. SVGs now resist flex shrinking and shared icon paths explicitly specify their strokes. Development-only `/dev/icons` supports phone diagnosis; this browser evidence does not establish that the reported intermittent Expo Go issue is fixed on physical Android.
- The final icon export passed home fixture interactions at 320/360/393/430 pixels (14 groups each) and comments/icon fixtures at 320/393 pixels. These checks use isolated responses, not live account persistence.

- **5 October:** browser regression suite 117 tests/31 files passed after name editing and responsive shell changes. Backend profile unit selection 59 passed; isolated profile integration suite 5 passed. It verifies trimmed names persist in profile and `/auth/me`, rejects blank first names without overwriting saved data, and permits clearing the last name. Backend/mobile typechecks and browser build passed.
- Browser shell checked after content loaded at 393 and 1440 pixels: no horizontal overflow or fake phone chrome; desktop shell 1200 pixels and auth form 460 pixels. This checks the shared shell/login, not every desktop route.
- Four real Docker-backed browser smoke checks passed for login, post creation, notification/message navigation and sign-out with old-token rejection. Earlier 31 static routes rendered without page errors; the latest repeat stopped at the local login rate limit, so it supplies no updated route acceptance.
- Expo web/Android exports passed after the session-list screen change. Responsive settings fixtures passed at 320/393 pixels for save/reload/error, privacy, notifications and lifecycle confirmations. Home fixtures covered 14 interaction groups at 320/360/393/430; comments/icons covered 320/393. Name editor changes subsequently passed TypeScript checks, but physical Android editing is not yet observed.
- Earlier isolated two-account Expo-web journeys covered signup/OTP/onboarding/profile/posting, edits, invalid input, cancel/delete and reload persistence. Email delivery was intercepted. Local SQL/object restore, upload retries, socket recovery and operation/consumer crash checks have scoped evidence in the historical audit.
- Earlier broad backend audit reported 917 unit and 182 integration passes with two opt-in skips; later focused changes have their own results. Do not add overlapping runs or present old totals as a current full candidate sweep.
- Recent worker fixes have focused tests: analytics atomic receipt/rollup, replayable deterministic ATS scoring, live search privacy and reindex retry, and guarded résumé state/outbox transitions. The résumé suite passed 10 unit and 11 jobs integration tests in its recorded run.

Full original audit records and evidence context are preserved in [HISTORY](reference/HISTORY.md). Machine inventories remain at [screen inventory](audit/screen-inventory.json), [API evidence](audit/predeployment-evidence.json), [capability inventory](development/capability-inventory.json) and [design references](design/reference-inventory.json). Their counters/statuses are source or log classifications, not acceptance coverage; timestamps may predate new routes.

## Release blockers

| Priority | Open issue / acceptance needed |
|---|---|
| High | **Partly addressed (11 Oct):** export/match-index/push/verification now use a renewed lease + post-effect completion marker, drilled with a SIGKILLed worker ([reliability audit](audit/2026-10-11-reliability.md)). Open: `work.submitted` crash window between row create and emit; at-least-once duplicates for export/push; ats-scoring/resume-parse/search-indexer own overrides not re-reviewed |
| High | Latest recorded rebuilt backend image audit had 6 high and 2 moderate dependency findings. These are advisory chains, not proven exploit paths; compatible remediation/exposure review and final-image re-audit remain open |
| High | Terms/privacy/guideline routes contain unavailable content. Approved legal text, account-data/journal retention and complete deletion acceptance are required |
| High | Real physical Android acceptance, live provider flows, staging backup/restore/rollback and representative load/soak are not complete |
| Medium | Every screen/control/state has not been tested; browser post-edit, podcast/product and preview actions remain gaps. Native/browser UI parity and full desktop/reference acceptance remain open |
| Medium | Some commit/enqueue paths, historical receipt cutover, total queue loss and ambiguous-write reconciliation remain unresolved |
| Medium | Full-history secret scanning, exhaustive resource authorization/SSRF/XSS/prompt-injection and external security assessment are not complete |
| Medium | Backup ownership, retention, RTO/RPO, alert delivery and operational responsibility need confirmed requirements and evidence |

SQL session revocation, stale-account request cancellation, live search-post authorization and selected atomic receipts are implemented fixes. Offline logout cannot prove a server revocation succeeded; legacy session rollout and duplicate external provider calls remain risks. Receipt/journal cleanup must not delete entries while uncertain operations/events can replay.

## Critical journeys and regression checklist

Use isolated data and at least two accounts. Test from the visible UI, then verify authoritative data/reload and related screens.

- [ ] Signup/OTP/resend/reset; valid/invalid inputs, cooldown, abuse limits, interrupted onboarding and returning login.
- [ ] Expired/revoked sessions, offline startup, transient auth failure, logout/login account switching, stale requests and socket isolation.
- [ ] Profile name/avatar/cover/about/skills/links; validate/save/cancel/reload; feed/conversation/profile reflect the same identity.
- [ ] Create/edit/delete supported content; visibility, blank input, duplicate taps/retries/concurrency and cross-account access; update feed/profile/community/search.
- [ ] Reactions/comments/saves/reposts/vouches; success, failed-write rollback, pagination, empty/error/loading and refresh.
- [ ] Community joining/invites/private access/admin roles/moderation and membership changes across features.
- [ ] Event discovery/filter/hosting/edit/RSVP/capacity/waitlist/calendar/timezone; correct View All/detail destinations.
- [ ] Work evidence submission/status/retry/publication, AI failure, score display and blocked/private viewer boundaries.
- [ ] Jobs/preferences/save/apply/résumé replacement, closed/duplicate applications, recruiter permissions, applicants and interviews.
- [ ] Message send/read/unread/history, reconnect, participant removal/block, notification destinations and preference-to-delivery integration.
- [ ] Account settings/privacy/export/delete grace-period cancel/finalization; session list and self-revocation recovery.
- [ ] Every back/close/cancel/save/delete/edit/search/filter/sort/confirm link has the correct effect; no dead/placeholder/unrelated action is counted as accepted.
- [ ] Reload restores saved data, errors offer useful recovery, writes retain ownership and no runtime/API failures go unnoticed.

## Security, recovery and operational checks

Validate object access using owner/stranger/blocked/member/admin/recruiter cases. Test request-body validation, idempotency payload mismatch/scope, secret/header redaction, upload ownership and signed-host constraints. Review rendered rich content and outbound URLs. Keep AI service tokens/provider keys server-side; do not regard local example secrets as deployment configuration.

Failure drills should force network loss, upload expiry, queue restart, worker death before/after commit, provider timeout, failed jobs and reconnection. Inspect durable source/outbox/receipt state before replaying. Historical events predate new SQL receipts: rollout must reconcile prior effects rather than mass-replay based only on old Redis markers. Do not claim exactly-once external email/push/provider delivery.

A local restore smoke compared restored user/post/message/operation/outbox records and object bytes. Provider-backed PITR/backup schedules, access controls and production rollback were not demonstrated. A written playbook or Terraform resource is not evidence of an executed drill.

## Performance, design and accessibility

Typography follow-up on 5 October: browser font faces now map explicitly to regular 400, medium 500, semibold 600 and bold 700, replacing the incorrect semibold-as-600–900 range. Expo registers the matching bold face alongside its existing aliases. Browser feed author names use 16px medium to match Expo; settings titles use medium. Font assets are rebuilt consistently for both clients. Chromium verified all four faces load and produce distinct text metrics; seven focused feed/auth/settings regressions, mobile typecheck, web build and Expo web/Android exports passed. This is a scoped typography correction, not every-screen or physical-device acceptance. Licensed Graphik remains unavailable.

Targets: initial usable screen **under 1 second**, common local interactions **100–200 ms or faster where practical**. Measure cold/warm p50/p95/p99 separately with documented device/network/data size and actual readiness criteria; do not confuse build duration or locator polling with screen latency.

Earlier Chromium production-Expo fixtures with 120 ms simulated API delay recorded 30 cold samples across ten screens at 348–701 ms, cached navigation 37–41 ms and edits/toggles 8–40 ms. Another benchmark had a 2471 ms cold outlier. These differing environments/methods do not establish dependable real-user sub-second performance. Physical Android, populated production data, writes and live providers remain unmeasured.

Implemented optimizations include concurrent independent reads, stable query selectors, cancellation/deadlines, virtualized selected lists and local/vector icon fallbacks. The browser's reference-icon subset reduced its recorded chunk from 53.62 KB to 14.24 KB gzip; no corresponding device latency improvement is claimed. Shared CSS/entry size, fan-out reads and AI quotas still need profiling. Cost and capacity at 1K–1M users are unknown without traffic/provider measurements; historical price estimates are not current quotes.

Compare both clients with approved reference assets, including overlays and loading/empty/error/offline states. Check narrow and desktop widths, long names/content, media aspect ratios and scroll/keyboard behavior. Graphik files are absent; Inter is a fallback. Token/spec verification does not establish whole-screen visual fidelity.

Accessibility checks: semantic buttons/labels, keyboard order/activation, focus return/traps, contrast, screen-reader announcements, reduced motion, large text and 44-point touch targets. Fixed profile/text controls and contrast gates have scoped tests; no application-wide accessibility certification is claimed.

## Release checklist

- [ ] Close high-priority blockers and record remaining accepted risks with owners.
- [ ] Run relevant regressions plus full critical journeys against the **final** candidate; preserve failures and skips.
- [ ] Verify physical Android Expo Go/native permissions, lifecycle and performance; verify responsive browser states.
- [ ] Rebuild/re-audit final API/client artifacts and record immutable digests/migration versions; earlier image boot evidence predates worker fixes.
- [ ] Validate production environment separation, auth/CORS/storage/provider settings and secret handling.
- [ ] Review Terraform plan and compatible migration/receipt cutover; obtain authorization before production actions.
- [ ] Execute isolated provider-backed backup/restore and application rollback drills; measure agreed RTO/RPO.
- [ ] Run representative load/soak and queue/provider failure drills; verify alerts reach a responsible owner.
- [ ] Obtain legal/product/security acceptance and explicit deployment approval.

Passing local tests does not authorize deployment. Current verdict remains **NOT PRODUCTION READY**.
