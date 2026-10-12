import { SlidingWindowRateLimiter } from './rate-limiter';

const pipelineReturning = (results: Array<[Error | null, unknown]> | null) => {
  const pipeline = {
    zremrangebyscore: jest.fn().mockReturnThis(),
    zadd: jest.fn().mockReturnThis(),
    zcard: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(results),
  };
  const redis = {
    pipeline: jest.fn().mockReturnValue(pipeline),
    zrem: jest.fn().mockResolvedValue(1),
    zrange: jest.fn().mockResolvedValue([]),
  };
  return { limiter: new SlidingWindowRateLimiter(redis as never), redis };
};

describe('SlidingWindowRateLimiter', () => {
  it('allows a request under the limit and reports what remains', async () => {
    const { limiter } = pipelineReturning([
      [null, 0],
      [null, 1],
      [null, 3],
      [null, 1],
    ]);
    await expect(limiter.check('k', 10, 60_000)).resolves.toEqual({ allowed: true, remaining: 7 });
  });

  it('rejects over the limit and removes the entry it just added', async () => {
    const { limiter, redis } = pipelineReturning([
      [null, 0],
      [null, 1],
      [null, 11],
      [null, 1],
    ]);
    const res = await limiter.check('k', 10, 60_000);
    expect(res.allowed).toBe(false);
    expect(redis.zrem).toHaveBeenCalled();
  });

  it('REGRESSION: throws when a pipelined command failed (e.g. command timeout) instead of treating it as "allowed"', async () => {
    const { limiter } = pipelineReturning([
      [null, 0],
      [null, 1],
      [new Error('Command timed out'), null],
      [null, 1],
    ]);
    await expect(limiter.check('k', 10, 60_000)).rejects.toThrow('Command timed out');
  });

  it('throws when exec returns no results', async () => {
    const { limiter } = pipelineReturning(null);
    await expect(limiter.check('k', 10, 60_000)).rejects.toThrow();
  });
});
