import { Module } from '@nestjs/common';
import { FeedService } from './feed.service';
import { ContentModule } from '../content';

@Module({
  imports: [ContentModule], // reads content via the barrel; never reaches into its files
  providers: [FeedService],
  exports: [FeedService], // Stage 5: CommunitiesModule delegates the community feed here
})
export class FeedModule {}
