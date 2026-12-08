import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../../infra/queue/queues';
import { ContentModule } from '../content';
import { WorksModule } from '../works';
import { IdentityModule } from '../identity';
import { SchedulerWorker } from './scheduler.worker';
import { workerProviders } from '../../infra/queue/process-role';

/**
 * Owns the SCHEDULER queue. BullMQ binds one worker per queue, so the single
 * SchedulerWorker routes delayed and repeatable jobs by name and delegates to
 * ContentService (scheduled posts), WorkAnalyticsService (nightly rollup) and
 * IdentityService (account purge). The worker runs only in worker/all roles.
 */
@Module({
  imports: [
    ContentModule,
    WorksModule,
    IdentityModule,
    BullModule.registerQueue({ name: QUEUES.SCHEDULER }),
  ],
  providers: [...workerProviders([SchedulerWorker])],
})
export class SchedulerModule {}
