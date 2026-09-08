import { Global, Module } from '@nestjs/common';
import { MetricsService } from './metrics.service';

/** Stage 10 — global so workers/gateways record without importing anything. */
@Global()
@Module({
  providers: [MetricsService],
  exports: [MetricsService],
})
export class MetricsModule {}
