import { Inject, Injectable } from '@nestjs/common';
import { CACHE_REDIS } from './redis.provider';
import Redis from 'ioredis';

@Injectable()
export class SlidingWindowRateLimiter {
  constructor(@Inject(CACHE_REDIS) private redis: Redis) {}

  async check(
    key: string,
    limit: number,
    windowMs: number,
  ): Promise<{
    allowed: boolean;
    remaining: number;
    retryAfterMs?: number;
  }> {
    const now = Date.now();
    const windowStart = now - windowMs;
    const member = `${now}:${Math.random()}`; // unique member

    const pipeline = this.redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart); // prune old entries
    pipeline.zadd(key, now, member); // add current
    pipeline.zcard(key); // count
    pipeline.expire(key, Math.ceil(windowMs / 1000)); // TTL

    const results = await pipeline.exec();
    // ioredis resolves exec() with per-command [error, value] tuples instead of
    // rejecting, so a command timeout or a lost connection arrives as data. Treat
    // any failed command as "limiter unavailable" and let the caller apply its
    // availability policy; reading `null` as a count would silently allow all.
    const failed = results?.find(([err]) => err);
    if (!results || failed) {
      throw failed?.[0] ?? new Error('rate limiter pipeline returned no result');
    }
    const count = results[2][1] as number;

    if (count > limit) {
      // Remove the entry we just added
      await this.redis.zrem(key, member);
      const oldestInWindow = await this.redis.zrange(key, 0, 0, 'WITHSCORES');
      const retryAfterMs =
        oldestInWindow.length >= 2 ? Number(oldestInWindow[1]) + windowMs - now : windowMs;
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    return { allowed: true, remaining: limit - count };
  }
}
