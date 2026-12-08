import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Observable, of, from, throwError } from 'rxjs';
import { concatMap, catchError } from 'rxjs/operators';
import { Request, Response } from 'express';
import { IdempotencyStore } from '../../infra/redis/idempotency.store';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value) ?? 'null';
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);
  constructor(private readonly store: IdempotencyStore) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<Request & { user?: { userId: string } }>();
    const supplied = req.headers['idempotency-key'];
    if (!supplied || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next.handle();
    if (typeof supplied !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/.test(supplied)) {
      throw new BadRequestException('Invalid Idempotency-Key.');
    }
    if (!req.user?.userId) return next.handle();
    const id = hash(canonical([req.user.userId, req.method, req.originalUrl || req.url, supplied]));
    const fingerprint = hash(canonical(req.body ?? null));
    const { claimed, record } = await this.store.reserve(id, fingerprint);
    if (record.fingerprint !== fingerprint)
      throw new ConflictException('This Idempotency-Key was used with different data.');
    const res = context.switchToHttp().getResponse<Response>();
    if (!claimed) {
      if (record.state === 'completed') {
        res.status(record.statusCode ?? 200);
        res.setHeader('Idempotency-Replayed', 'true');
        return of(record.body);
      }
      throw new ConflictException(
        'This operation is still processing or its result is unconfirmed. Check its status before submitting again.',
      );
    }
    return next.handle().pipe(
      concatMap((data) =>
        from(this.store.complete(id, res.statusCode, data)).pipe(concatMap(() => of(data))),
      ),
      catchError((error) =>
        from(
          this.store.uncertain(id).catch(() => {
            this.logger.error(
              'Could not mark an idempotent operation uncertain; its reservation remains blocked.',
            );
          }),
        ).pipe(concatMap(() => throwError(() => error))),
      ),
    );
  }
}
