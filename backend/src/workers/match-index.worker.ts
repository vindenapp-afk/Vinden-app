import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import { IdempotentEventHandler } from '../lib/queue/idempotent-handler';
import { MatchIndexService } from '../modules/jobs/match-index.service';

/**
 * Keeps job-matching vectors current.
 *
 * SEEKER side — anything that changes what a user can evidence:
 *   work.published                 new/changed claimed skills
 *   work.verification.completed    claims become verified (the big one)
 *   resume.parsed                  résumé keywords land
 *
 * JOB side — anything that changes a job's text or listability:
 *   job.published / job.updated / job.status_changed / job.deleted
 *
 * Embedding failures are swallowed inside MatchIndexService (it returns null
 * rather than throwing), so a sidecar outage degrades matching to lexical-only
 * instead of parking events in the retry queue forever.
 */
@Processor(QUEUES.MATCH_INDEX, { concurrency: 3 })
export class MatchIndexWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(MatchIndexWorker.name);

  get consumerName() {
    return 'match-index-worker';
  }

  constructor(private readonly index: MatchIndexService) {
    super();
  }

  async handle(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'work.published':
      case 'work.verification.completed': {
        // Both carry the owner: work.published as authorId, verification as
        // targetUserId (the actor there can be the system).
        const payload = event.payload as { authorId?: string; targetUserId?: string };
        const userId = payload.targetUserId ?? payload.authorId ?? event.actor_id;
        if (!userId) return;
        const res = await this.index.rebuildSeekerProfile(userId);
        this.logger.log(
          `Rebuilt match profile for ${userId}: ${res.skills} skills, embedded=${res.embedded}`,
        );
        return;
      }

      case 'resume.parsed': {
        const payload = event.payload as { userId?: string };
        const userId = payload.userId ?? event.actor_id;
        if (!userId) return;
        await this.index.rebuildSeekerProfile(userId);
        this.logger.log(`Rebuilt match profile for ${userId} after résumé parse`);
        return;
      }

      case 'job.published':
      case 'job.updated':
      case 'job.status_changed':
      case 'job.deleted': {
        // entityId is the job for every job.* event.
        await this.index.indexJob(event.entity_id);
        return;
      }

      default:
        this.logger.debug(`match-index ignoring event type: ${event.type}`);
    }
  }
}
