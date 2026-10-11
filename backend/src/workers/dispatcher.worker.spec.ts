import { DispatcherWorker } from './dispatcher.worker';
import { QUEUES } from '../lib/queue/queues';

/**
 * Regression guard for a silent-drop class of bug.
 *
 * The dispatcher fans an event out to the queues named in its routing table,
 * resolving each name through `getQueue()`. Adding a queue to the routing table
 * WITHOUT injecting it and adding a `case` logs "Queue not found for consumer"
 * at warn level and drops the event — the pipeline looks wired, emits no error
 * to the caller, and simply never runs. That is exactly what happened to
 * `match-index`: seeker match profiles were never rebuilt on resume.parsed or
 * work.verification.completed, so job matching silently ran on stale data.
 */
describe('DispatcherWorker routing table', () => {
  /** One fake Queue per known queue name, injected positionally. */
  function build(): { worker: DispatcherWorker; queues: Map<string, any> } {
    const queues = new Map<string, any>();
    const q = (name: string) => {
      const fake = { name, add: jest.fn() };
      queues.set(name, fake);
      return fake as any;
    };
    // Order mirrors the constructor's @InjectQueue parameter list.
    const worker = new DispatcherWorker(
      q(QUEUES.NOTIFICATIONS),
      q(QUEUES.MEDIA_POSTPROC),
      q(QUEUES.ACTIVITY_LOG),
      q(QUEUES.SEARCH_INDEXER),
      q(QUEUES.POST_COUNTERS),
      q(QUEUES.PUSH),
      q(QUEUES.ANALYTICS),
      q(QUEUES.ATS),
      q(QUEUES.RESUME_PARSE),
      q(QUEUES.EXPORTS),
      q(QUEUES.VERIFICATION),
      q(QUEUES.MATCH_INDEX),
    );
    return { worker, queues };
  }

  it('resolves EVERY queue named in the routing table', () => {
    const { worker } = build();
    const registry: Map<string, string[]> = (worker as any).registry;
    const getQueue = (worker as any).getQueue.bind(worker);

    const unresolved: string[] = [];
    for (const [eventType, consumers] of registry) {
      for (const name of consumers) {
        if (!getQueue(name)) unresolved.push(`${eventType} → ${name}`);
      }
    }
    // A non-empty list means those events are dropped with only a warn log.
    expect(unresolved).toEqual([]);
  });

  it('routes account deletion to search cleanup', async () => {
    const { worker, queues } = build();
    await worker.process({ data: {
      event_id: 'deleted-user-event', type: 'user.deleted', entity_type: 'user',
      entity_id: 'deleted-user', occurred_at: new Date().toISOString(), actor_id: null, payload: {},
    } } as any);
    expect(queues.get(QUEUES.SEARCH_INDEXER).add).toHaveBeenCalled();
    expect(queues.get(QUEUES.NOTIFICATIONS).add).not.toHaveBeenCalled();
  });

  it('fans a work-verification event out to the match index', async () => {
    const { worker, queues } = build();
    await worker.process({
      data: {
        event_id: 'e1',
        type: 'work.verification.completed',
        occurred_at: new Date().toISOString(),
        actor_id: 'u1',
        entity_type: 'portfolio',
        entity_id: 'p1',
        payload: { targetUserId: 'u1' },
      },
    } as any);
    expect(queues.get(QUEUES.MATCH_INDEX).add).toHaveBeenCalled();
  });

  it('fans resume.parsed out to the match index', async () => {
    const { worker, queues } = build();
    await worker.process({
      data: {
        event_id: 'e2',
        type: 'resume.parsed',
        occurred_at: new Date().toISOString(),
        actor_id: 'u1',
        entity_type: 'user',
        entity_id: 'u1',
        payload: { userId: 'u1' },
      },
    } as any);
    expect(queues.get(QUEUES.MATCH_INDEX).add).toHaveBeenCalled();
  });

  it('fans job.published out to the match index so new jobs get embedded', async () => {
    const { worker, queues } = build();
    await worker.process({
      data: {
        event_id: 'e3',
        type: 'job.published',
        occurred_at: new Date().toISOString(),
        actor_id: 'u1',
        entity_type: 'job',
        entity_id: 'j1',
        payload: {},
      },
    } as any);
    expect(queues.get(QUEUES.MATCH_INDEX).add).toHaveBeenCalled();
  });
});
