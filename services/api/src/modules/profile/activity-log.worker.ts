import { Prisma } from '@prisma/client';
import { Injectable, Logger } from '@nestjs/common';
import { Processor } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { QUEUES } from '../../infra/queue/queues';
import { PrismaService } from '../../infra/db/prisma.service';
import { DomainEvent } from '../../infra/events/event-envelope';
import { IdempotentEventHandler } from '../../infra/queue/idempotent-handler';
import { generateId } from '../../infra/db/id.helper';

@Injectable()
@Processor(QUEUES.ACTIVITY_LOG)
export class ActivityLogWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(ActivityLogWorker.name);

  get consumerName() {
    return 'activity-log';
  }

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<DomainEvent>): Promise<void> {
    await this.handle(job.data);
  }

  async handle(event: DomainEvent<any>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$executeRaw`
        INSERT INTO event_consumer_receipts (consumer, event_id)
        VALUES (${this.consumerName}, ${event.event_id})
        ON CONFLICT (consumer, event_id) DO NOTHING`;
      if (inserted) await this.apply(event, tx);
    });
  }

  private async apply(event: DomainEvent<any>, tx: Prisma.TransactionClient): Promise<void> {
    const { type, entity_type, entity_id, actor_id, payload } = event;

    if (!actor_id) {
      this.logger.debug(`Skipping event ${type} with no actor_id`);
      return;
    }

    let displayString = '';
    switch (type) {
      case 'community.joined':
        displayString = 'Joined a community';
        break;
      // Stage 5: community created (actor = creator)
      case 'community.created':
        displayString = 'Created a community';
        break;
      case 'onboarding.completed':
        displayString = 'Joined Hatch';
        break;
      case 'experience.added':
        displayString = 'Added a new experience';
        break;
      case 'profile.updated':
        displayString = 'Updated their profile';
        break;
      case 'user.topics_set':
        displayString = 'Updated their interests';
        break;
      // Stage 3: content activity (actor is the post author / actor)
      case 'post.published':
        displayString = 'Published a post';
        break;
      case 'work.published':
        displayString = 'Added a work item';
        break;
      case 'comment.added':
        displayString = 'Commented on a post';
        break;
      // Stage 8: company (public facts only). Deliberately NO arms for
      // application.status_changed / interview.* — a public timeline saying
      // "rejected an applicant" leaks both sides of §15.2's wall.
      case 'company.created':
        displayString = 'Created a company';
        break;
      case 'company.followed':
        displayString = 'Started following a company';
        break;
      // Stage 9: work section (public facts). No arm for work.* views — a private
      // signal, not timeline material.
      case 'work.vouched':
        displayString = 'Vouched for a work';
        break;
      case 'work.shared_to_community':
        displayString = 'Shared a work to a community';
        break;
      default:
        this.logger.debug(`Activity log worker ignoring unhandled event type: ${type}`);
        return;
    }

    await tx.activityLog.create({
      data: {
        id: generateId(),
        userId: actor_id,
        activityType: type,
        entityType: entity_type,
        entityId: entity_id,
        displayString,
      },
    });

    this.logger.log(`Created activity log for ${type} by user ${actor_id}`);
  }
}
