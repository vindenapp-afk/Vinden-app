/**
 * Named jobs enqueued onto the shared SCHEDULER queue (delayed / repeatable).
 * Centralized so the producer (content.service) and consumer (scheduled-post
 * worker) agree on the string.
 */
export const SCHEDULED_POST_PUBLISH_JOB = 'scheduled-post.publish';
export const COUNTER_RECONCILE_JOB = 'counter.reconcile';

/**
 * Stage 4: link-preview fetch. Enqueued directly by the messaging service
 * (a job, not a domain event — same pattern as SCHEDULER jobs), consumed by
 * the LinkPreviewWorker on the LINK_PREVIEW queue.
 */
export const LINK_PREVIEW_FETCH_JOB = 'link-preview.fetch';

/**
 * Stage 6: per-event lifecycle materialization + reminders. Enqueued as delayed
 * jobs on the SCHEDULER queue with deterministic jobIds (`evlive:`/`evpast:`/
 * `evremind:` + eventId) so a time-edit re-schedule is idempotent (BullMQ
 * dedupes on jobId). Reads never trust the materialized status — they re-derive
 * effective state from start_at/end_at — so a late job can't surface staleness.
 */
export const EVENT_GO_LIVE_JOB = 'event-lifecycle.live';
export const EVENT_GO_PAST_JOB = 'event-lifecycle.past';
export const EVENT_REMINDER_JOB = 'event.reminder';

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
