import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../db/prisma.service';
import { DomainEvent } from '../events';
import { QUEUES } from './queues';

/** SQL retains the event until Redis acknowledges it. Consumers remain at-least-once. */
@Injectable()
export class EventOutbox implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventOutbox.name);
  private timer?: ReturnType<typeof setInterval>;
  private draining?: Promise<void>;
  private stopping = false;
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.DOMAIN_EVENTS) private readonly queue: Queue,
  ) {}

  async record(tx: Prisma.TransactionClient, event: DomainEvent): Promise<void> {
    await tx.$executeRaw`INSERT INTO domain_event_outbox (id, event) VALUES (${event.event_id}::text, ${JSON.stringify(event)}::jsonb) ON CONFLICT (id) DO NOTHING`;
  }

  async deliver(id?: string): Promise<boolean> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<{ id: string; event: DomainEvent }[]>`
          SELECT id, event FROM domain_event_outbox
          WHERE delivered_at IS NULL AND (${id ?? null}::text IS NULL OR id = ${id ?? null}::text)
          ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;
          const row = rows[0];
          if (!row) return false;
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              this.queue.add(row.event.type, row.event, {
                jobId: row.id,
                removeOnComplete: { age: 3600 },
                removeOnFail: { age: 86400 },
              }),
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('Outbox enqueue deadline')), 3000);
              }),
            ]);
          } finally {
            clearTimeout(timer);
          }
          await tx.$executeRaw`UPDATE domain_event_outbox SET delivered_at = now() WHERE id = ${row.id}::text`;
          return true;
        },
        { maxWait: 1000, timeout: 6000 },
      );
    } catch {
      this.logger.warn('Event delivery deferred; the durable outbox will retry.');
      return false;
    }
  }

  async flush(): Promise<void> {
    if (this.draining) return this.draining;
    this.draining = (async () => {
      for (let i = 0; i < 25 && !this.stopping; i++) if (!(await this.deliver())) break;
    })();
    try {
      await this.draining;
    } finally {
      this.draining = undefined;
    }
  }
  onModuleInit() {
    this.timer = setInterval(() => void this.flush(), 1000);
    this.timer.unref();
  }
  async onModuleDestroy() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.draining;
  }
}
