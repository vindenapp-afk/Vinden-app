import Redis from 'ioredis';
import { HatchConfigService } from '../config/config.service';

export const CACHE_REDIS = 'CACHE_REDIS';
export const PUBSUB_SUB_REDIS = 'PUBSUB_SUB_REDIS';
export const QUEUE_REDIS = 'QUEUE_REDIS';

export const cacheRedisProvider = {
  provide: CACHE_REDIS,
  useFactory: async (config: HatchConfigService) => {
    const redis = new Redis(config.get('REDIS_CACHE_URL'), {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    await redis.connect();
    return redis;
  },
  inject: [HatchConfigService],
};

export const pubsubSubRedisProvider = {
  provide: PUBSUB_SUB_REDIS,
  useFactory: async (config: HatchConfigService) => {
    const redis = new Redis(config.get('REDIS_CACHE_URL'), {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    await redis.connect();
    return redis;
  },
  inject: [HatchConfigService],
};

// Ping-only client on the QUEUE Redis (BullMQ manages its own connections —
// this one exists so /ready can verify the queue instance is reachable; an
// api task whose queue Redis is down would otherwise pass readiness while
// every event enqueue fails).
export const queueRedisProvider = {
  provide: QUEUE_REDIS,
  useFactory: async (config: HatchConfigService) => {
    const redis = new Redis(config.get('REDIS_QUEUE_URL'), {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    await redis.connect();
    return redis;
  },
  inject: [HatchConfigService],
};
