/**
 * Role-specific assessment report: five separate dimensions, honest
 * "not assessed", disagreement flags, role-fit weighting and the
 * candidate/company split.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssessmentReport,
  candidateView,
  DIMENSIONS,
  InterviewTurnInput,
  ROLE_WEIGHTS,
} from '../src/domain/assessment';

const verification = {
  confidence: 72,
  workScore: 40,
  scoreComponents: { ownership: 0.3 }, // 50 on a 0..100 scale (cap 0.6)
  strongSignals: [{ code: 'email_matched', message: 'Commit email matches' }],
  weakSignals: [{ code: 'few_commits', message: 'Only a few commits' }],
  complexityReasons: ['Small single-module service'],
  completedAt: new Date('2026-12-01T00:00:00Z'),
};
const turn = (
  idx: number,
  tech: number,
  own: number,
  comm: number,
  focus = 'technical_understanding',
): InterviewTurnInput => ({
  idx,
  question: `Q${idx}`,
  focus,
  answer: `answer ${idx} with private detail`,
  evaluation: {
    technical_understanding: tech,
    ownership: own,
    communication: comm,
    strengths: ['explains caching'],
    gaps: ['no tests mentioned'],
    summary: `s${idx}`,
  },
});
const build = (over: Partial<Parameters<typeof buildAssessmentReport>[0]> = {}) =>
  buildAssessmentReport({
    roleFamily: 'backend',
    verification,
    turns: [
      turn(0, 90, 90, 70),
      turn(1, 80, 85, 60, 'problem_solving'),
      turn(2, 85, 80, 65),
      turn(3, 90, 90, 70),
    ],
    sandbox: null,
    commitSha: 'a'.repeat(40),
    sessionId: 's1',
    ...over,
  });

test('five separate dimensions; functional correctness is honestly not assessed without the sandbox', () => {
  const r = build();
  assert.deepEqual(
    r.dimensions.map((d) => d.key),
    [...DIMENSIONS],
  );
  const fc = r.dimensions.find((d) => d.key === 'functional_correctness')!;
  assert.equal(fc.assessed, false);
  assert.equal(fc.score, null);
  assert.match(fc.limitation ?? '', /not executed/);
  assert.equal(r.dimensions.find((d) => d.key === 'code_quality')!.score, 40);
  assert.equal(r.trace.commitSha, 'a'.repeat(40));
});

test('ownership keeps verification and interview as separate sources', () => {
  // Owner decision #8 (A): the repository side is a band beside the interview score.
  const own = build().dimensions.find((d) => d.key === 'project_ownership')!;
  assert.deepEqual(
    own.sources.map((s) => [s.source, s.score]),
    [['interview', 86]],
  );
  assert.equal(own.band, 'moderate');
  assert.equal(own.score, 86);
});

test('a strong interview over weak code is flagged as a disagreement', () => {
  const r = build();
  const tech = r.disagreements.find((d) => d.dimension === 'technical_understanding');
  assert.ok(tech, 'code 40 vs interview 86 must be flagged');
  assert.match(tech!.note, /interview shows stronger/);
  const agree = build({
    verification: { ...verification, workScore: 85, scoreComponents: { ownership: 0.52 } },
  });
  assert.equal(agree.disagreements.length, 0);
});

test('role fit re-normalises over assessed dimensions and differs by role', () => {
  const r = build();
  const w = ROLE_WEIGHTS.backend;
  assert.equal(r.roleFit.coverage, Math.round((1 - w.functional_correctness) * 100) / 100);
  const data = build({ roleFamily: 'data_ml' });
  assert.notEqual(data.roleFit.score, r.roleFit.score);
  for (const weights of Object.values(ROLE_WEIGHTS)) {
    assert.equal(Math.round(Object.values(weights).reduce((a, b) => a + b, 0) * 1000) / 1000, 1);
  }
});

test('a sandbox result fills functional correctness', () => {
  const r = build({ sandbox: { buildOk: true, testsPassed: 9, testsFailed: 1, logExcerpt: '' } });
  const fc = r.dimensions.find((d) => d.key === 'functional_correctness')!;
  assert.equal(fc.assessed, true);
  assert.equal(fc.score, 90);
  // Owner decision #7 (A): a failed dependency install measured nothing.
  assert.equal(
    build({ sandbox: { buildOk: false, testsPassed: 0, testsFailed: 0, logExcerpt: '' } })
      .dimensions[1].score,
    null,
  );
});

test('no interview: interview dimensions are not assessed, never zero', () => {
  const r = build({ turns: [] });
  for (const key of ['technical_understanding', 'problem_solving_communication'] as const) {
    const d = r.dimensions.find((x) => x.key === key)!;
    assert.equal(d.assessed, false);
    assert.equal(d.score, null);
  }
});

test('the candidate view leaves out company-only detail', () => {
  const view = candidateView(build());
  const json = JSON.stringify(view);
  for (const banned of [
    'private detail',
    'interviewExcerpts',
    'disagreements',
    'weights',
    'evidence',
    'sources',
    'trace',
  ]) {
    assert.ok(!json.includes(banned), `candidate view leaks ${banned}`);
  }
  assert.equal(view.dimensions.length, 5);
  assert.ok(view.strengths.length > 0 && view.improvements.length > 0 && view.feedback.length > 0);
});
