# Screen performance targets

4 October 2026. Targets: initial usable screen under 1,000ms; common local interactions under 200ms, preferably under 100ms.

## Implementation

- Start session validation while fonts load. Keep route guards and push registration behind font readiness to avoid navigating before the router mounts.
- Bundle losslessly compressed web fonts: 491,800 bytes instead of 1,028,932 bytes, a 52% reduction. All glyphs and the existing font appearance are retained. Native continues using the original Inter TTFs. The OFL license and rebuild script are included.
- Fetch joined/recommended community lists concurrently. Prefetch post details during render before suspending on the comment list, so the two requests start together. Cache keys, infinite pagination, mutation invalidation and account isolation are preserved.
- Use stable selectors for Home, comments, jobs, events and work so query observers reuse mapped data when the underlying response is unchanged. Memoize shared vector icons and community filtering; membership lookup uses a Set.
- Virtualize Community discovery: the 1,000-card benchmark initially mounts ten cards rather than all cards. Home, comments and messages already use virtualized lists. This pass does not establish long-list acceptance for every other screen.
- Post options remain inline SVGs with no font/image loading dependency. Reaction artwork now has immediate local fallbacks while images load or if loading fails.

## Final results

See [the measured results](performance-results.json). Chromium at 393x852, production Expo web export, fresh browser contexts, three cold runs per route, isolated empty-data fixtures with **120ms delay per API response**. Readiness is timestamped inside the page at two animation frames after usable screen content appears; test-runner locator polling is excluded.

| Measurement | Observed | Target |
| --- | --- | --- |
| Ten screens, 30 cold-load samples | 348–701ms | under 1,000ms |
| Cached Account navigation | 37–41ms, zero API requests | under 200ms |
| First Account navigation | 605ms | under 1,000ms |
| Account field edits | 8–15ms | under 200ms |
| Notification toggles | 21–40ms | under 200ms |
| Search across 1,000 communities | 14ms; ten cards initially rendered | under 200ms |

Screens measured: Home, Community, Events, Work, Jobs, Account, Privacy & Visibility, Notifications, Data & Legal, and Comments. Independent community/post-thread requests started within the same millisecond in this run. All three web font faces loaded. Anonymous private-route startup with delayed fonts passed without exposing account fields or producing runtime errors.

Functional regression: 106 frontend tests passed with CI's single-worker configuration; Home's 14 interaction groups passed at 393px; comments and inline-icon checks passed at 320px and 393px; mobile typecheck and web/Android exports passed. An earlier concurrent regression run timed out under CPU contention; its failures were not counted as passes. Earlier wall-clock benchmark artifacts included locator polling overhead and are superseded by in-page paint measurements.

These figures are **not** a guarantee for all 69 routes, populated production data, physical Android startup, slow networks, file uploads, external providers or server-backed writes. Real-device profiling, representative large datasets in other list screens and production-network measurements remain required. Development Metro compilation is separate from screen rendering and will exceed this budget on a cold rebuild.

## Repeat the checks

Export Expo web to `.local/reliability/performance-web`, then run `scripts/qa/performance-browser.cjs` with `QA_PERF_WEB_DIR=.local/reliability/performance-web` and `QA_PERF_REPORT=acceptance-final.json`. `QA_API_LATENCY_MS` controls the simulated API delay. Run timing checks separately from builds/tests for meaningful comparisons. The fixture tests do not modify working backend accounts.

Rebuild fonts using `python scripts/qa/compress-web-fonts.py` with fonttools installed. No font conversion tool is required at app runtime.
