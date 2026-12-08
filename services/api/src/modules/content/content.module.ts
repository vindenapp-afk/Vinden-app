import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../../infra/queue/queues';
import { ContentController } from './content.controller';
import { EditorController } from './editor.controller';
import { EngagementController } from './engagement.controller';
import { ContentService } from './content.service';
import { PortfolioService } from './portfolio.service';
import { EngagementService } from './engagement.service';
import { PostCountersWorker } from '../../workers/post-counters.worker';
import { workerProviders } from '../../infra/queue/process-role';
import { GithubModule } from '../github';

@Module({
  // A module that declares a @Processor must register its queue here, or
  // @nestjs/bullmq instantiates the worker but never binds it to the queue.
  // The SchedulerWorker lives in SchedulerModule, which imports this module
  // (importing back would form a cycle).
  imports: [BullModule.registerQueue({ name: QUEUES.POST_COUNTERS }), GithubModule],
  // EngagementController is first so `GET /posts/saved` registers before the
  // parameterized `GET /posts/:id` in ContentController.
  controllers: [EngagementController, ContentController, EditorController],
  // Stage 10: PostCountersWorker runs only in worker/all roles (@Processor).
  providers: [
    ContentService,
    PortfolioService,
    EngagementService,
    ...workerProviders([PostCountersWorker]),
  ],
  exports: [ContentService, PortfolioService, EngagementService],
})
export class ContentModule {}
