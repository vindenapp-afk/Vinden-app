import { HttpStatus } from '@nestjs/common';
import { of } from 'rxjs';
import { RateLimitInterceptor } from './rate-limit.interceptor';

const ctx = (opts: { routeClass?: string; body?: unknown; path?: string } = {}) => {
  const response = { setHeader: jest.fn() };
  const request = { ip: '203.0.113.9', path: opts.path ?? '/api/v1/posts', body: opts.body ?? {} };
  return {
    ctx: {
      getHandler: () => 'h',
      getClass: () => 'c',
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as never,
    response,
    routeClass: opts.routeClass,
  };
};

const build = (limiter: { check: jest.Mock }, routeClass?: string) => {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(routeClass) };
  return new RateLimitInterceptor(reflector as never, limiter as never);
};
const next = { handle: jest.fn(() => of('handled')) };

describe('RateLimitInterceptor', () => {
  beforeEach(() => next.handle.mockClear());

  it('passes the request through and sets headers when under the limit', async () => {
    const limiter = { check: jest.fn().mockResolvedValue({ allowed: true, remaining: 98 }) };
    const { ctx: c, response } = ctx();

    await build(limiter).intercept(c, next as never);

    expect(next.handle).toHaveBeenCalled();
    expect(response.setHeader).toHaveBeenCalledWith('X-RateLimit-Remaining', '98');
  });

  it('answers 429 when the limit is exceeded', async () => {
    const limiter = {
      check: jest.fn().mockResolvedValue({ allowed: false, remaining: 0, retryAfterMs: 5000 }),
    };
    const { ctx: c } = ctx();

    await expect(build(limiter).intercept(c, next as never)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(next.handle).not.toHaveBeenCalled();
  });

  describe('when Redis is unreachable', () => {
    const down = () => ({ check: jest.fn().mockRejectedValue(new Error('Command timed out')) });

    it('fails OPEN for ordinary routes instead of failing or hanging the request', async () => {
      const { ctx: c } = ctx();

      const result = await build(down()).intercept(c, next as never);

      expect(next.handle).toHaveBeenCalledTimes(1);
      expect(result).toBeDefined();
    });

    it('opens a circuit: after one failure the next requests do not touch Redis', async () => {
      const limiter = down();
      const interceptor = build(limiter);

      await interceptor.intercept(ctx().ctx, next as never);
      await interceptor.intercept(ctx().ctx, next as never);
      await interceptor.intercept(ctx().ctx, next as never);

      expect(limiter.check).toHaveBeenCalledTimes(1);
      expect(next.handle).toHaveBeenCalledTimes(3);
    });

    it('fails CLOSED with 503 for credential endpoints (brute-force protection)', async () => {
      const { ctx: c } = ctx({ path: '/api/v1/auth/login', body: { email: 'a@b.c' } });

      await expect(build(down(), 'auth').intercept(c, next as never)).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
      expect(next.handle).not.toHaveBeenCalled();
    });

    it('also fails closed when only the per-account budget check errors', async () => {
      const limiter = {
        check: jest
          .fn()
          .mockResolvedValueOnce({ allowed: true, remaining: 4 })
          .mockRejectedValueOnce(new Error('boom')),
      };
      const { ctx: c } = ctx({ path: '/api/v1/auth/login', body: { email: 'a@b.c' } });

      await expect(build(limiter, 'auth').intercept(c, next as never)).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    });
  });
});
