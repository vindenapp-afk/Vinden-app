import { DelayedError } from 'bullmq';
import { IdempotentEventHandler } from './idempotent-handler';

/** Minimal in-memory Redis: just the commands the handler uses. */
class FakeRedis {
  store = new Map<string, { v: string; exp?: number }>();
  now = 0;
  evalCalls: Array<{ script: string; args: unknown[] }> = [];

  private live(key: string) {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (e.exp !== undefined && e.exp <= this.now) {
      this.store.delete(key);
      return undefined;
    }
    return e;
  }
  async exists(key: string) {
    return this.live(key) ? 1 : 0;
  }
  async set(key: string, v: string, mode: 'PX' | 'EX', ttl: number, nx?: 'NX') {
    if (nx === 'NX' && this.live(key)) return null;
    this.store.set(key, { v, exp: this.now + (mode === 'PX' ? ttl : ttl * 1000) });
    return 'OK';
  }
  async pttl(key: string) {
    const e = this.live(key);
    return e && e.exp !== undefined ? e.exp - this.now : -2;
  }
  async eval(script: string, _n: number, key: string, ...args: string[]) {
    this.evalCalls.push({ script, args });
    const e = this.live(key);
    if (!e || e.v !== args[0]) return 0;
    if (script.includes("'del'")) {
      this.store.delete(key);
      return 1;
    }
    e.exp = this.now + Number(args[1]);
    return 1;
  }
}

class TestConsumer extends IdempotentEventHandler {
  calls = 0;
  failWith: Error | null = null;
  gate: Promise<void> | null = null;
  constructor(redis: FakeRedis) {
    super();
    this.redis = redis as never;
  }
  get consumerName() {
    return 'test-consumer';
  }
  async handle() {
    this.calls++;
    if (this.gate) await this.gate;
    if (this.failWith) throw this.failWith;
  }
}

const job = (eventId = 'evt-1') =>
  ({
    data: { event_id: eventId },
    moveToDelayed: jest.fn().mockResolvedValue(undefined),
  }) as never as import('bullmq').Job<never> & { moveToDelayed: jest.Mock };

describe('IdempotentEventHandler — lease + completion marker', () => {
  let redis: FakeRedis;
  let consumer: TestConsumer;

  beforeEach(() => {
    redis = new FakeRedis();
    consumer = new TestConsumer(redis);
  });

  it('runs the handler once and marks the event done only afterwards', async () => {
    await consumer.process(job(), 'tok');

    expect(consumer.calls).toBe(1);
    expect(await redis.exists('event:processed:test-consumer:evt-1')).toBe(1);
    expect(await redis.exists('event:lease:test-consumer:evt-1')).toBe(0); // lease released
  });

  it('drops a duplicate delivery of a completed event without running the handler', async () => {
    await consumer.process(job(), 'tok');
    await consumer.process(job(), 'tok');

    expect(consumer.calls).toBe(1);
  });

  it('does not write the completion marker when the handler fails, and the retry runs', async () => {
    consumer.failWith = new Error('boom');
    await expect(consumer.process(job(), 'tok')).rejects.toThrow('boom');
    expect(await redis.exists('event:processed:test-consumer:evt-1')).toBe(0);

    consumer.failWith = null;
    await consumer.process(job(), 'tok');
    expect(consumer.calls).toBe(2);
  });

  it('REGRESSION: a worker that dies mid-handle does not lose the event', async () => {
    // Worker A claims the event and dies: the lease is held, no completion marker.
    await redis.set('event:lease:test-consumer:evt-1', 'dead-worker', 'PX', 60_000, 'NX');

    // BullMQ re-delivers the job to worker B while A's lease is still live → B must
    // defer the job (not skip it, not fail it).
    const redelivered = job();
    await expect(consumer.process(redelivered, 'tok')).rejects.toBeInstanceOf(DelayedError);
    expect(consumer.calls).toBe(0);
    const delayedUntil = redelivered.moveToDelayed.mock.calls[0][0] as number;
    expect(delayedUntil - Date.now()).toBeGreaterThan(55_000); // ~ remaining lease + margin

    // Once the dead worker's lease lapses, the redelivered job runs the handler.
    redis.now += 61_000;
    await consumer.process(job(), 'tok');
    expect(consumer.calls).toBe(1);
    expect(await redis.exists('event:processed:test-consumer:evt-1')).toBe(1);
  });

  it('defers a concurrent duplicate while the first run is in flight, then skips it', async () => {
    let release!: () => void;
    consumer.gate = new Promise<void>((r) => (release = r));

    const first = consumer.process(job(), 'tok');
    await Promise.resolve();
    await Promise.resolve();
    await expect(consumer.process(job(), 'tok')).rejects.toBeInstanceOf(DelayedError);

    release();
    await first;
    await consumer.process(job(), 'tok'); // the deferred copy comes back → done marker → skip
    expect(consumer.calls).toBe(1);
  });

  it('falls back to a plain retryable error when BullMQ gives no token', async () => {
    await redis.set('event:lease:test-consumer:evt-1', 'other', 'PX', 60_000, 'NX');
    await expect(consumer.process(job())).rejects.toThrow(/leased by another/);
  });

  it('keeps markers written by the previous implementation suppressing the event', async () => {
    // Same key the old pre-effect claim used — no mass replay on rollout.
    await redis.set('event:processed:test-consumer:evt-1', '1', 'EX', 604_800);
    await consumer.process(job(), 'tok');
    expect(consumer.calls).toBe(0);
  });

  it('never deletes a lease it no longer owns', async () => {
    consumer.gate = new Promise<void>((r) => {
      // simulate the lease being taken over while we run
      setTimeout(() => {
        redis.store.set('event:lease:test-consumer:evt-1', {
          v: 'someone-else',
          exp: redis.now + 60_000,
        });
        r();
      }, 0);
    });
    await consumer.process(job(), 'tok');
    expect(redis.store.get('event:lease:test-consumer:evt-1')?.v).toBe('someone-else');
  });
});
