describe('QueueMetricsService', () => {
  const makeQueue = (counts: Record<string, number> | Error) => ({
    getJobCounts: jest.fn(async () => {
      if (counts instanceof Error) throw counts;
      return counts;
    }),
  });

  const build = async (emf: boolean) => {
    jest.resetModules();
    process.env.METRICS_EMF = emf ? 'true' : 'false';
    const { QueueMetricsService } = await import('./queue-metrics.service');
    const { QUEUES } = await import('./queues');
    const set = jest.fn();
    const metrics = { queueJobs: { set } };
    const queues = Object.values(QUEUES).map(() =>
      makeQueue({ waiting: 2, active: 1, delayed: 0, failed: 0 }),
    );
    const svc = new (QueueMetricsService as any)(metrics, ...queues);
    return { svc, set, queues, QUEUES };
  };

  afterEach(() => {
    delete process.env.METRICS_EMF;
    jest.restoreAllMocks();
  });

  it('polls every queue, including verification and match-index', async () => {
    const { svc, set, QUEUES } = await build(false);
    await svc.poll();
    const seen = new Set(set.mock.calls.map((c: any[]) => c[0].queue));
    expect(seen.size).toBe(Object.keys(QUEUES).length);
    expect(seen.has(QUEUES.VERIFICATION)).toBe(true);
    expect(seen.has(QUEUES.MATCH_INDEX)).toBe(true);
  });

  it('emits CloudWatch EMF lines only when METRICS_EMF=true', async () => {
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const off = await build(false);
    await off.svc.poll();
    expect(write).not.toHaveBeenCalled();

    const on = await build(true);
    await on.svc.poll();
    const lines = write.mock.calls.map((c) => JSON.parse(String(c[0])));
    const perQueue = lines.filter((l) => l.Queue);
    const aggregate = lines.find((l) => l.WaitingTotal !== undefined);
    expect(perQueue.length).toBe(Object.keys(on.QUEUES).length);
    expect(perQueue[0]._aws.CloudWatchMetrics[0]).toMatchObject({
      Namespace: 'Hatch/Queues',
      Dimensions: [['Queue']],
    });
    expect(aggregate._aws.CloudWatchMetrics[0].Dimensions).toEqual([[]]);
    expect(aggregate.WaitingTotal).toBe(2 * Object.keys(on.QUEUES).length);
  });

  it('emits no aggregate when no queue could be read (outage is missing data, not zero)', async () => {
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { svc, queues } = await build(true);
    queues.forEach((q) => q.getJobCounts.mockRejectedValue(new Error('redis down')));
    await svc.poll();
    // Nest's logger also writes warnings to stdout; only EMF lines matter here.
    const emf = write.mock.calls.filter((c) => String(c[0]).includes('"_aws"'));
    expect(emf).toHaveLength(0);
  });
});
