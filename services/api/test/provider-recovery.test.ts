/**
 * The provider-configuration requeue (scripts/requeue-provider-failures.ts):
 * dry run, filtering, idempotency and duplicate prevention, on an in-memory
 * database that evaluates exactly the filters the command uses.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  candidateWhere,
  RecoveryDb,
  requeueProviderConfigFailures,
} from '../src/domain/verification/provider-recovery';

type Row = {
  postId: string;
  status: string;
  failureReason: string | null;
  sourceType: string | null;
  sourceRef: string | null;
  completedAt: Date | null;
  requestedAt?: Date;
  post: { authorId: string; status: string; postType: string; deletedAt: Date | null };
};

const live = (status = 'pending_verification') => ({ authorId: 'a1', status, postType: 'work', deletedAt: null });
const t0 = new Date('2026-11-08T08:00:00Z');
const t1 = new Date('2026-11-08T09:00:00Z');

function seed(): Row[] {
  const r = (postId: string, status: string, failureReason: string | null, extra: Partial<Row> = {}): Row => ({
    postId, status, failureReason, sourceType: 'pdf', sourceRef: 'm', completedAt: t1, post: live(), ...extra,
  });
  return [
    r('auth-pending', 'failed', 'llm_auth_failed'),
    r('model-published', 'failed', 'llm_model_unavailable', { post: live('published') }),
    r('auth-old', 'failed', 'llm_auth_failed', { completedAt: t0 }),
    r('transient', 'failed', 'llm_unavailable'),
    r('sidecar', 'failed', 'sidecar_unavailable'),
    r('invalid-output', 'failed', 'llm_invalid_output'),
    r('rejected', 'failed', 'llm_request_rejected'),
    r('unverifiable', 'unverifiable', 'repo_not_accessible'),
    r('below-threshold', 'completed', null),
    r('deleted', 'failed', 'llm_auth_failed', { post: { ...live(), deletedAt: t0 } }),
    r('draft', 'failed', 'llm_auth_failed', { post: live('draft') }),
    r('no-source', 'failed', 'llm_auth_failed', { sourceType: null, sourceRef: null }),
    r('running', 'processing', null),
  ];
}

/** Evaluates the Prisma where shapes provider-recovery builds, nothing more. */
function matches(row: any, where: any): boolean {
  return Object.entries(where).every(([k, cond]: [string, any]) => {
    const v = row[k];
    if (k === 'post') return matches(row.post, cond);
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond && !cond.in.includes(v)) return false;
      if ('not' in cond && v === cond.not) return false;
      if ('gte' in cond && !(v && v >= cond.gte)) return false;
      return true;
    }
    return v === cond;
  });
}

function fakeDb(rows: Row[], hooks: { afterFind?: () => void } = {}) {
  const outbox: any[] = [];
  const db: RecoveryDb = {
    workVerification: {
      findMany: async (args: any) => {
        const out = rows.filter((r) => matches(r, args.where)).slice(0, args.take).map((r) => ({ ...r, post: { ...r.post } }));
        hooks.afterFind?.();
        return out;
      },
    },
    $transaction: async (fn: any) =>
      fn({
        workVerification: {
          updateMany: async ({ where, data }: any) => {
            const hit = rows.filter((r) => matches(r, where));
            hit.forEach((r) => Object.assign(r, data));
            return { count: hit.length };
          },
        },
        $executeRaw: async (_q: TemplateStringsArray, ...values: unknown[]) => {
          outbox.push(JSON.parse(values[1] as string));
          return 1;
        },
      }),
  };
  return { db, outbox, rows };
}

test('the candidate filter is pinned', () => {
  assert.deepEqual(candidateWhere({ dryRun: true }), {
    status: 'failed',
    failureReason: { in: ['llm_auth_failed', 'llm_model_unavailable'] },
    sourceType: { not: null },
    sourceRef: { not: null },
    post: { postType: 'work', deletedAt: null, status: { in: ['pending_verification', 'published'] } },
  });
});

test('dry run lists only provider-configuration failures of live works and changes nothing', async () => {
  const { db, outbox, rows } = fakeDb(seed());
  const before = JSON.stringify(rows);
  const r = await requeueProviderConfigFailures(db, { dryRun: true });
  assert.deepEqual(r.candidates.map((c) => c.postId).sort(), ['auth-old', 'auth-pending', 'model-published']);
  assert.deepEqual(r.requeued, []);
  assert.equal(outbox.length, 0);
  assert.equal(JSON.stringify(rows), before);
});

test('apply flips each candidate to processing and records one requested event each', async () => {
  const { db, outbox, rows } = fakeDb(seed());
  const r = await requeueProviderConfigFailures(db, { dryRun: false });
  assert.deepEqual(r.requeued.sort(), ['auth-old', 'auth-pending', 'model-published']);
  for (const id of r.requeued) {
    const row = rows.find((x) => x.postId === id)!;
    assert.equal(row.status, 'processing');
    assert.equal(row.failureReason, null);
  }
  assert.equal(outbox.length, 3);
  for (const e of outbox) {
    assert.equal(e.type, 'work.verification.requested');
    assert.equal(e.actor_id, null);
    assert.ok(r.requeued.includes(e.payload.postId) && e.payload.authorId === 'a1');
  }
  assert.equal(new Set(outbox.map((e) => e.event_id)).size, 3);
  // Unrelated failures are untouched.
  for (const id of ['transient', 'sidecar', 'invalid-output', 'rejected', 'unverifiable', 'deleted', 'draft', 'no-source']) {
    assert.notEqual(rows.find((x) => x.postId === id)!.status, 'processing', id);
  }
});

test('running it again requeues nothing (idempotent)', async () => {
  const { db, outbox } = fakeDb(seed());
  await requeueProviderConfigFailures(db, { dryRun: false });
  const again = await requeueProviderConfigFailures(db, { dryRun: false });
  assert.equal(again.candidates.length, 0);
  assert.equal(outbox.length, 3);
});

test('a row that changed after listing is skipped, not requeued twice', async () => {
  const rows = seed();
  const { db, outbox } = fakeDb(rows, {
    // Another operator (or a user's re-verify) gets there first.
    afterFind: () => Object.assign(rows.find((r) => r.postId === 'auth-pending')!, { status: 'processing', failureReason: null }),
  });
  const r = await requeueProviderConfigFailures(db, { dryRun: false });
  assert.deepEqual(r.skipped, ['auth-pending']);
  assert.ok(!r.requeued.includes('auth-pending'));
  assert.equal(outbox.filter((e) => e.payload.postId === 'auth-pending').length, 0);
});

test('filters: reason, since, post ids, limit', async () => {
  const run = async (opts: object) =>
    (await requeueProviderConfigFailures(fakeDb(seed()).db, { dryRun: true, ...opts })).candidates.map((c) => c.postId).sort();
  assert.deepEqual(await run({ reasons: ['llm_model_unavailable'] }), ['model-published']);
  assert.deepEqual(await run({ since: new Date('2026-11-08T08:30:00Z') }), ['auth-pending', 'model-published']);
  assert.deepEqual(await run({ postIds: ['auth-old', 'transient'] }), ['auth-old']);
  assert.equal((await run({ limit: 1 })).length, 1);
});

test('only configuration reasons can be requested', async () => {
  await assert.rejects(
    requeueProviderConfigFailures(fakeDb(seed()).db, { dryRun: false, reasons: ['llm_unavailable'] }),
    /not a provider configuration reason: llm_unavailable/,
  );
});
