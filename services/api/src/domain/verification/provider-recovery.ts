/**
 * Requeue works whose verification failed because of a provider
 * configuration error (rejected API key, missing model), once an operator has
 * fixed the configuration. Driven by `scripts/requeue-provider-failures.ts`.
 *
 * Safety:
 *  - Only runs with status `failed` AND a reason in PROVIDER_CONFIG_REASONS
 *    are candidates; unverifiable sources, below-threshold results, transient
 *    or document failures are never touched.
 *  - Only live works (not deleted, `pending_verification` or `published`) with
 *    a recorded source are requeued; the same source is verified again.
 *  - Each requeue is one transaction: a guarded `failed → processing` flip
 *    (WHERE still failed with that reason) plus the outbox record of
 *    `work.verification.requested`. A second run, or two operators at once,
 *    find nothing left to flip, so no run is queued twice.
 *  - Publication stays with the worker's publish gate, which only promotes a
 *    `pending_verification` work whose new run clears the threshold, and is
 *    itself idempotent (status-guarded update). Requeueing never publishes.
 *  - Dry run is the default and changes nothing.
 */
import { Prisma } from '@prisma/client';
import { createDomainEvent } from '../../infra/events/event-factory';
import { isProviderConfigReason, PROVIDER_CONFIG_REASONS, ProviderConfigReason } from './sidecar-failures';

export interface ProviderRecoveryOptions {
  dryRun: boolean;
  /** Subset of PROVIDER_CONFIG_REASONS; default all of them. */
  reasons?: readonly string[];
  /** Only runs that failed at or after this time. */
  since?: Date;
  /** Only these works. */
  postIds?: readonly string[];
  /** Cap per invocation (default 500). */
  limit?: number;
}

export interface RecoveryCandidate {
  postId: string;
  authorId: string;
  reason: ProviderConfigReason;
  failedAt: Date | null;
  sourceType: string;
  postStatus: string;
}

export interface ProviderRecoveryResult {
  dryRun: boolean;
  candidates: RecoveryCandidate[];
  requeued: string[];
  /** Candidates that changed between listing and requeueing (left alone). */
  skipped: string[];
}

/** The narrow Prisma surface used here (a PrismaClient satisfies it). */
export interface RecoveryDb {
  workVerification: {
    findMany(args: Prisma.WorkVerificationFindManyArgs): Promise<
      Array<{
        postId: string;
        failureReason: string | null;
        completedAt: Date | null;
        sourceType: string | null;
        post: { authorId: string; status: string } | null;
      }>
    >;
  };
  $transaction<T>(fn: (tx: RecoveryTx) => Promise<T>): Promise<T>;
}
export interface RecoveryTx {
  workVerification: { updateMany(args: Prisma.WorkVerificationUpdateManyArgs): Promise<{ count: number }> };
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
}

export const DEFAULT_RECOVERY_LIMIT = 500;

export function recoveryReasons(requested?: readonly string[]): ProviderConfigReason[] {
  if (!requested || requested.length === 0) return [...PROVIDER_CONFIG_REASONS];
  const bad = requested.filter((r) => !isProviderConfigReason(r));
  if (bad.length) {
    throw new Error(
      `not a provider configuration reason: ${bad.join(', ')} (allowed: ${PROVIDER_CONFIG_REASONS.join(', ')})`,
    );
  }
  return requested as ProviderConfigReason[];
}

/** The candidate filter, exported so tests can pin it. */
export function candidateWhere(opts: ProviderRecoveryOptions): Prisma.WorkVerificationWhereInput {
  return {
    status: 'failed',
    failureReason: { in: recoveryReasons(opts.reasons) },
    sourceType: { not: null },
    sourceRef: { not: null },
    ...(opts.since ? { completedAt: { gte: opts.since } } : {}),
    ...(opts.postIds?.length ? { postId: { in: [...opts.postIds] } } : {}),
    post: {
      postType: 'work',
      deletedAt: null,
      status: { in: ['pending_verification', 'published'] },
    },
  };
}

export async function requeueProviderConfigFailures(
  db: RecoveryDb,
  opts: ProviderRecoveryOptions,
): Promise<ProviderRecoveryResult> {
  const reasons = recoveryReasons(opts.reasons);
  const rows = await db.workVerification.findMany({
    where: candidateWhere(opts),
    select: {
      postId: true,
      failureReason: true,
      completedAt: true,
      sourceType: true,
      post: { select: { authorId: true, status: true } },
    },
    orderBy: { completedAt: 'asc' },
    take: opts.limit ?? DEFAULT_RECOVERY_LIMIT,
  });
  const candidates: RecoveryCandidate[] = rows
    .filter((r) => r.post && r.sourceType && isProviderConfigReason(r.failureReason))
    .map((r) => ({
      postId: r.postId,
      authorId: r.post!.authorId,
      reason: r.failureReason as ProviderConfigReason,
      failedAt: r.completedAt,
      sourceType: r.sourceType!,
      postStatus: r.post!.status,
    }));

  const result: ProviderRecoveryResult = { dryRun: opts.dryRun, candidates, requeued: [], skipped: [] };
  if (opts.dryRun) return result;

  for (const c of candidates) {
    const requested = createDomainEvent('work.verification.requested', 'post', c.postId, null, {
      postId: c.postId,
      authorId: c.authorId,
      requeuedAfter: c.reason,
    });
    const flipped = await db.$transaction(async (tx) => {
      const updated = await tx.workVerification.updateMany({
        // Still exactly the failure we listed: anything newer wins.
        where: { postId: c.postId, status: 'failed', failureReason: { in: reasons } },
        data: {
          status: 'processing',
          failureReason: null,
          completedAt: null,
          requestedAt: new Date(),
        },
      });
      if (updated.count === 0) return false;
      // Same durable outbox the API's relay drains (EventOutbox.record).
      await tx.$executeRaw`INSERT INTO domain_event_outbox (id, event) VALUES (${requested.event_id}::text, ${JSON.stringify(requested)}::jsonb) ON CONFLICT (id) DO NOTHING`;
      return true;
    });
    (flipped ? result.requeued : result.skipped).push(c.postId);
  }
  return result;
}
