import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUES } from '../../lib/queue/queues';
import { ContentController } from './content.controller';
import { EditorController } from './editor.controller';
import { EngagementController } from './engagement.controller';
import { ContentService } from './content.service';
import { BlogService } from './blog.service';
import { PortfolioService } from './portfolio.service';
import { EngagementService } from './engagement.service';
import { PostCountersWorker } from '../../workers/post-counters.worker';
import { workerProviders } from '../../lib/queue/process-role';

@Module({
  // A module that declares a @Processor must register its queue here, or
  // @nestjs/bullmq instantiates the worker but never binds it to the queue.
  // The SchedulerWorker moved to EventsModule (Stage 6) — it now delegates to
  // both ContentService and EventsService, and EventsModule imports this module
  // (importing back would form a cycle).
  imports: [BullModule.registerQueue({ name: QUEUES.POST_COUNTERS })],
  // EngagementController is first so `GET /posts/saved` registers before the
  // parameterized `GET /posts/:id` in ContentController.
  controllers: [EngagementController, ContentController, EditorController],
  // Stage 10: PostCountersWorker runs only in worker/all roles (@Processor).
  providers: [
    ContentService,
    BlogService,
    PortfolioService,
    EngagementService,
    ...workerProviders([PostCountersWorker]),
  ],
  exports: [ContentService, BlogService, PortfolioService, EngagementService],
})
export class ContentModule {}
