import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../../lib/queue/queues';
import { ContentModule } from '../content';
import { WorksModule } from '../works';
import { IdentityModule } from '../identity';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { RsvpService } from './rsvp.service';
import { DiscoveryService } from './discovery.service';
import { SchedulerWorker } from '../../workers/scheduler.worker';
import { workerProviders } from '../../lib/queue/process-role';

/**
 * Stage 6: Events. Owns all `events*` tables. Imports the ContentModule barrel
 * only (for `ContentService.createEventCard` / `moderatorDeletePost`); it must
 * NOT import CommunitiesModule — communities imports the events barrel for
 * moderation, so importing back would be a cycle. Community gates go through
 * `lib/community/membership.ts`. Prisma, EventDispatcher, and DelayedJobHelper
 * are global.
 */
@Module({
  // Registers the SCHEDULER queue so its @Processor (SchedulerWorker, moved here
  // in Stage 6) binds. The worker delegates lifecycle/reminder jobs to
  // EventsService and scheduled-post publish to ContentService (via the import).
  // Stage 9: WorksModule is imported so the SchedulerWorker can delegate the
  // nightly work-analytics rollup to WorkAnalyticsService (the Stage-6 pattern —
  // it already delegates to ContentService + EventsService). Acyclic: WorksModule
  // imports only ContentModule, never EventsModule.
  // Stage 10: IdentityModule joins for the SchedulerWorker's account-purge arm
  // (IdentityService delegation — same pattern as Content/Events/Works above;
  // acyclic: identity imports no domain modules).
  imports: [
    ContentModule,
    WorksModule,
    IdentityModule,
    BullModule.registerQueue({ name: QUEUES.SCHEDULER }),
  ],
  controllers: [EventsController],
  // Stage 10: SchedulerWorker (@Processor + repeatable-job registration) runs
  // only in worker/all roles — api tasks must not register the nightly jobs.
  providers: [EventsService, RsvpService, DiscoveryService, ...workerProviders([SchedulerWorker])],
  exports: [EventsService],
})
export class EventsModule {}
