import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { PreferencesService } from './preferences.service';
import { ResumeService } from './resume.service';
import { ApplicationsService } from './applications.service';
import { DiscoveryService } from './discovery.service';
import { RecruiterJobsService } from './recruiter.service';
import { MatchFeedService } from './match-feed.service';
import { MatchIndexService } from './match-index.service';
import { MatchIndexWorker } from '../../workers/match-index.worker';
import { workerProviders } from '../../lib/queue/process-role';

/**
 * Stage 7: Jobs & ATS. Owns the `companies` stub (temporarily — Stage 8's
 * Company module takes it over), `jobs*`, `job_saves`, `job_hides`,
 * `job_applications`, `job_preferences`, `candidate_resumes`. Imports no other
 * domain module (§1 boundary rules) — reports go through `lib/reports`, media
 * validation is inlined, and applicant profile data is read only by the workers.
 * `JobsService` is exported for Stage 8's `POST /companies/:id/jobs` (barrel).
 */
@Module({
  controllers: [JobsController],
  providers: [
    JobsService,
    PreferencesService,
    ResumeService,
    ApplicationsService,
    DiscoveryService,
    RecruiterJobsService,
    // Job matching: MatchFeedService ranks the filtered feed, MatchIndexService
    // maintains the vectors. The worker is role-gated like every other @Processor.
    MatchFeedService,
    MatchIndexService,
    ...workerProviders([MatchIndexWorker]),
  ],
  // Stage 8: the Company module reaches these through the barrel (authz-free —
  // it asserts recruiter first). JobsService owns the writes; RecruiterJobsService
  // owns the recruiter reads.
  // MatchIndexService is exported for the backfill script (scripts/backfill-match-index.ts).
  exports: [JobsService, RecruiterJobsService, MatchIndexService],
})
export class JobsModule {}
