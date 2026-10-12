# Production-readiness audit — execution plan

Started 11 Oct 2026. Rule: each step is *test → fix → re-test → record*. Status is updated as work lands; evidence goes in `docs/audit/<date>-*.md`. Nothing is claimed that was not run.

Legend: `[x]` done, `[~]` in progress, `[ ]` pending, `[?]` needs a decision from the owner.


## Result summary (11 Oct 2026)

Reports: [security](2026-10-11-security-slice-1.md) · [design/a11y/responsive](2026-10-11-design-a11y-responsive.md) · [performance/cost](2026-10-11-performance-cost.md) · [reliability](2026-10-11-reliability.md)

| # | Sev | Defect found → fixed | How verified |
|---|---|---|---|
| 1 | P1 | Any user could delete anyone's pending/accepted connection (`decline`/`withdraw` skipped the party check) | live exploit before/after; 5 unit tests |
| 2 | P1 | Any user could react/comment/save/repost/report posts they could not read (connections-only, private community, blocked author) | live exploit before/after; 11 unit tests |
| 3 | P1 | DB outage returned **401** → SPA clears the session → mass sign-out on a blip; now 503 | live drill before/after; 7 tests |
| 4 | P1 | Cache-Redis outage hung **every** request > 15 s; limiter silently failed open and login brute-force protection was off without a signal | live drill before/after; 11 tests |
| 5 | P1 | Worker death mid-handle lost export/match-index/push/verification events permanently | SIGKILL drill against real BullMQ/Redis; 8 tests |
| 6 | P2 | Live sockets survived logout/revoke/account-deletion; removed members stayed in the typing room | live check; 7 tests |
| 7 | P2 | DNS-rebinding window in link-preview SSRF guard | 50 tests + live blocked/allowed probes |
| 8 | P2 | LLM completions had no `max_tokens` | AI-service suite 165/165 |
| 9 | P3 | Blocked user could open the blocker's profile | live + 2 tests |
| 10 | P2 (a11y) | 60 contrast failures (bottom nav), 8 pages without `<h1>`, 1 unnamed control | axe 60→0 across 24 routes × 2 widths |
| 11 | P3 | Client never reconnected after a server-initiated socket close; heartbeat not restarted on reconnect (presence lapsed) | 4 new tests |

**Follow-ups closed 11 Oct (second pass):** `work.submitted` crash window (row + outbox in one transaction); WS handshake classifies dependency errors; `/ready` probe deadlines (queue-Redis down no longer hangs it); storage failures → 503 in ~6 s instead of a 63 s misleading 400; LLM token-usage telemetry; "More options for …" accessible names; keyboard/motion/reflow audit; Testcontainers integration suite green (22/22 suites after re-exporting the Expo bundle); three self-overriding consumers reviewed (replay-safe).

**Open — owner decisions (details + recommendations: [DECISIONS-NEEDED.md](DECISIONS-NEEDED.md)):** JWT lifetime 30 d (S1-03); `postsVisibility`/`communityVisibility`/`contactVisibility` settings enforced nowhere (S1-10); private-community name/description visible to all users (S1-04); tap targets < 44 px vs Figma fidelity; `/works/feed` ranking cache (P-1); verification result cache (P-3).
**Open — engineering:** `work.submitted` crash window; WS handshake maps dependency errors to "invalid token"; backend integration suite not run in this pass; keyboard/focus/zoom/reduced-motion/screen-reader audit; native app (`mobile/`) not audited in a browser/device; cost model (needs measured tokens); AI timeout/MinIO/queue-Redis drills.
**Hygiene:** ~280 files from before this audit remain uncommitted and unreviewed here.

## Track A — Security (slice 1 follow-ups)
- [x] A1 Authorization/IDOR sweep, JWT attacks, rate limits, headers (report 2026-10-11-security-slice-1)
- [x] A2 Fix connection decline/withdraw IDOR
- [x] A3 Close DNS-rebinding TOCTOU in link-preview (undici 7.30.0 connect-time lookup + literal-IP guard) — 50 tests
- [x] A4 Websocket: sockets now carry sessionId; logout/revoke/account-deletion disconnect them; removed members leave typing room — live-verified
- [~] A5 Upload path: ownership + type/size re-validation on `complete` verified by unit tests; live PUT blocked by stale LAN presign host (NOT VERIFIED live)
- [~] A6 Remaining controllers (still TODO: notifications/works-vouches/moderation actions/event attendee lists): DONE engagement visibility (P1, fixed), block enforcement, privacy redaction; TODO notifications, works vouches/shares, reports/moderation actions, events attendee lists
- [x] A6b `postsVisibility`/`communityVisibility` enforced on profile posts, activity timeline and search (12 Oct); feeds unchanged by choice; `contactVisibility` has no surface
- [x] A7 Session lifetime 7 d with sliding renewal (12 Oct), verified live
- [x] A8 Dependency triage: all 20 highs are Expo/Metro build tooling or frontend `source-map-js` (build-time DoS); backend runtime has none; root overrides pinned

## Track B — Correctness and code health
- [x] B1 Frontend lint: fixed ref-write-in-render in useSocketEvent; remaining oxlint items judged advisory (HostEventScreen `Date` is intentionally re-evaluated per render)
- [ ] B2 Backend: jest "worker failed to exit" leak (`--detectOpenHandles`) — not investigated
- [ ] B3 Test speed: vitest jsdom per-file cost
- [ ] B4 Dead code (`textToPortfolioBlocks`), stale comments (Clerk names) — only where trivially safe

## Track C — Product/UX/design (browser, real viewports)
- [x] C1 Playwright smoke 4/4 against live stack
- [x] C2 24 routes × 8 viewports: no overflow; tap-target report (docs/audit/2026-10-11-design-a11y-responsive.md)
- [ ] C3 State sweep: loading / empty / error / offline for each data screen
- [x] C4 axe 0 violations; keyboard/focus/motion/reflow audited (no defects beyond repeated "More" names, fixed); screen-reader NOT VERIFIED
- [x] C5 Fixes applied and sweep re-run (before/after table in report)

## Track D — Performance and cost
- [x] D1 API latency baseline (docs/audit/2026-10-11-performance-cost.md); populated conversations/notifications/events NOT MEASURED
- [~] D2 Index review for works feed done (no new index needed); EXPLAIN on search/conversations TODO (needs populated fixture)
- [x] D3 LLM inventory + max_tokens cap (fixed); token-level cost model NOT produced (no measured tokens)
- [x] D4 Bundle baseline recorded (main 104 kB gzip); no regression from audit changes

## Track E — Reliability (QUALITY.md blockers)
- [x] E1 Redis pre-effect claims: 4 affected consumers fixed (lease + post-effect marker), SIGKILL drill recovered; follow-ups listed in reliability report
- [x] E2 Drills: Redis down (3 stacked defects fixed), Postgres down (401→503 fixed), worker SIGKILL (E1). AI timeout, queue Redis, MinIO, WS gateway NOT drilled

## Track F — Close-out
- [x] F1 Final run: backend typecheck clean, lint 0 errors, **1004/1004** unit tests (79 suites); frontend **134/134**, build OK; mobile typecheck clean; AI service 165/165. Backend *integration* suite (Testcontainers) NOT run
- [ ] F2 Group the ~280 uncommitted files into logical commits (no Claude attribution) — on owner's go-ahead
- [ ] F3 Final report + scorecard + verdict
