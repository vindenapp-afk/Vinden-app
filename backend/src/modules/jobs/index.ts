export { JobsModule } from './jobs.module';
export { JobsService } from './jobs.service';
export { RecruiterJobsService } from './recruiter.service';
// Job matching — exported for scripts/backfill-match-index.ts.
export { MatchIndexService } from './match-index.service';
// Request schemas reused by the company module's recruiter endpoints.
export {
  createJobBodySchema,
  CreateJobBodyDto,
  setJobStatusSchema,
  SetJobStatusDto,
  updateJobSchema,
  UpdateJobDto,
  type CreateJobBodyInput,
  type UpdateJobInput,
} from './schemas/job.schema';
