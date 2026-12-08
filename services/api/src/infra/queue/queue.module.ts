import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { HatchConfigService } from '../config/config.service';
import { QUEUES } from './queues';
import { EventDispatcher } from './event-dispatcher.service';
import { EventOutbox } from './event-outbox.service';
import { DelayedJobHelper } from './delayed-job.helper';
import { DlqService } from './dlq.service';
import { DispatcherWorker } from '../../workers/dispatcher.worker';
import { MediaPostProcWorker } from '../../workers/media-postproc.worker';
import { NotificationFanOutWorker } from '../../workers/notification-fan-out.worker';
import { AnalyticsRollupWorker } from '../../workers/analytics-rollup.worker';
import { AtsScoringWorker } from '../../workers/ats-scoring.worker';
import { ResumeParseWorker } from '../../workers/resume-parse.worker';
import { ExportWorker } from '../../workers/export.worker';
import { VerificationWorker } from '../../workers/verification.worker';
import { SandboxWorker } from '../../workers/sandbox.worker';
import { QueueMetricsService } from './queue-metrics.service';
import { workerProviders } from './process-role';
import { GithubCoreModule } from '../../domain/github/github.module';
import {
  VERIFICATION_BACKOFF_BASE_MS,
  VERIFICATION_BACKOFF_TYPE,
} from '../../domain/verification/sidecar-failures';

/**
 * Derive BullMQ connection *options* (not a live client) from a redis URL.
 *
 * Passing a shared IORedis instance makes every Queue and Worker reuse one
 * connection; because BullMQ workers issue blocking reads, only the first
 * worker to grab that connection consumes and the rest starve. Returning options
 * lets BullMQ create an isolated connection per queue/worker, so all consumers run.
 */
function redisConnectionOptions(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    username: u.username || undefined,
    password: u.password || undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: (config: HatchConfigService): any => {
        return {
          connection: redisConnectionOptions(config.get('REDIS_QUEUE_URL')),
          // Stage 10 (WS1.1): global retry + retention defaults. Before this,
          // dispatcher fan-out jobs were added with only a jobId — completed
          // jobs were never removed, so the noeviction queue Redis grew without
          // bound. Retries are safe by construction: every consumer extends
          // IdempotentEventHandler (event_id dedupe), so a redelivery no-ops.
          // Per-queue defaultJobOptions (e.g. RESUME_PARSE) still override.
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: { age: 3600, count: 10_000 },
            removeOnFail: { age: 7 * 86_400, count: 5_000 },
          },
        };
      },
      inject: [HatchConfigService],
    }),
    BullModule.registerQueue(
      { name: QUEUES.DOMAIN_EVENTS },
      { name: QUEUES.NOTIFICATIONS },
      { name: QUEUES.SCHEDULER },
      { name: QUEUES.ACTIVITY_LOG },
      { name: QUEUES.MEDIA_POSTPROC },
      { name: QUEUES.SEARCH_INDEXER },
      { name: QUEUES.POST_COUNTERS },
      { name: QUEUES.ANALYTICS },
      // Stage 7: ATS was reserved since Stage 0 but never registered; RESUME_PARSE is new.
      { name: QUEUES.ATS },
      {
        name: QUEUES.RESUME_PARSE,
        // Transient sidecar/Groq failures ride BullMQ retries; terminal 422s
        // are handled in-worker without throwing (WS8.2).
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
        },
      },
      // Stage 10: account data exports.
      { name: QUEUES.EXPORTS },
      {
        // Job matching. Embedding failures are swallowed in-service (matching
        // degrades to lexical), so retries here only cover DB blips.
        name: QUEUES.MATCH_INDEX,
        defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      },
      {
        name: QUEUES.VERIFICATION,
        // Vinden V1: transient sidecar/GitHub-rate/Groq failures ride BullMQ
        // retries; terminal 422s are handled in-worker without throwing (WS4).
        // Provider configuration errors fail on the first attempt and invalid
        // model output gets one retry (domain/verification/sidecar-failures.ts).
        // The custom backoff is exponential from 2 s, or the provider's
        // Retry-After when longer; VerificationWorker registers the strategy.
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: VERIFICATION_BACKOFF_TYPE, delay: VERIFICATION_BACKOFF_BASE_MS },
        },
      },
      {
        // Sandbox prototype: a busy or unreachable runner is retried; a
        // finished run (even a failing build) is a result, never retried.
        name: QUEUES.SANDBOX,
        defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 30_000 } },
      },
    ),
    // VerificationWorker reads the author's GitHub token for submission runs.
    GithubCoreModule,
  ],
  providers: [
    // Always present in both roles: the event PRODUCER + queue metrics poller.
    EventDispatcher,
    EventOutbox,
    DelayedJobHelper,
    QueueMetricsService,
    // Stage 10: workers only run when PROCESS_ROLE ∈ {worker, all}. On `api`
    // tasks these are omitted, so no @Processor binds and no queue is consumed.
    // DlqService also only runs alongside workers to avoid duplicate captures.
    ...workerProviders([
      DlqService,
      DispatcherWorker,
      MediaPostProcWorker,
      NotificationFanOutWorker,
      AnalyticsRollupWorker,
      AtsScoringWorker,
      ResumeParseWorker,
      ExportWorker,
      VerificationWorker,
      SandboxWorker,
    ]),
  ],
  exports: [EventDispatcher, EventOutbox, DelayedJobHelper, BullModule],
})
export class QueueModule {}
