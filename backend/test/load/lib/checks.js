// Shared response checks (Stage 10 WS6.1).

import { check } from 'k6';
import { Counter } from 'k6/metrics';

const rateLimited = new Counter('rate_limited');

/**
 * 429 is a CORRECT response, not a failure: `RateLimitInterceptor` guards every
 * route (100 req/60s per user by default) and a load suite that counts throttled
 * requests as errors reports a broken API when what it actually found is the
 * API defending itself.
 *
 * So 429 passes the check but is counted separately — a run whose `rate_limited`
 * counter is large is still a bad run, just for a different reason: it means the
 * scenario is driving a single synthetic user harder than any real user would,
 * and its latency numbers describe a queue of throttled requests rather than the
 * endpoint. Pace the scenario down rather than raising the limit.
 */
export function checkOk(res, name = 'request ok') {
  if (res.status === 429) {
    rateLimited.add(1);
    return true;
  }
  // A 2xx that is not JSON is almost always the wrong target (a CDN/SPA
  // fallback answering 200 with index.html because BASE_URL lacks /api/v1).
  // That once produced a "perfect" run measuring a static file server.
  return check(res, {
    [name]: (r) => r.status >= 200 && r.status < 300 && isJson(r),
  });
}

function isJson(r) {
  const ct = String((r.headers && (r.headers['Content-Type'] || r.headers['content-type'])) || '');
  return r.status === 204 || ct.indexOf('application/json') !== -1;
}

/** Same, for endpoints that must also return a JSON array under `field`. */
export function checkList(res, name, field) {
  if (res.status === 429) {
    rateLimited.add(1);
    return true;
  }
  return check(res, {
    [name]: (r) => r.status === 200 && isJson(r),
    [`${name} has ${field}[]`]: (r) => {
      try {
        return Array.isArray(r.json(field));
      } catch (e) {
        return false;
      }
    },
  });
}
