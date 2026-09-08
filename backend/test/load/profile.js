// Profile read (Stage 10 WS6.1).
//
// Every VU reads a DIFFERENT profile each iteration rather than its own. Reading
// your own profile is the easy case — it is one row, usually cached, and a
// suite built that way reports a p95 the real product never sees. Visiting a
// stranger's profile pulls the visibility predicate, the experience/education/
// skill fan-out, and the posts tab.

import http from 'k6/http';
import { group } from 'k6';
import { BASE_URL, LOAD_USERS, thresholdsFor, stages } from './lib/config.js';
import { withAuth } from './lib/auth.js';
import { checkOk } from './lib/checks.js';
import { startIteration, paceTo, pacingFor } from './lib/pace.js';

const REQUESTS_PER_ITER = 4;
const ITERATION_MS = pacingFor(REQUESTS_PER_ITER);

export const options = {
  scenarios: {
    profile: {
      executor: 'ramping-vus',
      stages: stages(),
      tags: { scenario: 'profile' },
    },
  },
  thresholds: thresholdsFor('profile'),
};

export default function () {
  const start = startIteration();
  const opts = withAuth({ tags: { scenario: 'profile' } });

  // Spread targets across the whole seeded set so no single row becomes a
  // synthetic hot key.
  const target = `loadtest_${(__VU * 7 + __ITER) % LOAD_USERS}`;

  group('profile', () => {
    checkOk(http.get(`${BASE_URL}/profiles/${target}`, opts), 'profile 200');
    checkOk(http.get(`${BASE_URL}/profiles/${target}/posts?limit=20`, opts), 'profile posts 200');
  });

  group('notifications', () => {
    // The other screen a user opens constantly; shares the profile budget.
    checkOk(http.get(`${BASE_URL}/notifications?limit=20`, opts), 'notifications 200');
    checkOk(http.get(`${BASE_URL}/notifications/unread-counts`, opts), 'unread counts 200');
  });

  paceTo(start, ITERATION_MS);
}
