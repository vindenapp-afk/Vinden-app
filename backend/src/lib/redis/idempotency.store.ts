import { Inject, Injectable } from '@nestjs/common';
import { CACHE_REDIS } from './redis.provider';
import Redis from 'ioredis';

export interface CachedResponse {
  status: number;
  body: unknown;
}

@Injectable()
export class IdempotencyStore {
  constructor(@Inject(CACHE_REDIS) private redis: Redis) {}

  async get(key: string): Promise<CachedResponse | null> {
    const data = await this.redis.get(`idem:${key}`);
    return data ? JSON.parse(data) : null;
  }

  async set(key: string, response: CachedResponse, ttlSeconds = 86400): Promise<void> {
    await this.redis.set(`idem:${key}`, JSON.stringify(response), 'EX', ttlSeconds);
  }

  async lock(key: string, ttlMs = 10_000): Promise<boolean> {
    const result = await this.redis.set(`idem_lock:${key}`, '1', 'PX', ttlMs, 'NX');
    return result === 'OK';
  }

  async unlock(key: string): Promise<void> {
    await this.redis.del(`idem_lock:${key}`);
  }
}
