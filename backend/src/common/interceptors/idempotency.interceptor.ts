import { Injectable, NestInterceptor, ExecutionContext, CallHandler, ConflictException } from '@nestjs/common';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { IdempotencyStore } from '../../lib/redis/idempotency.store';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private idempotencyStore: IdempotencyStore) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest<Request>();
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey || request.method === 'GET') {
      return next.handle();
    }

    const cached = await this.idempotencyStore.get(idempotencyKey);
    if (cached) {
      const response = context.switchToHttp().getResponse<Response>();
      response.status(cached.status);
      return of(cached.body);
    }

    const locked = await this.idempotencyStore.lock(idempotencyKey);
    if (!locked) {
      throw new ConflictException('A request with this Idempotency-Key is currently being processed');
    }

    return next.handle().pipe(
      tap({
        next: async (data) => {
          const response = context.switchToHttp().getResponse<Response>();
          await this.idempotencyStore.set(idempotencyKey, {
            status: response.statusCode,
            body: data,
          });
          await this.idempotencyStore.unlock(idempotencyKey);
        },
        error: async () => {
          await this.idempotencyStore.unlock(idempotencyKey);
        }
      })
    );
  }
}
