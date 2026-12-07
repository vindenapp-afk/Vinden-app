/**
 * Named jobs enqueued onto the shared SCHEDULER queue (delayed / repeatable).
 * Centralized so the producer (content.service) and consumer (scheduled-post
 * worker) agree on the string.
 */
export const COUNTER_RECONCILE_JOB = 'counter.reconcile';

/**
 * Stage 9: nightly Work-Section analytics rollup (03:30). Repeatable on the
 * SCHEDULER queue; jobId = the job name (no colons — BullMQ jobId rule). The
 * handler delegates to WorkAnalyticsService.rollupDaily (idempotent upsert).
 */
export const WORK_ANALYTICS_ROLLUP_JOB = 'work-analytics.rollup';

/**
 * Stage 10: the 30-day account purge. Enqueued as a delayed job on the
 * SCHEDULER queue by SettingsService.requestAccountDeletion with the
 * deterministic jobId `purge-<userId>` (hyphen — BullMQ jobId no-colon rule)
 * so cancelAccountDeletion can remove it. The handler delegates to
 * IdentityService.purgeAccount, which skip-guards on accountStatus so a
 * cancel that raced the job fire is a safe no-op.
 */
export const ACCOUNT_PURGE_JOB = 'account.purge';
export const ACCOUNT_PURGE_RECONCILE_JOB = 'account.purge_reconcile';
/** Daily sweep of delivered outbox rows past their retention window. */
export const OUTBOX_RETENTION_JOB = 'outbox.retention';
/** Blueprint 10: interview transcripts, sandbox logs and old assessment reports. */
export const ASSESSMENT_RETENTION_JOB = 'assessment.retention';
