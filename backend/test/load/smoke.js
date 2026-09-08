// CI smoke profile (Stage 10 WS6.1).
//
// 10 VUs for 1 minute across the read paths. This is a REGRESSION gate, not a
// capacity test — it will not find the load ceiling, and it is not meant to.
// What it catches is the change that turns a keyset into a full scan or adds an
// N+1 to a card hydrator, which shows up as a p95 blowout even at 10 VUs.
//
// Runs against a locally-started API in CI, so the absolute numbers are softer
// than production's NFR (a GitHub runner is not a Fargate task). The thresholds
// below are set to catch order-of-magnitude regressions without flapping on
// runner noise.

import http from 'k6/http';
import { group } from 'k6';
import { BASE_URL, LOAD_USERS } from './lib/config.js';
import { withAuth } from './lib/auth.js';
import { checkOk } from './lib/checks.js';
import { startIteration, paceTo, pacingFor } from './lib/pace.js';

// Six requests per iteration, paced to a wall-clock target so the per-user
// request rate stays inside the 100 req/60s limit no matter how fast the API
// answers. See lib/pace.js for why a fixed sleep() is not enough.
const REQUESTS_PER_ITER = 6;
const ITERATION_MS = pacingFor(REQUESTS_PER_ITER);

export const options = {
  scenarios: {
    smoke: {
      executor: 'constant-vus',
      vus: 10,
      duration: '1m',
      tags: { scenario: 'smoke' },
    },
  },
  thresholds: {
    // Deliberately looser than the production NFR (p95<300): a shared CI runner
    // with a cold cache and a co-located Postgres is not the target hardware.
    // Tightening this to the real NFR would produce a permanently flaky gate.
    'http_req_duration{scenario:smoke}': ['p(95)<1500'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    // Being throttled at all means the pacing above is wrong.
    rate_limited: ['count<10'],
  },
};

export default function () {
  const start = startIteration();
  const opts = withAuth({ tags: { scenario: 'smoke' } });

  group('reads', () => {
    checkOk(http.get(`${BASE_URL}/feed/home?limit=20`, opts), 'feed 200');

    checkOk(
      http.get(`${BASE_URL}/works/feed?scope=discover&sort=recommended&limit=20`, opts),
      'works feed 200',
    );

    checkOk(http.get(`${BASE_URL}/notifications?limit=20`, opts), 'notifications 200');

    checkOk(http.get(`${BASE_URL}/connections?limit=20`, opts), 'connections 200');

    checkOk(http.get(`${BASE_URL}/jobs?limit=20`, opts), 'jobs 200');

    const target = `loadtest_${(__VU + __ITER) % LOAD_USERS}`;
    checkOk(http.get(`${BASE_URL}/profiles/${target}`, opts), 'profile 200');
  });

  paceTo(start, ITERATION_MS);
}
