import { Module } from '@nestjs/common';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { ActivityLogWorker } from './activity-log.worker';
import { WorksModule } from '../works';
import { FeedModule } from '../feed';
import { workerProviders } from '../../infra/queue/process-role';

@Module({
  // Stage 9: the profile detail embeds per-skill micro-references via the works
  // barrel (VouchesService). Acyclic — WorksModule imports only content + libs.
  // Stage 10: the profile posts tab delegates to FeedService (author-filtered
  // feed). FeedModule imports only ContentModule — acyclic.
  imports: [WorksModule, FeedModule],
  controllers: [ProfileController],
  // Stage 10: the activity-log worker carries an @Processor, so it is role-gated
  // like every other worker — otherwise `api` tasks consume the queue too.
  providers: [ProfileService, ...workerProviders([ActivityLogWorker])],
  exports: [ProfileService],
})
export class ProfileModule {}
