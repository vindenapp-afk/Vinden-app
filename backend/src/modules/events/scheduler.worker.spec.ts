import { SchedulerWorker } from './scheduler.worker';
import { ACCOUNT_PURGE_RECONCILE_JOB, OUTBOX_RETENTION_JOB } from '../../lib/queue/job-names';

describe('SchedulerWorker account deletion recovery', () => {
  it('purges overdue SQL requests when their delayed Redis job is missing', async () => {
    const prisma = {
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'account-1' }, { id: 'account-2' }]) },
    };
    const identity = { purgeAccount: jest.fn().mockResolvedValue({ purged: true }) };
    const worker = new SchedulerWorker(
      {} as any,
      {} as any,
      prisma as any,
      {} as any,
      identity as any,
      {} as any,
      {} as any,
    );

    await worker.process({ name: ACCOUNT_PURGE_RECONCILE_JOB } as any);
    expect(identity.purgeAccount.mock.calls).toEqual([['account-1'], ['account-2']]);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          accountStatus: 'pending_deletion',
          deletedAt: { lte: expect.any(Date) },
        }),
        take: 100,
      }),
    );
  });

  it('continues reconciling after one account fails', async () => {
    const prisma = {
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'first' }, { id: 'second' }]) },
    };
    const identity = {
      purgeAccount: jest
        .fn()
        .mockRejectedValueOnce(new Error('database unavailable'))
        .mockResolvedValueOnce({ purged: true }),
    };
    const worker = new SchedulerWorker(
      {} as any,
      {} as any,
      prisma as any,
      {} as any,
      identity as any,
      {} as any,
      {} as any,
    );
    await expect(worker.reconcileOverdueAccountDeletions()).resolves.toBeUndefined();
    expect(identity.purgeAccount).toHaveBeenCalledTimes(2);
  });
});

describe('SchedulerWorker outbox retention', () => {
  const build = (executeRaw: jest.Mock) =>
    new SchedulerWorker(
      {} as any,
      {} as any,
      { $executeRaw: executeRaw } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

  it('is routed by job name and sweeps until a short batch', async () => {
    const executeRaw = jest.fn().mockResolvedValueOnce(5000).mockResolvedValueOnce(1200);
    const worker = build(executeRaw);

    await worker.process({ name: OUTBOX_RETENTION_JOB } as any);

    expect(executeRaw).toHaveBeenCalledTimes(2);
  });

  it('only deletes DELIVERED rows older than the window, in bounded batches', async () => {
    const executeRaw = jest.fn().mockResolvedValue(0);
    await build(executeRaw).sweepDeliveredOutbox();

    const sql = (executeRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(sql).toContain('delivered_at IS NOT NULL');
    expect(sql).toContain('delivered_at < now()');
    expect(sql).toContain('LIMIT');
    expect(sql).not.toMatch(/delivered_at IS NULL/);
    expect(executeRaw.mock.calls[0].slice(1)).toEqual([7, 5000]);
  });

  it('caps the work done in one run', async () => {
    const executeRaw = jest.fn().mockResolvedValue(5000); // never a short batch
    const removed = await build(executeRaw).sweepDeliveredOutbox();

    expect(executeRaw).toHaveBeenCalledTimes(40);
    expect(removed).toBe(40 * 5000);
  });
});
