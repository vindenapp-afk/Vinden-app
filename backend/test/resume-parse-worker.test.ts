/**
 * ResumeParseWorker: provider configuration errors stop at the first attempt
 * (same taxonomy as verification); transient ones still throw for BullMQ.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UnrecoverableError } from 'bullmq';
import { ResumeParseWorker } from '../src/workers/resume-parse.worker';
import { createDomainEvent } from '../src/lib/domain/events/event-factory';

function world(answer: { status: number; body: unknown }) {
  const row: Record<string, unknown> = { userId: 'u1', resumeMediaId: 'm1', status: 'processing' };
  const recorded: any[] = [];
  let calls = 0;
  const tx = {
    candidateResume: {
      updateMany: async ({ where, data }: any) => {
        if (row.status !== where.status) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  };
  const prisma = {
    candidateResume: { findUnique: async () => ({ ...row }) },
    mediaAsset: { findUnique: async () => ({ storageKey: 'k', contentType: 'application/pdf' }) },
    $transaction: async (fn: any) => fn(tx),
  };
  const worker = new ResumeParseWorker(
    prisma as any,
    { generatePresignedGetUrl: async () => 'http://files.test/cv.pdf' } as any,
    { get: () => 'http://sidecar.test' } as any,
    { record: async (_tx: unknown, e: unknown) => void recorded.push(e) } as any,
  );
  const fetchStub = async () => {
    calls++;
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  };
  const event = createDomainEvent('resume.uploaded', 'user', 'u1', 'u1', { userId: 'u1', resumeMediaId: 'm1' });
  return { worker, row, recorded, event, fetchStub, calls: () => calls };
}

async function run(w: ReturnType<typeof world>) {
  const original = globalThis.fetch;
  globalThis.fetch = w.fetchStub as any;
  try {
    return await w.worker.handle(w.event).then(() => null, (e: unknown) => e);
  } finally {
    globalThis.fetch = original;
  }
}

for (const reason of ['llm_auth_failed', 'llm_model_unavailable']) {
  test(`resume: ${reason} is recorded once and not retried`, async () => {
    const w = world({ status: 503, body: { reason, retryable: false } });
    const err = await run(w);
    assert.ok(err instanceof UnrecoverableError);
    assert.equal(w.calls(), 1);
    assert.equal(w.row.status, 'failed');
    // Shown to the user verbatim on mobile: keeps the existing generic reason.
    assert.equal(w.row.failureReason, 'service_unavailable');
    assert.equal(w.recorded.length, 1);
  });
}

test('resume: a transient failure still throws for BullMQ to retry', async () => {
  const w = world({ status: 503, body: { reason: 'llm_unavailable', retryable: true } });
  const err = await run(w);
  assert.ok(err instanceof Error && !(err instanceof UnrecoverableError));
  assert.equal(w.row.status, 'processing');
});
