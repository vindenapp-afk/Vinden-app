/**
 * Provider error taxonomy on the Nest side: classification of sidecar answers,
 * the backoff (Retry-After), the reason recorded when retries run out, and the
 * notification copy the author sees.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UnrecoverableError } from 'bullmq';
import {
  classifySidecarFailure,
  exhaustedReason,
  MAX_RETRY_AFTER_MS,
  parseRetryAfterMs,
  SidecarPermanentError,
  SidecarRetryableError,
  verificationBackoff,
  verificationFailedCopy,
} from '../src/domain/verification/sidecar-failures';

const body = (reason: string, extra: Record<string, unknown> = {}) => ({ reason, ...extra });

test('provider configuration errors are permanent and requeue-eligible', () => {
  assert.deepEqual(classifySidecarFailure(503, body('llm_auth_failed'), null), {
    decision: 'provider_config',
    reason: 'llm_auth_failed',
  });
  assert.deepEqual(classifySidecarFailure(503, body('llm_model_unavailable'), null), {
    decision: 'provider_config',
    reason: 'llm_model_unavailable',
  });
});

test('a rejected request is permanent but not a configuration error', () => {
  assert.deepEqual(classifySidecarFailure(503, body('llm_request_rejected'), null), {
    decision: 'permanent',
    reason: 'llm_request_rejected',
  });
});

test('invalid model output is its own decision (one retry)', () => {
  assert.equal(classifySidecarFailure(502, body('llm_invalid_output'), null).decision, 'invalid_output');
});

test('timeouts, outages, GitHub and unknown failures are transient', () => {
  for (const [status, reason, expected] of [
    [503, 'llm_timeout', 'llm_timeout'],
    [503, 'llm_unavailable', 'llm_unavailable'],
    [502, 'github_unreachable', 'github_unreachable'],
    [429, 'github_rate_limited', 'github_rate_limited'],
    [500, 'Internal Server Error', 'sidecar_unavailable'],
    [504, '', 'sidecar_unavailable'],
  ] as const) {
    const f = classifySidecarFailure(status, reason ? body(reason) : null, null);
    assert.equal(f.decision, 'transient', reason);
    assert.equal(f.reason, expected);
  }
});

test('429 carries Retry-After from the header, else from the body, clamped', () => {
  const header = classifySidecarFailure(429, body('llm_rate_limited', { retry_after_s: 3 }), '9');
  assert.deepEqual(header, { decision: 'transient', reason: 'llm_rate_limited', retryAfterMs: 9000 });
  const fromBody = classifySidecarFailure(429, body('llm_rate_limited', { retry_after_s: 4.5 }), null);
  assert.equal(fromBody.decision === 'transient' && fromBody.retryAfterMs, 4500);
  const huge = classifySidecarFailure(429, body('llm_rate_limited'), '3600');
  assert.equal(huge.decision === 'transient' && huge.retryAfterMs, MAX_RETRY_AFTER_MS);
  const none = classifySidecarFailure(429, body('llm_rate_limited'), null);
  assert.equal(none.decision === 'transient' && none.retryAfterMs, null);
  // A Retry-After on a non-429 is not a rate limit.
  const not429 = classifySidecarFailure(503, body('llm_unavailable'), '30');
  assert.equal(not429.decision === 'transient' && not429.retryAfterMs, null);
});

test('Retry-After parsing: seconds, HTTP date, garbage', () => {
  const now = Date.parse('2026-11-08T10:00:00Z');
  assert.equal(parseRetryAfterMs('2', now), 2000);
  assert.equal(parseRetryAfterMs('Sun, 08 Nov 2026 10:00:20 GMT', now), 20_000);
  assert.equal(parseRetryAfterMs('Sun, 08 Nov 2026 09:00:00 GMT', now), 0);
  assert.equal(parseRetryAfterMs('soon', now), null);
  assert.equal(parseRetryAfterMs(undefined, now), null);
});

test('backoff is exponential from the queue delay, stretched to Retry-After', () => {
  const job = { opts: { backoff: { delay: 2000 } } };
  assert.equal(verificationBackoff(1, 'verification', new Error('x'), job), 2000);
  assert.equal(verificationBackoff(2, 'verification', new Error('x'), job), 4000);
  const limited = new SidecarRetryableError('llm_rate_limited', 30_000);
  assert.equal(verificationBackoff(1, 'verification', limited, job), 30_000);
  const short = new SidecarRetryableError('llm_rate_limited', 500);
  assert.equal(verificationBackoff(2, 'verification', short, job), 4000);
});

test('permanent errors are BullMQ UnrecoverableErrors; retryable ones are not', () => {
  const p = new SidecarPermanentError('llm_auth_failed');
  assert.ok(p instanceof UnrecoverableError);
  assert.equal(p.name, 'UnrecoverableError');
  assert.ok(!(new SidecarRetryableError('llm_unavailable') instanceof UnrecoverableError));
});

test('the exhausted reason is the last retryable reason, else sidecar_unavailable', () => {
  assert.equal(exhaustedReason(new SidecarRetryableError('llm_rate_limited', 1000)), 'llm_rate_limited');
  assert.equal(exhaustedReason(new Error('boom')), 'sidecar_unavailable');
  assert.equal(exhaustedReason(undefined), 'sidecar_unavailable');
});

test('notification copy: outages say unavailable and safe, never "update your work"', () => {
  for (const reason of ['llm_auth_failed', 'llm_model_unavailable']) {
    const copy = verificationFailedCopy(reason);
    assert.match(copy, /temporarily unavailable/);
    assert.match(copy, /saved and stays private/);
    assert.match(copy, /No action needed/);
    assert.doesNotMatch(copy, /update/i);
  }
  for (const reason of ['llm_unavailable', 'llm_timeout', 'llm_rate_limited', 'llm_invalid_output', 'llm_request_rejected', 'sidecar_unavailable']) {
    const copy = verificationFailedCopy(reason);
    assert.match(copy, /temporarily unavailable/);
    assert.match(copy, /saved and stays private/);
    assert.match(copy, /try verifying again later/);
    assert.doesNotMatch(copy, /update/i);
  }
  // Genuine source problems keep the actionable copy.
  for (const reason of ['no_extractable_text', 'no_verifiable_source', undefined]) {
    assert.match(verificationFailedCopy(reason), /update it to publish/);
  }
  // A lost repository grant is retryable: ask for access, not for an edit.
  assert.match(verificationFailedCopy('repo_not_accessible'), /request verification again/);
  assert.doesNotMatch(verificationFailedCopy('repo_not_accessible'), /update/i);
});
