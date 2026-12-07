import { Module } from '@nestjs/common';
import { GithubService } from './github.service';

/**
 * GitHub App connection core (tokens, repositories, submissions). Lives in
 * lib so both the HTTP module (modules/github) and the verification worker
 * use it without lib or workers importing a feature module.
 */
@Module({
  providers: [GithubService],
  exports: [GithubService],
})
export class GithubCoreModule {}
