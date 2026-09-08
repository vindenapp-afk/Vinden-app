import { MetricsService } from './metrics.service';

describe('MetricsService (Stage 10)', () => {
  it('registers the Hatch instruments on an isolated registry', async () => {
    const service = new MetricsService();
    const text = await service.metricsText();

    expect(text).toContain('http_request_duration_seconds');
    expect(text).toContain('ws_connections');
    expect(text).toContain('queue_jobs');
    expect(text).toContain('counter_drift_corrections');
    // default process metrics collected too
    expect(text).toContain('process_cpu_user_seconds_total');
  });

  it('exposes every metric the shipped dashboards and alert rules query', async () => {
    // ../infra/observability/{alerts.yml,grafana/dashboards/*.json} reference these
    // by name. A rename here silently turns every panel blank and every alert
    // into one that can never fire — the failure mode is invisible in prod,
    // so it is pinned here instead.
    const text = await new MetricsService().metricsText();

    for (const metric of [
      'http_request_duration_seconds',
      'ws_connections',
      'queue_jobs',
      'counter_drift_corrections',
      'nodejs_eventloop_lag_p99_seconds',
      'nodejs_heap_size_used_bytes',
      'nodejs_heap_size_total_bytes',
    ]) {
      expect(text).toContain(metric);
    }
  });

  it('counter drift is a gauge that REPLACES per run, not a cumulative counter', async () => {
    // Each nightly reconcile overwrites the value. A Counter would climb
    // forever, so one bad night would keep the >100 alert firing indefinitely.
    const service = new MetricsService();
    service.counterDriftCorrections.set({ counter: 'posts' }, 500);
    service.counterDriftCorrections.set({ counter: 'posts' }, 3);

    const text = await service.metricsText();
    expect(text).toContain('counter_drift_corrections{counter="posts"} 3');
  });

  it('records HTTP RED observations with bounded label values', async () => {
    const service = new MetricsService();
    service.recordHttpRequest('FeedController.home', 'GET', 200, 0.05);
    service.recordHttpRequest('FeedController.home', 'GET', 500, 1.2);

    const text = await service.metricsText();
    expect(text).toContain('route="FeedController.home"');
    expect(text).toContain('status="200"');
    expect(text).toContain('status="500"');
  });

  it('two instances never collide on metric names (isolated registries)', () => {
    // prom-client's GLOBAL registry would throw on duplicate registration;
    // per-instance registries must not.
    expect(() => {
      new MetricsService();
      new MetricsService();
    }).not.toThrow();
  });
});
