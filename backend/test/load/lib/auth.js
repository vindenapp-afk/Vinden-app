// Load-test authentication (Stage 10 WS6.1).
//
// A load run cannot mint real Clerk session JWTs at thousands of VUs — the run
// would measure Clerk's rate limiter rather than ours, and every token would
// expire mid-test. Instead the API is started with LOAD_TEST_AUTH_BYPASS=true,
// which teaches SessionTokenService to accept `Bearer loadtest:<clerk_id>` for the
// synthetic users created by scripts/seed-load-users.ts.
//
// That flag is refused at boot when NODE_ENV=production (see
// src/lib/config/config.schema.ts), so this path cannot exist on a production
// image no matter how the environment is configured.

import { LOAD_USERS } from './config.js';

/**
 * Deterministic per-VU identity: VU 1 is loadtest_0, VU 2 is loadtest_1, and so
 * on, wrapping when there are more VUs than seeded users. Deterministic rather
 * than random so a hot-key effect (every VU hammering one user's feed) is a
 * deliberate choice, not an accident of RNG.
 */
export function userIndex() {
  return (__VU - 1) % LOAD_USERS;
}

export function tokenFor(index) {
  return `loadtest:loadtest_${index}`;
}

export function authHeaders(index) {
  return {
    headers: {
      Authorization: `Bearer ${tokenFor(index === undefined ? userIndex() : index)}`,
      'Content-Type': 'application/json',
    },
  };
}

/** Merges auth headers with per-request options (tags, timeout…). */
export function withAuth(options = {}, index) {
  const auth = authHeaders(index);
  return {
    ...options,
    headers: { ...auth.headers, ...(options.headers || {}) },
  };
}
