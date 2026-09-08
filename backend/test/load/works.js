// Works feed (Stage 10 WS6.1).
//
// The `recommended` ranker is the expensive read in the product: it pulls a
// 500-row pool, scores it in TS, diversifies, then hydrates a page. Its cost is
// dominated by the pool scan, so this scenario deliberately exercises
// `recommended` more than the cheap SQL keyset sorts — measuring `newest` and
// calling the works feed fast would be measuring the wrong query.

import http from 'k6/http';
import { group } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE_URL, thresholdsFor, stages } from './lib/config.js';
import { withAuth } from './lib/auth.js';
import { checkOk, checkList } from './lib/checks.js';
import { startIteration, paceTo, pacingFor } from './lib/pace.js';

const REQUESTS_PER_ITER = 4;
const ITERATION_MS = pacingFor(REQUESTS_PER_ITER);

const recommendedDuration = new Trend('works_recommended_ms', true);

export const options = {
  scenarios: {
    works: {
      executor: 'ramping-vus',
      stages: stages(),
      tags: { scenario: 'works' },
    },
  },
  thresholds: thresholdsFor('works'),
};

const SCOPES = ['discover', 'following', 'communities'];

export default function () {
  const start = startIteration();
  const opts = withAuth({ tags: { scenario: 'works' } });

  group('works recommended', () => {
    const scope = SCOPES[__ITER % SCOPES.length];
    const res = http.get(
      `${BASE_URL}/works/feed?scope=${scope}&sort=recommended&limit=20`,
      opts,
    );
    recommendedDuration.add(res.timings.duration);

    const ok = checkList(res, 'works feed 200', 'items');

    // Page two: the recommended cursor re-runs the whole pool scan against the
    // same anchor, so page 2 costs what page 1 costs. That is the point worth
    // measuring — if it degrades, the pool is the thing to fix.
    if (ok && res.status === 200) {
      const cursor = res.json('nextCursor');
      if (cursor) {
        const next = http.get(
          `${BASE_URL}/works/feed?scope=${scope}&sort=recommended&limit=20&cursor=${encodeURIComponent(cursor)}`,
          opts,
        );
        recommendedDuration.add(next.timings.duration);
        checkOk(next, 'works feed page 2 200');
      }
    }
  });

  group('works keyset sorts', () => {
    checkOk(
      http.get(`${BASE_URL}/works/feed?scope=discover&sort=newest&limit=20`, opts),
      'works newest 200',
    );
  });

  group('job discovery', () => {
    checkOk(http.get(`${BASE_URL}/jobs?limit=20`, opts), 'jobs 200');
  });

  paceTo(start, ITERATION_MS);
}
