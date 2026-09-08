import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { CACHE_REDIS } from './redis.provider';

/** Envelope stored in Redis: the value plus the epoch-ms it stops being fresh. */
interface Envelope<T> {
  v: T;
  /** freshUntil — epoch ms. Past this the entry is stale but still servable. */
  f: number;
}

export interface ReadThroughOptions {
  /**
   * ± fraction applied to the TTL so a batch of keys written in the same second
   * (a deploy, a cold cache, a fan-out) does not all expire in the same second
   * and stampede the database together. 0 disables jitter.
   */
  jitterPct?: number;
  /**
   * Seconds past `freshUntil` the entry stays servable. >0 turns this into
   * stale-while-revalidate: a reader past the freshness point gets the stale
   * value immediately and one reader refreshes in the background.
   */
  staleForSeconds?: number;
  /** How long a single-flight lock is held before another caller may retry. */
  lockTtlMs?: number;
  /** Total time a lock loser waits for the winner's value before loading itself. */
  waitForLockMs?: number;
}

const DEFAULTS = {
  jitterPct: 0.2,
  staleForSeconds: 0,
  lockTtlMs: 5_000,
  waitForLockMs: 400,
};

const POLL_INTERVAL_MS = 25;

/**
 * Stage 10 (WS6.3) — the sanctioned read-through cache pattern.
 *
 * Two failure modes this exists to prevent, both of which a naive
 * `get ?? load-and-set` has:
 *
 *  1. **Synchronised expiry.** N keys written together expire together, so the
 *     miss arrives as a spike rather than a trickle. Every TTL here is jittered
 *     by ±`jitterPct` (default 20%).
 *  2. **Stampede on a single hot key.** The instant a hot key expires, every
 *     concurrent request misses and every one of them runs the loader. A
 *     `SET NX` lock elects one loader; the rest wait briefly for its result and
 *     only fall back to loading themselves if it does not land in time (a
 *     duplicate query beats a hung request).
 *
 * With `staleForSeconds` the hot-key case degrades further: readers past the
 * freshness point serve the stale value with zero latency while a single
 * background refresh runs, so the loader is never in the request path at all.
 *
 * `null`/`undefined` from the loader is cached like any other value — negative
 * caching is deliberate, since a missing row is exactly the lookup an attacker
 * or a broken client repeats hardest. Call `invalidate()` on write.
 */
@Injectable()
export class CacheHelper {
  private readonly logger = new Logger(CacheHelper.name);

  constructor(@Inject(CACHE_REDIS) private readonly redis: Redis) {}

  /**
   * Read `key`, or run `loader` and cache the result for `ttlSeconds`
   * (jittered). Cache failures never fail the request — Redis being down
   * degrades this to a direct `loader()` call.
   */
  async readThrough<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
    options: ReadThroughOptions = {},
  ): Promise<T> {
    const opts = { ...DEFAULTS, ...options };

    const hit = await this.read<T>(key);
    if (hit) {
      if (Date.now() < hit.f) return hit.v;
      // Stale: serve now, refresh behind the request. Only the lock winner
      // refreshes; everyone else just takes the stale value.
      if (opts.staleForSeconds > 0) {
        if (await this.acquire(key, opts.lockTtlMs)) {
          void this.refresh(key, ttlSeconds, loader, opts);
        }
        return hit.v;
      }
    }

    // Cold miss (or an expired entry with no stale window): elect one loader.
    if (await this.acquire(key, opts.lockTtlMs)) {
      try {
        const value = await loader();
        await this.write(key, value, ttlSeconds, opts);
        return value;
      } finally {
        await this.release(key);
      }
    }

    // Lock loser: wait briefly for the winner to publish, then give up and
    // load directly rather than hold the request open.
    const waited = await this.pollFor<T>(key, opts.waitForLockMs);
    if (waited) return waited.v;
    return loader();
  }

  /** Drop cached entries. Call from the write path that makes them wrong. */
  async invalidate(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      await this.redis.del(...keys);
    } catch (err) {
      this.logger.warn(`Cache invalidate failed for ${keys.join(',')}: ${asMessage(err)}`);
    }
  }

  // ---- internals ----------------------------------------------------------

  private async read<T>(key: string): Promise<Envelope<T> | null> {
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      return JSON.parse(raw) as Envelope<T>;
    } catch (err) {
      // A corrupt entry (hand-edited, or written by an older envelope shape)
      // must not poison the endpoint — treat it as a miss.
      this.logger.warn(`Cache read failed for ${key}: ${asMessage(err)}`);
      return null;
    }
  }

  private async write<T>(
    key: string,
    value: T,
    ttlSeconds: number,
    opts: Required<ReadThroughOptions>,
  ): Promise<void> {
    const fresh = jitter(ttlSeconds, opts.jitterPct);
    const envelope: Envelope<T> = { v: value, f: Date.now() + fresh * 1000 };
    // Redis holds the entry for the freshness window PLUS the stale window, so
    // a stale read is still a hit rather than a miss.
    const redisTtl = Math.max(1, Math.ceil(fresh + opts.staleForSeconds));
    try {
      await this.redis.set(key, JSON.stringify(envelope), 'EX', redisTtl);
    } catch (err) {
      this.logger.warn(`Cache write failed for ${key}: ${asMessage(err)}`);
    }
  }

  /** Background refresh for the stale-while-revalidate path. */
  private async refresh<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
    opts: Required<ReadThroughOptions>,
  ): Promise<void> {
    try {
      const value = await loader();
      await this.write(key, value, ttlSeconds, opts);
    } catch (err) {
      // The caller already has a usable stale value; a failed refresh just
      // means the next reader tries again.
      this.logger.warn(`Cache refresh failed for ${key}: ${asMessage(err)}`);
    } finally {
      await this.release(key);
    }
  }

  private async acquire(key: string, lockTtlMs: number): Promise<boolean> {
    try {
      return (await this.redis.set(lockKey(key), '1', 'PX', lockTtlMs, 'NX')) === 'OK';
    } catch (err) {
      // Redis unreachable: everyone becomes a loader. Correct, just uncached.
      this.logger.warn(`Cache lock failed for ${key}: ${asMessage(err)}`);
      return false;
    }
  }

  private async release(key: string): Promise<void> {
    try {
      await this.redis.del(lockKey(key));
    } catch {
      // The lock's PX expiry is the backstop — nothing to do.
    }
  }

  private async pollFor<T>(key: string, budgetMs: number): Promise<Envelope<T> | null> {
    const deadline = Date.now() + budgetMs;
    for (;;) {
      await sleep(POLL_INTERVAL_MS);
      const hit = await this.read<T>(key);
      if (hit) return hit;
      if (Date.now() >= deadline) return null;
    }
  }
}

function lockKey(key: string): string {
  return `lock:${key}`;
}

/** ttl ± jitterPct, floored at 1s so a tiny TTL can never round to 0 (= no expiry). */
function jitter(ttlSeconds: number, jitterPct: number): number {
  if (jitterPct <= 0) return Math.max(1, ttlSeconds);
  const delta = ttlSeconds * jitterPct;
  return Math.max(1, ttlSeconds - delta + Math.random() * delta * 2);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
