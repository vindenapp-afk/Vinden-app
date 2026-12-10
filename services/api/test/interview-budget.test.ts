/**
 * AI interview cost control (Rs 12 cap) and project grounding.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInterviewEvidence,
  estimateNextEvaluation,
  estimateStart,
  estimateTurn,
  MAX_QUESTION_CHARS,
  planTurn,
  priceOf,
  total,
} from '../src/domain/assessment';

test('prices round up per call and unknown providers use the fallback rate', () => {
  assert.equal(priceOf('stt', 'fake-stt', 10), 6);
  assert.equal(priceOf('tts', 'fake-tts', 1), 1); // 0.15 paise rounds up
  assert.equal(priceOf('stt', 'some-new-stt', 10), 6);
  assert.equal(priceOf('llm', 'groq', 0), 0);
});

test('estimates are upper bounds: the question TTS uses the max question length', () => {
  const withNext = estimateTurn('I built it with Redis', 2000, true);
  const without = estimateTurn('I built it with Redis', 2000, false);
  assert.equal(withNext.tts, priceOf('tts', 'fake-tts', MAX_QUESTION_CHARS));
  assert.equal(without.tts, undefined);
  assert.ok(total(withNext) > total(without));
  assert.ok(
    total(estimateTurn('word '.repeat(600), 2000, false)) > total(without),
    'longer answers cost more',
  );
  assert.ok(total(estimateStart(2000)) > 0);
});

const base = {
  spent: 0,
  reserved: 0,
  answer: 'I chose Postgres because it fits the access pattern.',
  contextChars: 3000,
};

test('asks the next question only when the next answer could still be judged', () => {
  const plan = planTurn({ ...base, budget: 1200, isLast: false });
  assert.equal(plan.kind, 'evaluate');
  assert.equal(plan.kind === 'evaluate' && plan.wantNext, true);

  const withNext = total(estimateTurn(base.answer, base.contextChars, true));
  const nextEval = estimateNextEvaluation(base.contextChars + MAX_QUESTION_CHARS);
  const tight = planTurn({ ...base, budget: withNext + nextEval - 1, isLast: false });
  assert.equal(tight.kind === 'evaluate' && tight.wantNext, false, 'judges this answer and ends');
});

test('the last question never asks another; an unaffordable answer exhausts', () => {
  const last = planTurn({ ...base, budget: 1200, isLast: true });
  assert.equal(last.kind === 'evaluate' && last.wantNext, false);
  const broke = planTurn({ ...base, budget: 1200, spent: 1199, isLast: false });
  assert.equal(broke.kind, 'exhausted');
  const reservedElsewhere = planTurn({ ...base, budget: 1200, reserved: 1195, isLast: false });
  assert.equal(reservedElsewhere.kind, 'exhausted');
});

test('a whole interview fits Rs 12 with the default caps (6 questions)', () => {
  let spent = total(estimateStart(3000));
  let asked = 1;
  for (let idx = 0; idx < 6; idx++) {
    const plan = planTurn({ ...base, budget: 1200, spent, isLast: idx + 1 >= 6 });
    assert.equal(plan.kind, 'evaluate', `turn ${idx}`);
    if (plan.kind !== 'evaluate') break;
    spent += total(plan.estimate);
    if (plan.wantNext) asked++;
  }
  assert.equal(asked, 6);
  assert.ok(spent <= 1200, `spent ${spent}`);
});

test('interview evidence carries project facts only', () => {
  const ev = buildInterviewEvidence({
    title: 'Feed',
    summary: null,
    skills: ['typescript'],
    submission: { repoFullName: 'asha/feed', commitSha: 'a'.repeat(40) },
    stepOutputs: {
      source: {
        languages: { TypeScript: 1000 },
        commit_log: [{ date: 'x', message: 'add keyset pagination' }],
        owner: { display_name: 'Asha Rao', public_email: 'asha@example.test' },
        commit_authors: [{ name: 'Asha Rao', email: 'asha@example.test', commits: 3 }],
      },
      detected_technologies: ['PostgreSQL'],
      complexity: { reasons: ['Uses keyset pagination'] },
      ownership: { matched: ['email_match'] },
    },
  });
  assert.deepEqual(ev.languages, ['TypeScript']);
  assert.deepEqual(ev.commit_messages, ['add keyset pagination']);
  assert.equal(ev.commit_sha, 'a'.repeat(40));
  const json = JSON.stringify(ev);
  assert.ok(
    !json.includes('asha@example.test') &&
      !json.includes('Asha Rao') &&
      !json.includes('email_match'),
  );
});
