import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Job } from 'bullmq';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import { PrismaService } from '../lib/db/prisma.service';
import { IdempotentEventHandler } from '../lib/queue/idempotent-handler';

/**
 * Stage 5 / WS8 — daily community analytics rollup. Projects the event stream
 * into pre-aggregated `community_analytics_daily` rows (arch §12.3: analyst
 * metrics are NEVER computed live off transactional tables). Each event does a
 * single race-safe `INSERT … ON CONFLICT DO UPDATE SET col = col + 1`, so
 * concurrency is safe. A PostgreSQL receipt commits with the increment so a
 * crash or BullMQ redelivery cannot lose or double-count an event.
 *
 * Content events (post.published/liked, comment.added) carry a post id; the
 * worker resolves the post's community_id and no-ops for non-community content.
 */
@Processor(QUEUES.ANALYTICS, { concurrency: 5 })
export class AnalyticsRollupWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(AnalyticsRollupWorker.name);

  get consumerName() {
    return 'analytics-rollup';
  }

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  // The Redis base class claims events before their effects. Analytics needs
  // its receipt and increment in one SQL transaction instead.
  async process(job: Job<DomainEvent>): Promise<void> {
    await this.handle(job.data);
  }

  /** Maps an event type to the counter column it increments. */
  private columnFor(eventType: string): string | null {
    switch (eventType) {
      case 'community.joined':
        return 'members_joined';
      case 'community.left':
      case 'community.member_removed':
      case 'community.member_banned':
        return 'members_left';
      case 'post.published':
        return 'posts_created';
      case 'post.liked':
        return 'reactions';
      case 'comment.added':
        return 'comments';
      // Stage 6: the two reserved community-analytics columns light up.
      case 'event.created':
        return 'events_created';
      case 'event.rsvp':
        return 'rsvps';
      default:
        return null;
    }
  }

  async handle(event: DomainEvent): Promise<void> {
    const column = this.columnFor(event.type);
    if (event.type === 'community.created') {
      // Ensure a row exists for the create date so growth series start cleanly.
      await this.resolveAndRoll(event, null);
      return;
    }
    if (!column) {
      this.logger.debug(`analytics-rollup ignoring event type: ${event.type}`);
      return;
    }
    await this.resolveAndRoll(event, column);
  }

  private async resolveAndRoll(event: DomainEvent, column: string | null): Promise<void> {
    const communityId = await this.resolveCommunityId(event);
    if (!communityId) return; // non-community content — no-op

    const occurred = new Date(event.occurred_at);
    const date = occurred.toISOString().slice(0, 10); // UTC YYYY-MM-DD
    const hour = occurred.getUTCHours().toString();

    // Snapshot the current member count (cheap read; last write ≈ EOD count).
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { memberCount: true },
    });
    const snapshot = community?.memberCount ?? 0;

    // Column name is from a fixed internal whitelist (columnFor) — never user
    // input — so it is safe to interpolate as a raw identifier.
    const colSql = column ? Prisma.raw(`"${column}"`) : null;
    const incExpr = colSql
      ? Prisma.sql`, ${colSql} = community_analytics_daily.${colSql} + 1`
      : Prisma.empty;
    const insertCol = colSql ? Prisma.sql`, ${colSql}` : Prisma.empty;
    const insertVal = colSql ? Prisma.sql`, 1` : Prisma.empty;

    await this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$executeRaw`
        INSERT INTO event_consumer_receipts (consumer, event_id)
        VALUES (${this.consumerName}, ${event.event_id})
        ON CONFLICT (consumer, event_id) DO NOTHING`;
      if (!inserted) return;

      await tx.$executeRaw`
        INSERT INTO community_analytics_daily
          (community_id, date, member_count_snapshot, hourly_activity${insertCol})
        VALUES
          (${communityId}::uuid, ${date}::date, ${snapshot}, jsonb_build_object(${hour}::text, 1)${insertVal})
        ON CONFLICT (community_id, date) DO UPDATE SET
          member_count_snapshot = EXCLUDED.member_count_snapshot,
          hourly_activity = jsonb_set(
            community_analytics_daily.hourly_activity,
            ARRAY[${hour}::text],
            (COALESCE(community_analytics_daily.hourly_activity->>${hour}::text, '0')::int + 1)::text::jsonb
          )${incExpr}
      `;
    });
  }

  /**
   * Community events carry payload.communityId. Content events carry a post id
   * as entity_id → resolve the post's community_id (null ⇒ not a community post).
   */
  private async resolveCommunityId(event: DomainEvent): Promise<string | null> {
    const payload = (event.payload ?? {}) as { communityId?: string };
    if (payload.communityId) return payload.communityId;

    if (
      event.type === 'post.published' ||
      event.type === 'post.liked' ||
      event.type === 'comment.added'
    ) {
      const post = await this.prisma.post.findUnique({
        where: { id: event.entity_id },
        select: { communityId: true },
      });
      return post?.communityId ?? null;
    }
    return null;
  }
}
