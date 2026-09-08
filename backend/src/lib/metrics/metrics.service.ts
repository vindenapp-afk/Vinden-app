import { Injectable } from '@nestjs/common';
import { Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Stage 10 (WS2.1) — the Prometheus instrument registry. One isolated Registry
 * (never the prom-client global — jest re-imports would collide on metric
 * names), served on the SEPARATE metrics port (METRICS_PORT, default 9464) so
 * the ALB / public API surface never exposes it.
 *
 * Instruments:
 *  - http_request_duration_seconds{route,method,status} — RED per route CLASS
 *    (`Controller.handler`, never raw paths — ids would explode cardinality).
 *  - ws_connections — live authenticated Socket.IO connections on this node.
 *  - queue_jobs{queue,state} — BullMQ depth, polled by QueueMetricsService.
 *  - counter_drift_corrections{counter} — rows the nightly reconcile had to fix.
 *  - Node process defaults (heap, event loop lag, GC…).
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpRequestDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration by route class, method and status code',
    labelNames: ['route', 'method', 'status'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly wsConnections = new Gauge({
    name: 'ws_connections',
    help: 'Authenticated WebSocket connections currently open on this node',
    registers: [this.registry],
  });

  readonly queueJobs = new Gauge({
    name: 'queue_jobs',
    help: 'BullMQ job counts per queue and state',
    labelNames: ['queue', 'state'] as const,
    registers: [this.registry],
  });

  /**
   * Stage 10 (WS2.2) — how many rows the nightly reconcile actually had to
   * correct, per counter. A healthy bus reconciles to ~0: the counter workers
   * are idempotent and floor at 0, so a persistently non-zero value means
   * events are being lost or double-applied somewhere upstream.
   *
   * A Gauge, not a Counter: each nightly run REPLACES the value rather than
   * adding to it, so the alert reads "last night's drift" instead of a
   * monotonically climbing lifetime total that would fire forever after one
   * bad night.
   */
  readonly counterDriftCorrections = new Gauge({
    name: 'counter_drift_corrections',
    help: 'Rows corrected by the last nightly counter reconciliation, per counter',
    labelNames: ['counter'] as const,
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  metricsText(): Promise<string> {
    return this.registry.metrics();
  }

  recordHttpRequest(route: string, method: string, status: number, durationSeconds: number) {
    this.httpRequestDuration.observe({ route, method, status: String(status) }, durationSeconds);
  }
}
