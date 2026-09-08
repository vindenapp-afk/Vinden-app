// Shared configuration for the k6 suite (Stage 10 WS6.1).
//
// Plain JS, no bundler, no npm dependency — k6 runs its own JS runtime and the
// scripts are executed straight out of this directory by the `grafana/k6`
// Docker image. Nothing here may `require()` anything from the repo's
// node_modules.

/** Base URL of the API under test, including the /api/v1 prefix. */
export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api/v1';

/** Origin without the API prefix — the Socket.IO endpoint lives at the root. */
export const WS_URL = __ENV.WS_URL || BASE_URL.replace(/\/api\/v1\/?$/, '').replace(/^http/, 'ws');

/** How many seeded load users exist (scripts/seed-load-users.ts). */
export const LOAD_USERS = Number(__ENV.LOAD_USERS || 50);

/** Group conversation every seeded user belongs to. Required by messaging.js. */
export const CONVERSATION_ID = __ENV.LOAD_CONVERSATION_ID || '';

/** Applies to every scenario. */
const COMMON_THRESHOLDS = {
  // Under 0.1% of requests may fail, across everything.
  http_req_failed: ['rate<0.001'],
  checks: ['rate>0.99'],
  // Throttling is correct behaviour, but a scenario that trips it is driving a
  // single synthetic user harder than any real one — its latency numbers then
  // describe a throttle queue, not the endpoint. Pace the scenario down rather
  // than raising this. See lib/checks.js and lib/pace.js.
  rate_limited: ['count<50'],
};

/** Per-scenario latency budgets, from the Stage 10 NFRs. */
const DURATION_BUDGET = {
  feed: 300,
  profile: 300,
  works: 300,
  messaging: 300,
  write: 600, // writes carry an event fan-out, so a wider budget than reads
};

/**
 * Thresholds for one scenario.
 *
 * Scoped per scenario rather than shared wholesale, for two reasons. First, k6
 * REJECTS a threshold naming a metric the script never defines — a single
 * shared object listing `message_e2e_ms` makes every non-messaging script fail
 * to start. Second, tagging the duration threshold to the running scenario
 * keeps one slow endpoint from hiding inside another's headroom in an
 * aggregate percentile.
 *
 * `extra` is for metrics the script defines itself (e.g. messaging's
 * `message_e2e_ms`).
 */
export function thresholdsFor(scenario, extra = {}) {
  const budget = DURATION_BUDGET[scenario];
  return {
    ...COMMON_THRESHOLDS,
    ...(budget ? { [`http_req_duration{scenario:${scenario}}`]: [`p(95)<${budget}`] } : {}),
    ...extra,
  };
}

/** Ramp profile shared by the full-suite scenarios. */
export const STAGES = {
  smoke: [{ duration: '1m', target: 10 }],
  load: [
    { duration: '2m', target: 50 },
    { duration: '5m', target: 200 },
    { duration: '2m', target: 0 },
  ],
};

/** `smoke` (CI, 10 VU × 1m) or `load` (the real run). */
export const PROFILE = __ENV.PROFILE || 'smoke';

export function stages() {
  return STAGES[PROFILE] || STAGES.smoke;
}
