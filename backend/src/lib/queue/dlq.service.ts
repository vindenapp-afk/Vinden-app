import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, QueueEvents } from 'bullmq';
import { PrismaService } from '../db/prisma.service';
import { HatchConfigService } from '../config/config.service';
import { QUEUES } from './queues';

const MONITORED_QUEUES = Object.values(QUEUES);

/**
 * Stage 10 (WS1.2) — Dead-letter capture. Creates a QueueEvents listener per
 * queue and persists exhausted jobs (all retries spent) into the
 * `dead_letter_jobs` table. Ops can then inspect + replay via the CLI script
 * (`scripts/replay-dlq.ts`) or a future admin endpoint.
 *
 * QueueEvents uses a dedicated Redis connection per queue (read-only subscriber,
 * XREAD-based) — no interference with the workers' blocking reads.
 */
@Injectable()
export class DlqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DlqService.name);
  private readonly listeners: QueueEvents[] = [];
  private readonly queues = new Map<string, Queue>();
  private connection!: Record<string, any>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
  ) {}

  onModuleInit() {
    const url = this.config.get('REDIS_QUEUE_URL');
    const parsed = new URL(url);
    this.connection = {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 6379,
      username: parsed.username || undefined,
      password: parsed.password || undefined,
      tls: parsed.protocol === 'rediss:' ? {} : undefined,
      maxRetriesPerRequest: null,
    };

    for (const queueName of MONITORED_QUEUES) {
      const qe = new QueueEvents(queueName, { connection: this.connection });
      qe.on('failed', async ({ jobId, failedReason, prev }) => {
        if (prev !== 'active') return;
        try {
          await this.capture(queueName, jobId, failedReason);
        } catch (err) {
          this.logger.warn(
            `DLQ capture failed for ${queueName}/${jobId}: ${(err as Error).message}`,
          );
        }
      });
      this.listeners.push(qe);
    }
    this.logger.log(`DLQ listeners attached to ${MONITORED_QUEUES.length} queues`);
  }

  async onModuleDestroy() {
    await Promise.all(this.listeners.map((qe) => qe.close()));
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }

  private getQueue(name: string): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.connection });
      this.queues.set(name, q);
    }
    return q;
  }

  private async capture(
    queueName: string,
    jobId: string,
    failedReason: string,
  ): Promise<void> {
    const queue = this.getQueue(queueName);
    const job = await queue.getJob(jobId);
    if (!job) return;

    // Final failures only: retries spent, or failed on purpose before that
    // (UnrecoverableError, e.g. a provider configuration error) — the job is
    // then in the failed set although attemptsMade < attempts.
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts && !(await job.isFailed())) return;

    await this.prisma.deadLetterJob.create({
      data: {
        queue: queueName,
        jobName: job.name,
        jobId: job.id ?? null,
        payload: job.data as any,
        error: failedReason || 'unknown',
        attempts: job.attemptsMade,
      },
    });
    this.logger.warn(
      `DLQ captured: ${queueName}/${job.name} (${job.id}) after ${job.attemptsMade} attempts`,
    );
  }
}
