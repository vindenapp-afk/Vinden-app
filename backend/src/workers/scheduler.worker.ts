import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { QUEUES } from '../lib/queue/queues';
import {
  SCHEDULED_POST_PUBLISH_JOB,
  COUNTER_RECONCILE_JOB,
  EVENT_GO_LIVE_JOB,
  EVENT_GO_PAST_JOB,
  EVENT_REMINDER_JOB,
  WORK_ANALYTICS_ROLLUP_JOB,
  ACCOUNT_PURGE_JOB,
  ACCOUNT_PURGE_RECONCILE_JOB,
  OUTBOX_RETENTION_JOB,
} from '../lib/queue/job-names';
import { PrismaService } from '../lib/db/prisma.service';
import { MetricsService } from '../lib/metrics/metrics.service';
// Import from the service files, not the module barrels: a barrel re-exports its
// module, which provides this worker — going through it forms an import cycle
// that leaves the service undefined at injection time.
import { ContentService } from '../modules/content/content.service';
import { EventsService } from '../modules/events/events.service';
import { WorkAnalyticsService } from '../modules/works/work-analytics.service';
import { IdentityService } from '../modules/identity/identity.service';

/**
 * Stage 3 / WS7.2–7.3 — single consumer of the SCHEDULER queue. BullMQ binds one
 * worker per queue, so both delayed and repeatable jobs route through here by
 * job name:
 *   - scheduled-post.publish : promote one scheduled post at its fire time
 *   - counter.reconcile      : nightly recompute of denormalized counters from
 *                              source tables (corrects any counter-worker drift)
 */
/** How long a delivered outbox row is kept for de-duplication and forensics. */
const OUTBOX_RETENTION_DAYS = 7;

@Processor(QUEUES.SCHEDULER)
export class SchedulerWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(SchedulerWorker.name);

  constructor(
    private readonly content: ContentService,
    private readonly events: EventsService,
    private readonly prisma: PrismaService,
    private readonly workAnalytics: WorkAnalyticsService,
    private readonly identity: IdentityService,
    private readonly metrics: MetricsService,
    @InjectQueue(QUEUES.SCHEDULER) private readonly scheduler: Queue,
  ) {
    super();
  }

  /** Register the nightly repeatable jobs (idempotent by jobId key). */
  async onModuleInit() {
    // Delivered outbox rows are only a de-duplication/audit aid; without a sweep
    // the table grows by one row per domain event forever.
    await this.scheduler.add(
      OUTBOX_RETENTION_JOB,
      {},
      {
        repeat: { pattern: '0 4 * * *' }, // 04:00 daily
        jobId: OUTBOX_RETENTION_JOB,
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
    await this.scheduler.add(
      COUNTER_RECONCILE_JOB,
      {},
      {
        repeat: { pattern: '0 3 * * *' }, // 03:00 daily
        jobId: COUNTER_RECONCILE_JOB,
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
    // Stage 9: nightly Work-Section analytics rollup at 03:30.
    await this.scheduler.add(
      WORK_ANALYTICS_ROLLUP_JOB,
      {},
      {
        repeat: { pattern: '30 3 * * *' }, // 03:30 daily
        jobId: WORK_ANALYTICS_ROLLUP_JOB,
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
    // Recover requests whose delayed job was not enqueued or was lost.
    await this.scheduler.add(
      ACCOUNT_PURGE_RECONCILE_JOB,
      {},
      {
        repeat: { pattern: '0 * * * *' },
        jobId: ACCOUNT_PURGE_RECONCILE_JOB,
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case SCHEDULED_POST_PUBLISH_JOB:
        await this.content.publishScheduledPost(job.data.postId);
        return;
      // Stage 6: per-event lifecycle materialization + reminders. The delegate
      // methods are idempotent (WHERE-guarded / skip-guarded), so a redelivery
      // or a stale re-schedule is a safe no-op.
      case EVENT_GO_LIVE_JOB:
        await this.events.goLive(job.data.eventId);
        return;
      case EVENT_GO_PAST_JOB:
        await this.events.goPast(job.data.eventId);
        return;
      case EVENT_REMINDER_JOB:
        await this.events.remind(job.data.eventId);
        return;
      case COUNTER_RECONCILE_JOB:
        await this.reconcileCounters();
        return;
      // Stage 9: delegate the nightly rollup to the works barrel (the Stage-6
      // delegation precedent). Rolls up YESTERDAY (the just-completed day).
      case WORK_ANALYTICS_ROLLUP_JOB: {
        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        await this.workAnalytics.rollupDaily(yesterday);
        return;
      }
      // Stage 10: the delayed 30-day account purge. The delegate skip-guards
      // on accountStatus='pending_deletion', so a cancellation that raced the
      // fire (or a BullMQ redelivery after a partial run) is a safe no-op.
      case ACCOUNT_PURGE_JOB:
        await this.identity.purgeAccount(job.data.userId);
        return;
      case ACCOUNT_PURGE_RECONCILE_JOB:
        await this.reconcileOverdueAccountDeletions();
        return;
      case OUTBOX_RETENTION_JOB:
        await this.sweepDeliveredOutbox();
        return;
      default:
        this.logger.debug(`SchedulerWorker ignoring job: ${job.name}`);
    }
  }

  /**
   * Delete outbox rows that were delivered more than OUTBOX_RETENTION_DAYS ago.
   * Undelivered rows are never touched. Batched so a large backlog cannot hold a
   * long lock or bloat WAL in one statement; the (delivered_at, created_at)
   * index drives the scan. The retention window is far longer than BullMQ's
   * `removeOnComplete` age (1 h), so a swept row can no longer be re-enqueued
   * under a job id the queue still remembers.
   */
  async sweepDeliveredOutbox(): Promise<number> {
    const BATCH = 5000;
    const MAX_BATCHES = 40;
    let total = 0;
    for (let i = 0; i < MAX_BATCHES; i++) {
      const removed = await this.prisma.$executeRaw`
        DELETE FROM domain_event_outbox
        WHERE id IN (
          SELECT id FROM domain_event_outbox
          WHERE delivered_at IS NOT NULL
            AND delivered_at < now() - make_interval(days => ${OUTBOX_RETENTION_DAYS}::int)
          ORDER BY delivered_at
          LIMIT ${BATCH}
        )`;
      total += removed;
      if (removed < BATCH) break;
    }
    if (total > 0) this.logger.log(`Outbox retention: removed ${total} delivered rows`);
    return total;
  }

  /** Recover due deletions from SQL even if the Redis delayed job was lost. */
  async reconcileOverdueAccountDeletions(): Promise<void> {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const due = await this.prisma.user.findMany({
        where: {
          accountStatus: 'pending_deletion',
          deletedAt: { lte: cutoff },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 100,
      });
      if (due.length === 0) return;
      for (const user of due) {
        try {
          await this.identity.purgeAccount(user.id);
        } catch (error) {
          this.logger.error(
            `Overdue purge failed for ${user.id}: ${error instanceof Error ? error.name : 'UnknownError'}`,
          );
        }
      }
      cursor = due[due.length - 1].id;
      if (due.length < 100) return;
    }
  }

  /**
   * Recompute post/comment counters from their source tables. `share_count` has
   * no backing table (share is fire-and-forget) so it is intentionally excluded.
   *
   * Stage 10 (WS2.2): every statement now carries an `IS DISTINCT FROM` guard so
   * it only writes rows whose stored counter actually disagrees with the source.
   * Two reasons. First truth: `$executeRaw` returns rows MATCHED, so without the
   * guard the "drift" number these report is just the table size, and a gauge
   * built on it would alert every night forever. Second cost: the unguarded form
   * rewrote every non-deleted row nightly — a full table + index churn to fix a
   * handful of rows.
   */
  private async reconcileCounters() {
    const posts = await this.prisma.$executeRaw`
      UPDATE "posts" p SET
        "like_count"    = (SELECT count(*) FROM "reactions" r WHERE r."post_id" = p."id"),
        "comment_count" = (SELECT count(*) FROM "comments" c WHERE c."post_id" = p."id" AND c."deleted_at" IS NULL),
        "repost_count"  = (SELECT count(*) FROM "reposts" rp WHERE rp."post_id" = p."id"),
        "save_count"    = (SELECT count(*) FROM "post_saves" s WHERE s."post_id" = p."id")
      WHERE p."deleted_at" IS NULL
        AND (
          p."like_count"    IS DISTINCT FROM (SELECT count(*) FROM "reactions" r WHERE r."post_id" = p."id")
          OR p."comment_count" IS DISTINCT FROM (SELECT count(*) FROM "comments" c WHERE c."post_id" = p."id" AND c."deleted_at" IS NULL)
          OR p."repost_count"  IS DISTINCT FROM (SELECT count(*) FROM "reposts" rp WHERE rp."post_id" = p."id")
          OR p."save_count"    IS DISTINCT FROM (SELECT count(*) FROM "post_saves" s WHERE s."post_id" = p."id")
        )`;
    const comments = await this.prisma.$executeRaw`
      UPDATE "comments" c SET
        "like_count" = (SELECT count(*) FROM "comment_reactions" cr WHERE cr."comment_id" = c."id")
      WHERE c."deleted_at" IS NULL
        AND c."like_count" IS DISTINCT FROM
            (SELECT count(*) FROM "comment_reactions" cr WHERE cr."comment_id" = c."id")`;
    // Stage 5 (WS8.3): community member_count is mutated from six paths
    // (join/leave/ban/remove/approve/invite-accept) — reconcile the denorm
    // against the active-membership source of truth (C4 rule).
    const communities = await this.prisma.$executeRaw`
      UPDATE "communities" c SET
        "member_count" = (
          SELECT count(*) FROM "community_members" m
          WHERE m."community_id" = c."id" AND m."status" = 'active'
        )
      WHERE c."deleted_at" IS NULL
        AND c."member_count" IS DISTINCT FROM (
          SELECT count(*) FROM "community_members" m
          WHERE m."community_id" = c."id" AND m."status" = 'active'
        )`;
    // Stage 6 (WS8.3): recompute attendee_count from the attending rows (C4 rule
    // — every denormalized counter gets a nightly reconcile).
    const eventCounts = await this.prisma.$executeRaw`
      UPDATE "events" e SET
        "attendee_count" = (
          SELECT count(*) FROM "event_attendees" a
          WHERE a."event_id" = e."id" AND a."state" = 'attending'
        )
      WHERE e."deleted_at" IS NULL
        AND e."attendee_count" IS DISTINCT FROM (
          SELECT count(*) FROM "event_attendees" a
          WHERE a."event_id" = e."id" AND a."state" = 'attending'
        )`;
    // Stage 8 (WS3.4): recompute company follower_count from company_follows
    // (C4 rule — every denormalized counter gets a nightly reconcile).
    const companyFollowers = await this.prisma.$executeRaw`
      UPDATE "companies" c SET
        "follower_count" = (
          SELECT count(*) FROM "company_follows" f WHERE f."company_id" = c."id"
        )
      WHERE c."deleted_at" IS NULL
        AND c."follower_count" IS DISTINCT FROM (
          SELECT count(*) FROM "company_follows" f WHERE f."company_id" = c."id"
        )`;
    // Stage 9 (C4 rule): recompute the works-only denorm counters from source.
    // vouch_count from work_vouches (on non-deleted works), view_count from
    // work_views. Portfolios have no deleted_at — the parent post's does.
    const workVouchCounts = await this.prisma.$executeRaw`
      UPDATE "portfolios" pf SET
        "vouch_count" = (SELECT count(*) FROM "work_vouches" v WHERE v."post_id" = pf."post_id")
      FROM "posts" p WHERE p."id" = pf."post_id" AND p."deleted_at" IS NULL
        AND pf."vouch_count" IS DISTINCT FROM
            (SELECT count(*) FROM "work_vouches" v WHERE v."post_id" = pf."post_id")`;
    const workViewCounts = await this.prisma.$executeRaw`
      UPDATE "portfolios" pf SET
        "view_count" = (SELECT count(*) FROM "work_views" w WHERE w."post_id" = pf."post_id")
      FROM "posts" p WHERE p."id" = pf."post_id" AND p."deleted_at" IS NULL
        AND pf."view_count" IS DISTINCT FROM
            (SELECT count(*) FROM "work_views" w WHERE w."post_id" = pf."post_id")`;
    // Stage 6 (WS5.4): belt-and-braces lifecycle catch-up for jobs lost to a
    // queue-Redis incident. `past` first so an event past its end never lingers
    // as `live`. Reads already derive effective state — this only fixes the
    // materialized column that feeds indexes/analytics.
    const pastFlips = await this.prisma.$executeRaw`
      UPDATE "events" SET "status" = 'past'
      WHERE "status" IN ('upcoming', 'live') AND "end_at" <= now() AND "deleted_at" IS NULL`;
    const liveFlips = await this.prisma.$executeRaw`
      UPDATE "events" SET "status" = 'live'
      WHERE "status" = 'upcoming' AND "start_at" <= now() AND "end_at" > now()
        AND "deleted_at" IS NULL`;
    // WS2.2: publish the per-counter drift so the dashboard and the
    // `counter_drift_corrections > 100` alert have real numbers. Lifecycle
    // flips are deliberately NOT drift — an event crossing start_at is normal
    // state progression, not a lost message.
    for (const [counter, rows] of [
      ['posts', posts],
      ['comments', comments],
      ['communities', communities],
      ['event_attendees', eventCounts],
      ['company_followers', companyFollowers],
      ['work_vouches', workVouchCounts],
      ['work_views', workViewCounts],
    ] as const) {
      this.metrics.counterDriftCorrections.set({ counter }, rows);
    }

    this.logger.log(
      `Counter reconciliation done — DRIFT CORRECTED (posts=${posts}, comments=${comments}, ` +
        `communities=${communities}, eventCounts=${eventCounts}, ` +
        `companyFollowers=${companyFollowers}, ` +
        `workVouchCounts=${workVouchCounts}, workViewCounts=${workViewCounts}), ` +
        `lifecycle flips: past=${pastFlips}, live=${liveFlips}`,
    );
  }
}
