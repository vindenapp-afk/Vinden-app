import { Module } from '@nestjs/common';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { SearchIndexerWorker } from '../../workers/search-indexer.worker';
import { workerProviders } from '../../infra/queue/process-role';

@Module({
  controllers: [SearchController],
  // Stage 10: the indexer carries an @Processor, so it must be role-gated like
  // every other worker — provided unconditionally it binds on `api` tasks too
  // and those consume the search-indexer queue alongside serving requests.
  providers: [SearchService, ...workerProviders([SearchIndexerWorker])],
  exports: [SearchService],
})
export class SearchModule {}
