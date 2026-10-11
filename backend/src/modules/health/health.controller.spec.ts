import { PrismaHealthIndicator, RedisHealthIndicator, withDeadline } from './health.controller';

describe('readiness probes answer within a deadline', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('withDeadline passes a fast result through', async () => {
    await expect(withDeadline(Promise.resolve('PONG'), 100)).resolves.toBe('PONG');
  });

  it('withDeadline rejects a promise that never settles', async () => {
    const hung = new Promise<string>(() => undefined);
    const result = withDeadline(hung, 100);
    const assertion = expect(result).rejects.toThrow('timed out after 100ms');
    await jest.advanceTimersByTimeAsync(100);
    await assertion;
  });

  it('REGRESSION: a hanging Redis reports unhealthy instead of hanging /ready', async () => {
    const redis = { ping: jest.fn(() => new Promise<string>(() => undefined)) };
    const probe = new RedisHealthIndicator(redis as never).isHealthy('redis_queue');
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(probe).resolves.toMatchObject({ redis_queue: { status: 'down' } });
  });

  it('a hanging database reports unhealthy', async () => {
    const prisma = { $queryRaw: jest.fn(() => new Promise(() => undefined)) };
    const probe = new PrismaHealthIndicator(prisma as never).isHealthy('database');
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(probe).resolves.toMatchObject({ database: { status: 'down' } });
  });

  it('a healthy Redis reports up', async () => {
    const redis = { ping: jest.fn().mockResolvedValue('PONG') };
    await expect(new RedisHealthIndicator(redis as never).isHealthy('r')).resolves.toMatchObject({
      r: { status: 'up' },
    });
  });
});
