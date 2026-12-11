import type { PrismaService } from '../../infra/db/prisma.service';
import type { DelayedJobHelper } from '../../infra/queue/delayed-job.helper';

/** Deterministic jobId so cancel can remove the delayed purge (no colons). */
export const purgeJobId = (userId: string) => `purge-${userId}`;

/**
 * Reverses a scheduled account deletion: the account becomes active again and
 * the delayed purge job is removed. Returns false when the account is not
 * pending deletion (already active, or already purged). Used by the explicit
 * cancel endpoint and by signing in again during the grace period.
 */
export async function cancelPendingDeletion(
  prisma: PrismaService,
  delayedJobs: DelayedJobHelper,
  userId: string,
  onJobCleanupError?: (error: unknown) => void,
): Promise<boolean> {
  const updated = await prisma.user.updateMany({
    where: { id: userId, accountStatus: 'pending_deletion' },
    data: { accountStatus: 'active', deletedAt: null },
  });
  if (updated.count !== 1) return false;
  // A fired job is harmless now: purge claims only pending_deletion rows.
  try {
    await delayedJobs.cancel(purgeJobId(userId));
  } catch (error) {
    onJobCleanupError?.(error);
  }
  return true;
}
