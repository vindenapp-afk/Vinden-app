import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUES } from './queues';
import { MetricsService } from '../metrics/metrics.service';

const POLL_INTERVAL_MS = 15_000;
const EMF_NAMESPACE = 'Hatch/Queues';
const EMF_ENABLED = process.env.METRICS_EMF === 'true';
const STATES = ['waiting', 'active', 'delayed', 'failed'] as const;

/**
 * Stage 10 (WS2.1) — polls BullMQ job counts into the `queue_jobs` gauge every
 * 15s. This is the queue-depth signal the dev plan's dashboards/alerts (and
 * the ECS worker-autoscaling policy, via CloudWatch EMF) key on. Poll errors are logged and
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
    @InjectQueue(QUEUES.VERIFICATION) verification: Queue,
    @InjectQueue(QUEUES.MATCH_INDEX) matchIndex: Queue,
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
      // The two LLM/provider-bound queues. They were missing, so the slowest
      // and costliest work was the only work with no depth gauge or alert.
      [QUEUES.VERIFICATION, verification],
      [QUEUES.MATCH_INDEX, matchIndex],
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
    const totals = { waiting: 0, active: 0, delayed: 0, failed: 0 };
    let polled = 0;
    for (const [name, queue] of this.queues) {
      try {
        const counts = await queue.getJobCounts(...STATES);
        for (const state of STATES) {
          const value = counts[state] ?? 0;
          this.metrics.queueJobs.set({ queue: name, state }, value);
          totals[state] += value;
        }
        polled++;
        if (EMF_ENABLED)
          this.emitEmf(
            { Queue: name },
            {
              QueueWaiting: counts.waiting ?? 0,
              QueueActive: counts.active ?? 0,
              QueueDelayed: counts.delayed ?? 0,
              QueueFailed: counts.failed ?? 0,
            },
          );
      } catch (err) {
        this.logger.warn(`queue metrics poll failed for ${name}: ${(err as Error).message}`);
      }
    }
    // Aggregate (no dimension): the single series the worker autoscaling policy
    // and the "queues behind" alarm track. Skipped when nothing could be read,
    // so a Redis outage reads as missing data, not as "all queues empty".
    if (EMF_ENABLED && polled > 0) {
      this.emitEmf(
        {},
        {
          WaitingTotal: totals.waiting,
          ActiveTotal: totals.active,
          FailedTotal: totals.failed,
        },
      );
    }
  }

  /**
   * CloudWatch Embedded Metric Format: a structured log line that CloudWatch
   * Logs turns into metrics with no agent, SDK or IAM permission beyond the log
   * group the task already writes to. Enabled with METRICS_EMF=true (ECS only).
   */
  private emitEmf(dimensions: Record<string, string>, values: Record<string, number>): void {
    const dimensionKeys = Object.keys(dimensions);
    const record = {
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          {
            Namespace: EMF_NAMESPACE,
            Dimensions: dimensionKeys.length ? [dimensionKeys] : [[]],
            Metrics: Object.keys(values).map((Name) => ({ Name, Unit: 'Count' })),
          },
        ],
      },
      ...dimensions,
      ...values,
    };
    process.stdout.write(`${JSON.stringify(record)}
`);
  }
}
