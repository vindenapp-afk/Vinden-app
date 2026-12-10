import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsService } from '../../infra/metrics/metrics.service';

/**
 * Stage 10 (WS2.1) — RED metrics per route class. Labels use
 * `Controller.handler` (bounded cardinality), never the raw URL (path params
 * like UUIDs would create a label series per entity).
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const route = `${context.getClass().name}.${context.getHandler().name}`;
    const req = context.switchToHttp().getRequest<{ method: string }>();
    const res = context.switchToHttp().getResponse<{ statusCode: number }>();
    const startNs = process.hrtime.bigint();

    const record = (status: number) => {
      const seconds = Number(process.hrtime.bigint() - startNs) / 1e9;
      this.metrics.recordHttpRequest(route, req.method, status, seconds);
    };

    return next.handle().pipe(
      tap({
        next: () => record(res.statusCode),
        error: (err: unknown) => record(err instanceof HttpException ? err.getStatus() : 500),
      }),
    );
  }
}
