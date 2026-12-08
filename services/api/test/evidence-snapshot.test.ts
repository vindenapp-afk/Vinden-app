/**
 * Company delivery: the evidence package frozen at apply time.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalJson,
  EVIDENCE_SCHEMA_VERSION,
  EvidenceWorkRow,
  payloadSha256,
  toEvidencePayload,
  writeEvidenceSnapshot,
} from '../src/domain/evidence';

const row = (over: Partial<EvidenceWorkRow> = {}, confidence = 72): EvidenceWorkRow => ({
  postId: 'p1',
  title: 'API',
  shortDescription: 'A service',
  workType: 'code',
  githubUrl: 'https://github.com/a/api',
  skills: ['typescript', 'go'],
  verification: {
    sourceType: 'github',
    confidence,
    workScore: 60,
    scoreComponents: { ownership: 0.5 },
    strongSignals: [{ code: 'email_match', message: 'x' }],
    weakSignals: [],
    concerns: [],
    detectedSkills: ['typescript'],
    skillScores: [{ skill: 'typescript', score: 80 }],
    reportVersion: 'v1',
    completedAt: new Date('2026-12-01T00:00:00Z'),
  },
  submission: {
    repoFullName: 'a/api',
    repoUrl: 'https://github.com/a/api',
    branch: 'main',
    commitSha: 'a'.repeat(40),
    lockedAt: new Date('2026-11-30T00:00:00Z'),
  },
  ...over,
});

test('only verified works go into the package, with the submission commit', () => {
  const p = toEvidencePayload([row(), row({ postId: 'p2' }, 40)], new Date('2026-12-08T00:00:00Z'));
  assert.equal(p.schemaVersion, EVIDENCE_SCHEMA_VERSION);
  assert.equal(p.works[0].assessment, null);
  assert.deepEqual(
    p.works.map((w) => w.postId),
    ['p1'],
  );
  assert.equal(p.works[0].submission?.commitSha, 'a'.repeat(40));
  assert.deepEqual(p.works[0].skills, ['go', 'typescript']);
});

test('the package never carries raw sidecar output or failure reasons', () => {
  const r = row();
  (r.verification as Record<string, unknown>).stepOutputs = { secret: 'raw' };
  (r.verification as Record<string, unknown>).failureReason = 'x';
  const json = JSON.stringify(toEvidencePayload([r], new Date()));
  assert.ok(
    !json.includes('stepOutputs') && !json.includes('raw') && !json.includes('failureReason'),
  );
});

test('the hash ignores key order and changes with content', () => {
  assert.equal(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] }), '{"a":[{"c":3,"d":2}],"b":1}');
  const at = new Date('2026-12-08T00:00:00Z');
  const a = toEvidencePayload([row()], at);
  const b = JSON.parse(JSON.stringify(a));
  assert.equal(payloadSha256(a), payloadSha256(b));
  b.works[0].title = 'changed';
  assert.notEqual(payloadSha256(a), payloadSha256(b));
});

test('writeEvidenceSnapshot stores the payload with its hash', async () => {
  const created: Record<string, unknown>[] = [];
  const db = {
    post: {
      findMany: async () => [
        {
          id: 'p1',
          portfolio: { title: 'API', shortDescription: null, workType: 'code', githubUrl: null },
          workVerification: row().verification,
          workSubmission: null,
        },
      ],
    },
    workSkill: { findMany: async () => [{ postId: 'p1', skill: 'go' }] },
    applicationEvidence: {
      create: async ({ data }: { data: Record<string, unknown> }) => void created.push(data),
    },
  };
  const payload = await writeEvidenceSnapshot(db as never, 'app-1', 'user-1');
  assert.equal(created.length, 1);
  assert.equal(created[0].applicationId, 'app-1');
  assert.equal(created[0].payloadSha256, payloadSha256(payload));
  assert.deepEqual(payload.works[0].skills, ['go']);
});
