import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUES } from './queues';
import { MetricsService } from '../metrics/metrics.service';

const POLL_INTERVAL_MS = 15_000;
const STATES = ['waiting', 'active', 'delayed', 'failed'] as const;

/**
 * Stage 10 (WS2.1) — polls BullMQ job counts into the `queue_jobs` gauge every
 * 15s. This is the queue-depth signal the dev plan's dashboards/alerts (and
 * the future ECS worker-autoscaling policy) key on. Poll errors are logged and
 * swallowed — a Redis blip must not crash the process; the gauge just goes
 * stale, which the queue-depth alert's absence detection covers.
 */
@Injectable()
export class QueueMetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueMetricsService.name);
  private timer?: NodeJS.Timeout;
  private readonly queues: [string, Queue][];

  constructor(
    private readonly metrics: MetricsService,
    @InjectQueue(QUEUES.DOMAIN_EVENTS) domainEvents: Queue,
    @InjectQueue(QUEUES.NOTIFICATIONS) notifications: Queue,
    @InjectQueue(QUEUES.SCHEDULER) scheduler: Queue,
    @InjectQueue(QUEUES.ACTIVITY_LOG) activityLog: Queue,
    @InjectQueue(QUEUES.MEDIA_POSTPROC) mediaPostproc: Queue,
    @InjectQueue(QUEUES.SEARCH_INDEXER) searchIndexer: Queue,
    @InjectQueue(QUEUES.POST_COUNTERS) postCounters: Queue,
    @InjectQueue(QUEUES.PUSH) push: Queue,
    @InjectQueue(QUEUES.LINK_PREVIEW) linkPreview: Queue,
    @InjectQueue(QUEUES.ANALYTICS) analytics: Queue,
    @InjectQueue(QUEUES.ATS) ats: Queue,
    @InjectQueue(QUEUES.RESUME_PARSE) resumeParse: Queue,
    @InjectQueue(QUEUES.EXPORTS) exports: Queue,
  ) {
    this.queues = [
      [QUEUES.DOMAIN_EVENTS, domainEvents],
      [QUEUES.NOTIFICATIONS, notifications],
      [QUEUES.SCHEDULER, scheduler],
      [QUEUES.ACTIVITY_LOG, activityLog],
      [QUEUES.MEDIA_POSTPROC, mediaPostproc],
      [QUEUES.SEARCH_INDEXER, searchIndexer],
      [QUEUES.POST_COUNTERS, postCounters],
      [QUEUES.PUSH, push],
      [QUEUES.LINK_PREVIEW, linkPreview],
      [QUEUES.ANALYTICS, analytics],
      [QUEUES.ATS, ats],
      [QUEUES.RESUME_PARSE, resumeParse],
      [QUEUES.EXPORTS, exports],
    ];
  }

  onModuleInit() {
    this.timer = setInterval(() => void this.poll(), POLL_INTERVAL_MS);
    // Never keep the process alive just to poll metrics (jest, one-off scripts).
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async poll(): Promise<void> {
    for (const [name, queue] of this.queues) {
      try {
        const counts = await queue.getJobCounts(...STATES);
        for (const state of STATES) {
          this.metrics.queueJobs.set({ queue: name, state }, counts[state] ?? 0);
        }
      } catch (err) {
        this.logger.warn(`queue metrics poll failed for ${name}: ${(err as Error).message}`);
      }
    }
  }
}
