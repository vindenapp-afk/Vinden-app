import { Module } from '@nestjs/common';
import { GithubCoreModule } from '../../domain/github';
import { GithubController } from './github.controller';

@Module({
  imports: [GithubCoreModule],
  controllers: [GithubController],
  // Re-exported so feature modules that import GithubModule get GithubService.
  exports: [GithubCoreModule],
})
export class GithubModule {}
