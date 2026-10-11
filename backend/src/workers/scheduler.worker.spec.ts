import { SchedulerWorker } from './scheduler.worker';
import { ACCOUNT_PURGE_RECONCILE_JOB } from '../lib/queue/job-names';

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
