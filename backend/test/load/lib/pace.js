// Iteration pacing (Stage 10 WS6.1).

import { sleep } from 'k6';

/**
 * Every route is guarded by `RateLimitInterceptor` at 100 req/60s **per user**,
 * and each VU authenticates as one user — so a scenario has to bound its own
 * request rate or it spends the run measuring a throttle queue.
 *
 * Pacing with a fixed `sleep()` does not do that, because iteration duration is
 * `sleep + however long the API took`. Speed the API up and iterations get
 * shorter, request rate goes UP, and a suite that was inside the limit silently
 * falls outside it. (That is not hypothetical: it happened here the moment a
 * dev-only tracing bottleneck was removed and p95 dropped 15×.)
 *
 * So pace to a wall-clock target instead. `startIteration()` at the top,
 * `paceTo(start, ms)` at the bottom, and the iteration takes the same time
 * regardless of how fast the server answered.
 */
export function startIteration() {
  return Date.now();
}

/**
 * Sleeps until `targetMs` have elapsed since `start`. If the iteration already
 * overran, returns immediately — the API is slower than the model assumed, and
 * the rate limit is not the binding constraint anyway.
 */
export function paceTo(start, targetMs) {
  const remaining = targetMs - (Date.now() - start);
  if (remaining > 0) sleep(remaining / 1000);
}

/**
 * Iteration duration (ms) that keeps one user under `limitPerMin` while issuing
 * `requests` calls per iteration, with 40% headroom so a burst or a retry does
 * not tip it over.
 */
export function pacingFor(requests, limitPerMin = 100) {
  const safeRate = limitPerMin * 0.6; // requests/min we allow ourselves
  return Math.ceil((requests / safeRate) * 60_000);
}
