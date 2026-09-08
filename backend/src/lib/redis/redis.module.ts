import { Global, Module } from '@nestjs/common';
import { cacheRedisProvider, pubsubSubRedisProvider, queueRedisProvider } from './redis.provider';
import { SlidingWindowRateLimiter } from './rate-limiter';
import { IdempotencyStore } from './idempotency.store';
import { PubSubService } from './pubsub';
import { CacheHelper } from './cache.helper';

@Global()
@Module({
  providers: [
    cacheRedisProvider,
    pubsubSubRedisProvider,
    queueRedisProvider,
    SlidingWindowRateLimiter,
    IdempotencyStore,
    PubSubService,
    CacheHelper,
  ],
  exports: [
    cacheRedisProvider,
    pubsubSubRedisProvider,
    queueRedisProvider,
    SlidingWindowRateLimiter,
    IdempotencyStore,
    PubSubService,
    CacheHelper,
  ],
})
export class RedisModule {}
