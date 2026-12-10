import { Prisma } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';

/**
 * Recover from a queue-Redis loss (failover without AOF, flush, restore from an
 * old snapshot): re-deliver outbox rows whose job was handed to Redis inside the
 * loss window.
 *
 * Why this is safe to run:
 *  - the relay re-adds each row with `jobId = event_id`, so a job that still
 *    exists in Redis (waiting / active / recently completed) is a no-op;
 *  - the dispatcher fans out with deterministic ids (`<event_id>-<queue>`), so
 *    the same holds one hop later;
 *  - consumers are replay-safe: SQL receipts, guarded writes, or the
 *    completion marker in `IdempotentEventHandler` (7 days).
 * What it can NOT do: recover work that was never recorded in the outbox.
 *
 * Replay is paced by the relay itself (≈ 25 rows/s per process), so a large
 * window drains gradually rather than flooding the queues.
 */
export interface ReplayOptions {
  /** Start of the loss window (inclusive). Use the failover time minus a margin. */
  since: Date;
  /** End of the window (inclusive). Defaults to now. */
  until?: Date;
  /** Hard cap on rows re-queued in one run. */
  limit?: number;
  /** Only count; change nothing. Defaults to true — replay is opt-in. */
  dryRun?: boolean;
}

export interface ReplayResult {
  dryRun: boolean;
  matched: number;
  requeued: number;
  byType: Record<string, number>;
}

export const DEFAULT_REPLAY_LIMIT = 10_000;

export async function replayDeliveredOutbox(
  prisma: Pick<PrismaService, '$queryRaw' | '$executeRaw'>,
  options: ReplayOptions,
): Promise<ReplayResult> {
  const dryRun = options.dryRun ?? true;
  const until = options.until ?? new Date();
  const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_REPLAY_LIMIT, 100_000));
  if (!(options.since instanceof Date) || Number.isNaN(options.since.getTime())) {
    throw new Error('replay requires a valid `since` timestamp');
  }
  if (options.since.getTime() > until.getTime()) {
    throw new Error('`since` must not be after `until`');
  }

  const window = Prisma.sql`delivered_at IS NOT NULL
      AND delivered_at >= ${options.since}::timestamptz
      AND delivered_at <= ${until}::timestamptz`;

  const types = await prisma.$queryRaw<{ type: string; n: bigint }[]>`
    SELECT event->>'type' AS type, count(*)::bigint AS n
    FROM (SELECT event FROM domain_event_outbox WHERE ${window}
          ORDER BY delivered_at LIMIT ${limit}) w
    GROUP BY 1 ORDER BY 2 DESC`;
  const byType = Object.fromEntries(types.map((t) => [t.type ?? 'unknown', Number(t.n)]));
  const matched = Object.values(byType).reduce((a, b) => a + b, 0);

  if (dryRun || matched === 0) return { dryRun, matched, requeued: 0, byType };

  const requeued = await prisma.$executeRaw`
    UPDATE domain_event_outbox SET delivered_at = NULL
    WHERE id IN (SELECT id FROM domain_event_outbox WHERE ${window}
                 ORDER BY delivered_at LIMIT ${limit})`;
  return { dryRun, matched, requeued, byType };
}
