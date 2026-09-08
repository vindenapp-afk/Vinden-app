import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { Request, Response } from 'express';
import { SlidingWindowRateLimiter } from '../../lib/redis/rate-limiter';
import { DomainException } from '../exceptions/domain.exception';

const RATE_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  default: { limit: 100, windowMs: 60_000 },
  auth: { limit: 5, windowMs: 900_000 },
  messaging: { limit: 30, windowMs: 60_000 },
  // Stage 9: Work Section anti-abuse (userId-keyed via the interceptor).
  vouch: { limit: 10, windowMs: 86_400_000 }, // spec §17.1 — 10 vouches/day
  engagement: { limit: 240, windowMs: 60_000 }, // views + link-clicks
  // Vinden V1: verification triggers are LLM-cost-bounded (§0-12) — 5/day.
  verification: { limit: 5, windowMs: 86_400_000 },
};

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  constructor(
    private reflector: Reflector,
    private rateLimiter: SlidingWindowRateLimiter,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const routeClass =
      this.reflector.getAllAndOverride<string>('rate-limit-class', [
        context.getHandler(),
        context.getClass(),
      ]) || 'default';

    const limitConfig = RATE_LIMITS[routeClass] || RATE_LIMITS['default'];

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    // Fallback to IP if user is not authenticated
    const identifier = (request as any).user?.userId || request.ip;
    const key = `ratelimit:${routeClass}:${identifier}`;

    const { allowed, remaining, retryAfterMs } = await this.rateLimiter.check(
      key,
      limitConfig.limit,
      limitConfig.windowMs,
    );

    response.setHeader('X-RateLimit-Limit', limitConfig.limit.toString());
    response.setHeader('X-RateLimit-Remaining', remaining.toString());

    if (!allowed) {
      if (retryAfterMs) {
        response.setHeader('Retry-After', Math.ceil(retryAfterMs / 1000).toString());
      }
      throw new DomainException(
        'rate-limit-exceeded',
        'Rate limit exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return next.handle();
  }
}
