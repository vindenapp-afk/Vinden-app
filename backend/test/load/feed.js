// Feed browse (Stage 10 WS6.1).
//
// The single most-executed read path in the product: open the app, page the
// home feed, open a card. Walks the cursor rather than re-requesting page 1,
// because deep pagination is where a keyset degrades into a full scan — a test
// that only ever reads page 1 would pass on an unindexed table.

import http from 'k6/http';
import { sleep, group } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE_URL, thresholdsFor, stages } from './lib/config.js';
import { withAuth } from './lib/auth.js';
import { checkList } from './lib/checks.js';
import { startIteration, paceTo, pacingFor } from './lib/pace.js';

const feedPageDuration = new Trend('feed_page_ms', true);

export const options = {
  scenarios: {
    feed: {
      executor: 'ramping-vus',
      stages: stages(),
      tags: { scenario: 'feed' },
    },
  },
  thresholds: thresholdsFor('feed'),
};

const PAGES_PER_ITERATION = 3;
const ITERATION_MS = pacingFor(PAGES_PER_ITERATION);

export default function () {
  const start = startIteration();
  const opts = withAuth({ tags: { scenario: 'feed' } });

  group('home feed', () => {
    let cursor = null;

    for (let page = 0; page < PAGES_PER_ITERATION; page++) {
      const url = cursor
        ? `${BASE_URL}/feed/home?limit=20&cursor=${encodeURIComponent(cursor)}`
        : `${BASE_URL}/feed/home?limit=20`;

      const res = http.get(url, opts);
      feedPageDuration.add(res.timings.duration);

      const ok = checkList(res, 'feed 200', 'items');
      if (!ok || res.status !== 200) return;

      cursor = res.json('nextCursor');
      // End of the feed — a short fixture is not a failure, just stop paging.
      if (!cursor) break;

      // Read time between pages. Without this every VU is a tight loop, which
      // measures how fast k6 can spam rather than how the API behaves under a
      // realistic arrival rate.
      sleep(0.5);
    }
  });

  paceTo(start, ITERATION_MS);
}
