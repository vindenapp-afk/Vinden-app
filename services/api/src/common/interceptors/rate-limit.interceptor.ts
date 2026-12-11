import {
  Injectable,
  Logger,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { Request, Response } from 'express';
import { SlidingWindowRateLimiter } from '../../infra/redis/rate-limiter';
import { DomainException } from '../exceptions/domain.exception';
import { createHash } from 'node:crypto';
import { VERIFICATION_DAILY_LIMIT } from '../../domain/verification/daily-limit';

const RATE_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  default: { limit: 100, windowMs: 60_000 },
  auth: { limit: 5, windowMs: 900_000 },
  // Stage 9: Work Section anti-abuse (userId-keyed via the interceptor).
  vouch: { limit: 10, windowMs: 86_400_000 }, // spec §17.1 — 10 vouches/day
  engagement: { limit: 240, windowMs: 60_000 }, // views + link-clicks
  // Vinden V1: verification triggers are LLM-cost-bounded (§0-12) — 5/day.
  // Shared with the automatic run after a work edit (domain/verification/daily-limit).
  verification: VERIFICATION_DAILY_LIMIT,
  // GitHub connect/complete: each start writes a state key and calls GitHub.
  github: { limit: 20, windowMs: 3_600_000 },
  // AI interview start/answer: each call reaches paid providers.
  interview: { limit: 60, windowMs: 3_600_000 },
};

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RateLimitInterceptor.name);
  private lastUnavailableLogAt = 0;
  /** Circuit breaker: while now < this, skip Redis entirely (set after a failure). */
  private unavailableUntil = 0;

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
    // Auth endpoints need independent budgets so signup followed by OTP and
    // login does not consume one shared allowance. Account scope prevents an
    // attacker resetting the attempt budget by changing IP addresses.
    const scope = routeClass === 'auth' ? `auth:${request.path}` : routeClass;
    const key = `ratelimit:${scope}:${identifier}`;

    let allowed = true;
    let remaining = limitConfig.limit;
    let retryAfterMs: number | undefined;
    try {
      if (Date.now() < this.unavailableUntil) {
        // Recently failed — don't make this request wait out the command
        // deadline too. Re-probe once the window passes.
        throw new Error('rate limiter circuit open');
      }
      ({ allowed, remaining, retryAfterMs } = await this.rateLimiter.check(
        key,
        limitConfig.limit,
        limitConfig.windowMs,
      ));

      if (allowed && routeClass === 'auth' && typeof request.body?.email === 'string') {
        const emailHash = createHash('sha256')
          .update(request.body.email.trim().toLowerCase())
          .digest('hex');
        const accountBudget = await this.rateLimiter.check(
          `ratelimit:${scope}:account:${emailHash}`,
          limitConfig.limit,
          limitConfig.windowMs,
        );
        allowed = accountBudget.allowed;
        remaining = Math.min(remaining, accountBudget.remaining);
        retryAfterMs = accountBudget.retryAfterMs;
      }
    } catch (err) {
      this.unavailableUntil = Math.max(this.unavailableUntil, Date.now() + 5_000);
      // Redis is unreachable (the cache client has a command deadline, so this
      // is fast). Availability policy:
      //  - credential endpoints fail CLOSED: brute-force protection is the whole
      //    point of that limiter, so answer 503 immediately rather than hang;
      //  - everything else fails OPEN: a cache outage must not turn every read
      //    into an outage. Abuse during the window is bounded by the outage.
      this.logUnavailable(err);
      if (routeClass === 'auth') {
        throw new DomainException(
          'rate-limit-unavailable',
          'Service temporarily unavailable. Please try again shortly.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return next.handle();
    }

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

  /** One warning per 10 s — an outage must not also flood the log. */
  private logUnavailable(err: unknown) {
    const now = Date.now();
    if (now - this.lastUnavailableLogAt < 10_000) return;
    this.lastUnavailableLogAt = now;
    this.logger.warn(
      `Rate limiter unavailable (${err instanceof Error ? err.message : 'unknown'}); failing open for non-auth routes`,
    );
  }
}
