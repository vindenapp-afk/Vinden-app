import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import { PrismaService } from '../lib/db/prisma.service';
import { IdempotentEventHandler } from '../lib/queue/idempotent-handler';

/**
 * Stage 3 / WS7.1 — maintains denormalized engagement counters off the event
 * bus, never in the request path. Extends IdempotentEventHandler so a BullMQ
 * redelivery of the same event_id cannot double-count. All writes are atomic
 * (`col = col ± 1`); decrements floor at 0 so transient drift never shows a
 * negative. Nightly reconciliation (SchedulerWorker) corrects any residual drift.
 */
@Processor(QUEUES.POST_COUNTERS, { concurrency: 5 })
export class PostCountersWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(PostCountersWorker.name);

  get consumerName() {
    return 'post-counters-worker';
  }

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async handle(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'post.liked':
        return this.bumpPost(event.entity_id, 'like_count', +1);
      case 'post.unliked':
        return this.bumpPost(event.entity_id, 'like_count', -1);
      case 'comment.added':
        return this.bumpPost(event.entity_id, 'comment_count', +1);
      case 'comment.deleted':
        return this.bumpPost(event.entity_id, 'comment_count', -1);
      case 'post.reposted':
        return this.bumpPost(event.entity_id, 'repost_count', +1);
      case 'post.unreposted':
        return this.bumpPost(event.entity_id, 'repost_count', -1);
      case 'post.saved':
        return this.bumpPost(event.entity_id, 'save_count', +1);
      case 'post.unsaved':
        return this.bumpPost(event.entity_id, 'save_count', -1);
      case 'post.shared':
        return this.bumpPost(event.entity_id, 'share_count', +1);
      case 'comment.liked':
        return this.bumpComment(event.entity_id, +1);
      case 'comment.unliked':
        return this.bumpComment(event.entity_id, -1);
      // Stage 9 — vouch_count is a works-only denorm on `portfolios`.
      case 'work.vouched':
        return this.bumpPortfolioVouch(event.entity_id, +1);
      case 'work.vouch_withdrawn':
        return this.bumpPortfolioVouch(event.entity_id, -1);
      default:
        this.logger.debug(`post-counters ignoring event type: ${event.type}`);
    }
  }

  private async bumpPost(
    postId: string,
    column: 'like_count' | 'comment_count' | 'repost_count' | 'save_count' | 'share_count',
    delta: number,
  ) {
    const col = Prisma.raw(`"${column}"`);
    if (delta >= 0) {
      await this.prisma
        .$executeRaw`UPDATE "posts" SET ${col} = ${col} + ${delta} WHERE "id" = ${postId}::uuid`;
    } else {
      await this.prisma
        .$executeRaw`UPDATE "posts" SET ${col} = GREATEST(0, ${col} - ${-delta}) WHERE "id" = ${postId}::uuid`;
    }
  }

  private async bumpPortfolioVouch(postId: string, delta: number) {
    if (delta >= 0) {
      await this.prisma
        .$executeRaw`UPDATE "portfolios" SET "vouch_count" = "vouch_count" + ${delta} WHERE "post_id" = ${postId}::uuid`;
    } else {
      await this.prisma
        .$executeRaw`UPDATE "portfolios" SET "vouch_count" = GREATEST(0, "vouch_count" - ${-delta}) WHERE "post_id" = ${postId}::uuid`;
    }
  }

  private async bumpComment(commentId: string, delta: number) {
    if (delta >= 0) {
      await this.prisma
        .$executeRaw`UPDATE "comments" SET "like_count" = "like_count" + ${delta} WHERE "id" = ${commentId}::uuid`;
    } else {
      await this.prisma
        .$executeRaw`UPDATE "comments" SET "like_count" = GREATEST(0, "like_count" - ${-delta}) WHERE "id" = ${commentId}::uuid`;
    }
  }
}
