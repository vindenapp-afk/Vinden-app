import { WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { Job } from 'bullmq';
import Redis from 'ioredis';
import { CACHE_REDIS } from '../redis/redis.provider';
import { DomainEvent } from '../domain';

export abstract class IdempotentEventHandler extends WorkerHost {
  // Property injection, not constructor injection: Nest's @Inject() param
  // metadata is inherited additively across the constructor chain, so a
  // base-class constructor param and a subclass constructor param can
  // collide on the same index and silently clobber each other's injected
  // value. Property injection sidesteps that entirely.
  @Inject(CACHE_REDIS)
  protected redis!: Redis;

  async process(job: Job<DomainEvent>): Promise<void> {
    const dedupeKey = `event:processed:${this.consumerName}:${job.data.event_id}`;
    const isNew = await this.redis.set(dedupeKey, '1', 'EX', 604800, 'NX');
    if (isNew !== 'OK') return;

    try {
      await this.handle(job.data);
    } catch (err) {
      await this.redis.del(dedupeKey);
      throw err;
    }
  }

  abstract get consumerName(): string;
  abstract handle(event: DomainEvent): Promise<void>;
}
