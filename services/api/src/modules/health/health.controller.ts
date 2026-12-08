import { Controller, Get, Inject } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../infra/db/prisma.service';
import { CACHE_REDIS, QUEUE_REDIS } from '../../infra/redis/redis.provider';
import Redis from 'ioredis';

/** A readiness probe must answer fast even when the dependency is hanging. */
export const HEALTH_PROBE_DEADLINE_MS = 2_000;

export function withDeadline<T>(work: Promise<T>, ms = HEALTH_PROBE_DEADLINE_MS): Promise<T> {
  let timer: NodeJS.Timeout;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

export class PrismaHealthIndicator extends HealthIndicator {
  constructor(private prisma: PrismaService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      await withDeadline(this.prisma.$queryRaw`SELECT 1`);
      return this.getStatus(key, true);
    } catch (e) {
      return this.getStatus(key, false, { message: (e as Error).message });
    }
  }
}

export class RedisHealthIndicator extends HealthIndicator {
  constructor(private redis: Redis) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      const pong = await withDeadline(this.redis.ping());
      return this.getStatus(key, pong === 'PONG');
    } catch (e) {
      return this.getStatus(key, false, { message: (e as Error).message });
    }
  }
}

@Controller()
export class HealthController {
  private prismaHealth: PrismaHealthIndicator;
  private cacheRedisHealth: RedisHealthIndicator;
  private queueRedisHealth: RedisHealthIndicator;

  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaService,
    @Inject(CACHE_REDIS) private readonly cacheRedis: Redis,
    @Inject(QUEUE_REDIS) private readonly queueRedis: Redis,
  ) {
    this.prismaHealth = new PrismaHealthIndicator(prisma);
    this.cacheRedisHealth = new RedisHealthIndicator(cacheRedis);
    this.queueRedisHealth = new RedisHealthIndicator(queueRedis);
  }

  @Public()
  @Get('health')
  checkLiveness() {
    return {
      status: 'ok',
      // IMAGE_TAG is injected by the CD pipeline (git sha) — lets a deploy
      // verify from outside that the new build is actually serving.
      version: process.env.IMAGE_TAG || 'dev',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @HealthCheck()
  checkReadiness() {
    return this.health.check([
      () => this.prismaHealth.isHealthy('database'),
      () => this.cacheRedisHealth.isHealthy('redis_cache'),
      // Queue Redis too — an api task that can't reach it would accept
      // requests but fail every event enqueue.
      () => this.queueRedisHealth.isHealthy('redis_queue'),
    ]);
  }
}
