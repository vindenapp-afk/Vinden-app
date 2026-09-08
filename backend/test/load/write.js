// Post create + engagement burst (Stage 10 WS6.1).
//
// The write path is where the event bus, the counter workers, and the
// notification fan-out all get exercised. The API response is only half the
// story: a create that returns in 80ms while the queue backs up indefinitely is
// still a failure, so run this alongside the queue-depth dashboard rather than
// reading the p95 in isolation.
//
// Rate-limited on purpose: `@RateLimit('default')` guards post creation, and a
// scenario that ignores it would spend the run measuring 429s. `constant-arrival-rate`
// holds a fixed request rate below the limiter's ceiling instead of letting VU
// count decide the write volume.

import http from 'k6/http';
import { group } from 'k6';
import { BASE_URL, thresholdsFor, PROFILE } from './lib/config.js';
import { withAuth } from './lib/auth.js';
import { checkOk } from './lib/checks.js';

export const options = {
  scenarios: {
    write: {
      executor: 'constant-arrival-rate',
      rate: PROFILE === 'smoke' ? 5 : 30, // requests/sec
      timeUnit: '1s',
      duration: PROFILE === 'smoke' ? '1m' : '5m',
      preAllocatedVUs: 20,
      maxVUs: 100,
      tags: { scenario: 'write' },
    },
  },
  thresholds: thresholdsFor('write'),
};

export default function () {
  const opts = withAuth({ tags: { scenario: 'write' } });
  let postId = null;

  group('create post', () => {
    const res = http.post(
      `${BASE_URL}/posts`,
      JSON.stringify({
        postType: 'text',
        contentText: `load test post vu=${__VU} iter=${__ITER}`,
        visibility: 'everyone',
      }),
      opts,
    );

    // 429 is a correct response, not an error — checkOk records it in the
    // `rate_limited` metric without failing the run, and there is simply no
    // post to engage with afterwards.
    if (!checkOk(res, 'create post 2xx') || res.status !== 201) return;

    postId = res.json('id');
  });

  if (!postId) return;

  // Engagement burst: the fan-out amplifier. One post, several reactions and a
  // comment, each emitting a domain event that the dispatcher must spread.
  group('engagement burst', () => {
    for (const reactionType of ['like', 'celebrate', 'insightful']) {
      checkOk(
        http.post(`${BASE_URL}/posts/${postId}/react`, JSON.stringify({ reactionType }), opts),
        'react ok',
      );
    }

    checkOk(
      http.post(
        `${BASE_URL}/posts/${postId}/comments`,
        JSON.stringify({ contentText: `load comment ${__ITER}` }),
        opts,
      ),
      'comment ok',
    );

    checkOk(http.post(`${BASE_URL}/posts/${postId}/save`, null, opts), 'save ok');
  });
}
