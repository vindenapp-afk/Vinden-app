/**
 * Blueprint 10: interview consent and retention.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DomainException } from '../src/common/exceptions/domain.exception';
import {
  assertInterviewConsent,
  INTERVIEW_CONSENT_VERSION,
  sweepAssessmentRetention,
} from '../src/domain/assessment';

test('a new interview needs the current disclosure version', () => {
  assert.equal(assertInterviewConsent(INTERVIEW_CONSENT_VERSION), INTERVIEW_CONSENT_VERSION);
  for (const v of [null, undefined, '', 'interview-2020-01']) {
    assert.throws(
      () => assertInterviewConsent(v),
      (e) => e instanceof DomainException && e.code === 'consent_required',
    );
  }
});

test('the web and mobile disclosure version matches the backend', () => {
  const shared = readFileSync(
    join(__dirname, '..', '..', '..', 'packages', 'api-client', 'src', 'interview.ts'),
    'utf8',
  );
  assert.match(shared, new RegExp(`INTERVIEW_CONSENT_VERSION = '${INTERVIEW_CONSENT_VERSION}'`));
});

test('retention clears free text after the transcript window and deletes old reports', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const db = {
    $executeRaw: async (q: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ sql: q.join('?'), values });
      return 1;
    },
  };
  const now = new Date('2026-12-09T00:00:00Z');
  const out = await sweepAssessmentRetention(db as never, 180, 730, now);
  assert.deepEqual(out, { answers: 1, logs: 1, reports: 1 });
  assert.match(calls[0].sql, /SET answer = NULL, evaluation = t\.evaluation - 'transcript'/);
  assert.match(calls[0].sql, /completed_at IS NOT NULL/);
  assert.equal((calls[0].values[0] as Date).toISOString(), '2026-06-12T00:00:00.000Z');
  assert.match(calls[1].sql, /UPDATE sandbox_runs SET log_excerpt = NULL/);
  assert.match(calls[2].sql, /DELETE FROM assessment_reports/);
  assert.equal((calls[2].values[0] as Date).toISOString(), '2024-12-09T00:00:00.000Z');
});
