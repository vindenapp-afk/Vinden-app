# Quality, evidence and release readiness

Reviewed **12 October 2026**. Overall status: **NOT PRODUCTION READY**. The October audit closed the highest-severity security and reliability defects and proved them with drills (see [AUDIT-2026-10](audit/AUDIT-2026-10.md)); what remains is acceptance that needs real devices, real infrastructure and product/legal input. See [PRD](PRD.md) for capability boundaries and [DEVELOPMENT](DEVELOPMENT.md) for repeatable commands.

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
| Terraform | `fmt`, `validate` (both environments) and tfsec HIGH+ clean. **Staging** was planned and applied on 15 Oct 2026; **production** has never been planned or applied |

UI evidence from 5 October (108 registry icons at 320/393/430 px, home/comments fixtures, typography weights, name editor) stands for the code paths it covered; the intermittent Expo Go icon report is **not** confirmed fixed on a physical Android device.

## Release-bundle guards

`EXPO_PUBLIC_*` and `VITE_*` values are compiled into the JavaScript bundle, so a release built on a machine with a dev token or a LAN API URL in its environment ships them. Both clients read their dev token only in development builds (see [DEVELOPMENT](DEVELOPMENT.md#mobile-expo-go-on-a-physical-phone-default)), and CI checks both production bundles.

**Web (Frontend job, since #17):** builds with a sentinel `VITE_DEV_TOKEN` and a CI API URL. It fails if the sentinel is in the output, or if the API URL is **missing** (proving the build saw the environment). `frontend/src/utils/config.test.js` covers development versus production behaviour.

**Mobile (Mobile job, since #15):**
- `scripts/mobile/check-release-bundle.mjs` (7 `node --test` cases) runs in the CI Mobile job. It makes a production Android export (`--no-bytecode --clear`) with a **sentinel** token and a CI API URL, then fails if any of these hold:
  - the sentinel is present;
  - the URL is missing;
  - `http://localhost:<port>` (React Native's own `:8081` constant excepted), `10.0.2.2` or a plain-HTTP private-LAN host appears;
  - only Hermes bytecode is present, since its strings aren't reliably searchable.

Evidence, 15 Oct 2026:
- The guard **fails** on a pre-fix export and **passes** on the fixed one.
- A Gradle release build of the fix runs on an emulator, and its Hermes bundle contains the staging host but not the sentinel.

Never use a real token for this check.

## Manual QA and reliability tools

These scripts are run by hand; CI does not use them. They record evidence in `.local/` and need the services they test (a stack, a browser, Docker).

| Script | Purpose |
|---|---|
| `scripts/qa/audit-controls.cjs` | Inventory of interactive controls (coverage list, not test evidence) |
| `scripts/qa/{home,comments,settings,performance}-browser.cjs` | Playwright fixture checks (layout, interactions, injected failures, paint timings); not live persistence |
| `scripts/qa/icons-browser.cjs` | Playwright check of the real mobile SVG icons in the Expo web development gallery |
| `scripts/qa/screen-inventory.cjs`, `design-reference-inventory.cjs` | Static route/overlay discovery and design-reference inventory (source evidence, not visual QA) |
| `scripts/qa/web-reference-icons.cjs` | Regenerates the browser icon set from the Expo icon paths (browser-used icons only) |
| `scripts/qa/predeployment-evidence.cjs` | Read-only source/test evidence collection; never reads environment values |
| `scripts/qa/release-image.cjs` | Production-mode boot gate for the API image against disposable Postgres/Redis |
| `scripts/qa/compress-web-fonts.py` | Rebuilds lossless WOFF font assets (needs `fonttools`) |
| `scripts/reliability/{inventory,build-rollback,check-docker-image}.cjs` | Reliability inventory, rollback-build and Docker-image checks |

## Release blockers

| Priority | Open issue / acceptance needed |
|---|---|
| High | **Legal content:** terms/privacy/guideline routes contain unavailable content. Approved legal text, account-data/journal retention and complete deletion acceptance are required |
| High | **Real devices and providers:** physical Android acceptance, live provider flows (Groq, Pinecone, FCM, SMTP), screen-reader testing |
| High | **AWS is only partly proven:** staging has run since 15 Oct 2026 (smoke audit 15 Oct: pass with known issues; the report was removed 24 Oct 2026 and is in git history). The fail-closed CORS fix (`afbd32c`) is built but **not yet deployed** to staging, so its Socket.IO still accepts any `Origin`. Production has never been applied. RDS snapshot/PITR restore, rollback and alarm-delivery drills are outstanding ([AWS runbook](deployment/aws.md)) |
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
