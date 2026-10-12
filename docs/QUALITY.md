# Quality, evidence and release readiness

Reviewed **12 October 2026**. Overall status: **NOT PRODUCTION READY**. The October audit closed the highest-severity security and reliability defects and proved them with drills (see [AUDIT-2026-10](audit/AUDIT-2026-10.md)); what remains is acceptance that needs real devices, real infrastructure and product/legal input. See [PROJECT](PROJECT.md) for capability boundaries and [DEVELOPMENT](DEVELOPMENT.md) for repeatable commands.

## Evidence policy and test strategy

Separate source implementation, unit/component assertions, fixture-browser interactions, real API/SQL journeys, exports/builds, physical-device checks and production operations. A route rendering, a static inventory or an observed request does not prove every button or state works. Record artifact/version, environment, data isolation, actions, assertions, failures and remaining limits. An earlier passing build does not cover later source changes.

| Layer | What it establishes | What it does not establish |
|---|---|---|
| Schema/service/component tests | Validation, state transitions, callbacks, failure handling | Live providers or cross-feature behaviour |
| Testcontainers integration | Real migrations, SQL/cache/queue semantics on disposable services | Production infrastructure or customer data |
| Fixture-browser QA | Selected rendered interactions, layout, injected failures | Live persistence, native permissions |
| Real end-to-end journeys (`stack smoke`) | Actual client/API writes, reads, uploads, sockets through the edge | Every hidden state/control unless asserted |
| Fault drills (`stack chaos`) | Behaviour of the recorded topology under a named fault | Other faults, other hardware, real traffic |
| Build/export | Candidate compiles and bundles | Installed-device behaviour, performance, deployment |

## Current evidence (12 October 2026)

| Suite | Result |
|---|---|
| Backend unit (`npm test`) | 82 suites / 1 048 tests pass; typecheck clean; lint 0 errors |
| Backend integration (Testcontainers) | 22 suites / 200 tests (2 skipped) pass, incl. two browser signup→posting journeys; re-export the Expo web bundle first |
| AI service | 168 tests pass (run in a throw-away container) |
| Frontend | 137 tests pass; build and lint clean; axe 0 violations on 24 routes × 2 widths |
| Mobile | typecheck clean; web/Android exports pass |
| Full stack (`stack smoke`) | 13/13 end-to-end checks |
| Fault drills | api kill, worker kill, cache/queue Redis, MinIO, AI, Postgres, queue loss + replay, backup→restore: all as recorded in the audit |
| Terraform | `fmt`, `validate` (both environments), tfsec HIGH+ clean — **never planned or applied** |

UI evidence from 5 October (108 registry icons at 320/393/430 px, home/comments fixtures, typography weights, name editor) stands for the code paths it covered; the intermittent Expo Go icon report is **not** confirmed fixed on a physical Android device.

## Release blockers

| Priority | Open issue / acceptance needed |
|---|---|
| High | **Legal content:** terms/privacy/guideline routes contain unavailable content. Approved legal text, account-data/journal retention and complete deletion acceptance are required |
| High | **Real devices and providers:** physical Android acceptance, live provider flows (Groq, Pinecone, FCM, SMTP), screen-reader testing |
| High | **AWS is unproven:** infrastructure is written and validated but has never been applied; staging deploy, RDS snapshot/PITR restore, rollback and alarm-delivery drills outstanding ([AWS runbook](deployment/aws.md)) |
| High | **Capacity:** no load/soak on production-size compute; laptop p95 332 ms vs the 300 ms target |
| Medium | **Media safety:** uploads are type/size checked but not malware-scanned or re-encoded (post-processing worker is a stub) |
| Medium | **Coverage:** every screen/control/state is not tested; notifications, works vouches/shares, moderation actions and event attendee lists were not authorization-swept; native/browser parity unaccepted |
| Medium | **Duplicates:** push and export are at-least-once (a crash between effect and marker can repeat them); provider calls may repeat after crashes |
| Medium | **Operations:** backup ownership, retention, RTO/RPO, on-call routing and alert delivery are unconfirmed; external security assessment not done |
| Low | Open product choices in [DECISIONS](DECISIONS.md#open-decisions) (private-community preview, tap-target size, ranking/verification caches) |

**Closed by the audit (verified):** pre-effect Redis claims (worker-death loss), `work.submitted` crash window, queue-Redis loss recovery, dependency outages turning into 401/hangs, engagement and connection authorization gaps, socket outliving session, SSRF rebinding, unenforced privacy audiences, 30-day sessions, unbounded LLM output, outbox growth, full-history secret scan. Receipt/journal cleanup must still not delete rows while uncertain operations can replay.

## Critical journeys and regression checklist

Use isolated data and at least two accounts. Test from the visible UI, then verify authoritative data, reload and related screens. Unchecked items have not been accepted end to end.

- [ ] Signup/OTP/resend/reset; invalid input, cooldown, abuse limits, interrupted onboarding, returning login.
- [ ] Expired/revoked sessions, offline startup, transient auth failure, account switching, stale requests, socket isolation.
- [ ] Profile name/avatar/cover/about/skills/links; feed, conversation and profile show the same identity.
- [ ] Create/edit/delete content; visibility, blank input, duplicate taps/retries, cross-account access.
- [ ] Reactions/comments/saves/reposts/vouches; failed-write rollback, pagination, empty/error/loading.
- [ ] Community join/invite/private access/roles/moderation across features.
- [ ] Event discovery/hosting/RSVP/capacity/waitlist/calendar/timezone.
- [ ] Work evidence submission/status/retry/publication, AI failure, blocked/private viewers.
- [ ] Jobs/preferences/save/apply/résumé replacement; recruiter permissions, applicants, interviews.
- [ ] Message send/read/history, reconnect, participant removal/block, notification destinations.
- [ ] Settings/privacy/export/delete grace-period cancel/finalization; session list and self-revocation.
- [ ] Every back/close/cancel/save/delete/edit/search/filter/sort/confirm control has the correct effect.
- [ ] Reload restores saved data; errors offer recovery; no unnoticed runtime/API failures.

## Release checklist

- [ ] Close High blockers and record accepted risks with owners.
- [ ] Run the regression checklist plus the full backend/integration/stack suites against the **final** candidate; preserve failures and skips.
- [ ] Physical Android (Expo Go/native permissions, lifecycle, performance) and responsive browser states.
- [ ] Rebuild and re-audit API/client images; record immutable digests and migration versions.
- [ ] Validate production environment separation, auth/CORS/storage/provider settings and secret handling (the config guard refuses unsafe combinations at boot).
- [ ] Review the Terraform plan; obtain authorization before production actions.
- [ ] Provider-backed backup/restore and application rollback drills; measure agreed RTO/RPO.
- [ ] Load/soak at production sizes; queue/provider failure drills; alerts reach a responsible owner.
- [ ] Legal/product/security acceptance and explicit deployment approval.

Passing local tests does not authorize deployment. Current verdict remains **NOT PRODUCTION READY**.
