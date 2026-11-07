import { WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { DelayedError, Job } from 'bullmq';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { CACHE_REDIS } from '../redis/redis.provider';
import { DomainEvent } from '../domain';

/** How long a finished event stays marked, so a re-delivered duplicate is dropped. */
const DONE_TTL_SECONDS = 604_800;
/** A lease lapses this long after its holder stops renewing it (worker death). */
const LEASE_MS = 60_000;
const LEASE_RENEW_MS = 20_000;
/** A handler that runs longer than this stops renewing, so a hung one cannot park an event forever. */
const MAX_HANDLER_MS = 10 * 60_000;

const RENEW_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE_IF_OWNER = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

/**
 * At-least-once event consumer with duplicate suppression.
 *
 * The previous implementation wrote a 7-day "processed" key *before* running the
 * handler. If the worker died mid-handle (OOM, SIGKILL, deploy cut-off) the key
 * survived, BullMQ re-delivered the job, and the retry was silently skipped — the
 * effect was lost for good. This version separates the two concerns:
 *
 *  - a short **lease** (`event:lease:*`) marks "a worker is on it"; it is renewed
 *    while the handler runs and lapses by itself if the worker dies;
 *  - the **completion marker** (`event:processed:*`, same key the old code used,
 *    so markers written before the upgrade keep suppressing) is written only
 *    *after* `handle()` succeeds.
 *
 * Consequence: a handler may now run more than once for one event (crash after
 * the effect but before the marker is written), so `handle()` must be safe to
 * replay. Consumers whose effects are not should commit an SQL receipt with the
 * effect and override `process()` instead — see `post-counters.worker.ts`.
 */
export abstract class IdempotentEventHandler extends WorkerHost {
  // Property injection, not constructor injection: Nest's @Inject() param
  // metadata is inherited additively across the constructor chain, so a
  // base-class constructor param and a subclass constructor param can
  // collide on the same index and silently clobber each other's injected
  // value. Property injection sidesteps that entirely.
  @Inject(CACHE_REDIS)
  protected redis!: Redis;

  async process(job: Job<DomainEvent>, token?: string): Promise<void> {
    const eventId = job.data.event_id;
    const doneKey = `event:processed:${this.consumerName}:${eventId}`;
    const leaseKey = `event:lease:${this.consumerName}:${eventId}`;

    if ((await this.redis.exists(doneKey)) === 1) return;

    const owner = randomUUID();
    const acquired = await this.redis.set(leaseKey, owner, 'PX', LEASE_MS, 'NX');
    if (acquired !== 'OK') {
      // Another worker holds the lease. Do NOT drop the job: if that worker has
      // died, this delivery is the only one left. Come back once the lease would
      // have lapsed; by then it is either marked done (skipped above) or free.
      const ttl = await this.redis.pttl(leaseKey);
      const waitMs = (ttl > 0 ? ttl : 1_000) + 500;
      if (token) {
        await job.moveToDelayed(Date.now() + waitMs, token);
        throw new DelayedError();
      }
      throw new Error(`event ${eventId} is leased by another ${this.consumerName} worker`);
    }

    const startedAt = Date.now();
    const renew = setInterval(() => {
      if (Date.now() - startedAt > MAX_HANDLER_MS) return;
      void this.redis
        .eval(RENEW_IF_OWNER, 1, leaseKey, owner, String(LEASE_MS))
        .catch(() => undefined);
    }, LEASE_RENEW_MS);
    renew.unref?.();

    try {
      await this.handle(job.data, job);
      await this.redis.set(doneKey, '1', 'EX', DONE_TTL_SECONDS);
    } finally {
      clearInterval(renew);
      await this.redis.eval(RELEASE_IF_OWNER, 1, leaseKey, owner).catch(() => undefined);
    }
  }

  abstract get consumerName(): string;
  /** `job` is the BullMQ delivery (attempt counters), for handlers whose retry policy depends on it. */
  abstract handle(event: DomainEvent, job?: Job<DomainEvent>): Promise<void>;
}
