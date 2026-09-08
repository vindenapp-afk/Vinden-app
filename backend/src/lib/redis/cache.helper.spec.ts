import { CacheHelper } from './cache.helper';

/**
 * Minimal in-memory stand-in for the two ioredis calls CacheHelper makes
 * (`SET key v EX n`, `SET key v PX n NX`, `GET`, `DEL`). Enough to exercise the
 * single-flight lock and the stale window without a real Redis.
 */
class FakeRedis {
  store = new Map<string, { value: string; expiresAt: number }>();
  setCalls = 0;

  async get(key: string): Promise<string | null> {
    return this.peek(key);
  }

  async set(key: string, value: string, ...args: unknown[]): Promise<'OK' | null> {
    const unit = args[0] as string | undefined;
    const amount = Number(args[1] ?? 0);
    const nx = args[2] === 'NX';
    // The NX check and the write must not be separated by an await: real
    // Redis executes SET NX atomically, and a fake that yields in between lets
    // every concurrent caller "win" the single-flight lock.
    if (nx && this.peek(key) !== null) return null;
    this.setCalls++;
    const ms = unit === 'EX' ? amount * 1000 : amount;
    this.store.set(key, { value, expiresAt: Date.now() + ms });
    return 'OK';
  }

  private peek(key: string): string | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) if (this.store.delete(k)) n++;
    return n;
  }

  /** Test hook: expire the freshness window without expiring the Redis entry. */
  makeStale(key: string) {
    const entry = this.store.get(key);
    if (!entry) return;
    const parsed = JSON.parse(entry.value);
    parsed.f = Date.now() - 1;
    entry.value = JSON.stringify(parsed);
  }
}

const flush = () => new Promise((r) => setTimeout(r, 5));

describe('CacheHelper', () => {
  let redis: FakeRedis;
  let cache: CacheHelper;

  beforeEach(() => {
    redis = new FakeRedis();
    cache = new CacheHelper(redis as any);
  });

  it('runs the loader on a miss and serves the cached value after', async () => {
    const loader = jest.fn().mockResolvedValue({ n: 1 });

    expect(await cache.readThrough('k', 60, loader)).toEqual({ n: 1 });
    expect(await cache.readThrough('k', 60, loader)).toEqual({ n: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('caches null so a missing row does not re-query every request', async () => {
    const loader = jest.fn().mockResolvedValue(null);

    expect(await cache.readThrough('k', 60, loader)).toBeNull();
    expect(await cache.readThrough('k', 60, loader)).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('single-flights concurrent misses onto one loader call', async () => {
    let resolveLoad: (v: string) => void = () => {};
    const loader = jest.fn(
      () =>
        new Promise<string>((res) => {
          resolveLoad = res;
        }),
    );

    const readers = Array.from({ length: 8 }, () => cache.readThrough('hot', 60, loader));
    await flush();
    resolveLoad('value');

    expect(await Promise.all(readers)).toEqual(Array(8).fill('value'));
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('releases the lock so a later miss can load again', async () => {
    const loader = jest.fn().mockResolvedValue('a');
    await cache.readThrough('k', 60, loader);
    await cache.invalidate('k');
    await cache.readThrough('k', 60, loader);

    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('jitters the TTL so keys written together do not expire together', async () => {
    const ttls: number[] = [];
    const spy = jest.spyOn(redis, 'set');

    for (let i = 0; i < 30; i++) {
      await cache.readThrough(`k${i}`, 100, async () => i);
    }
    for (const call of spy.mock.calls) {
      if (call[2] === 'EX') ttls.push(Number(call[3]));
    }

    expect(ttls).toHaveLength(30);
    expect(new Set(ttls).size).toBeGreaterThan(1); // not a constant
    expect(Math.min(...ttls)).toBeGreaterThanOrEqual(80);
    expect(Math.max(...ttls)).toBeLessThanOrEqual(120);
  });

  it('honours jitterPct: 0 for a deterministic TTL', async () => {
    const spy = jest.spyOn(redis, 'set');
    await cache.readThrough('k', 45, async () => 'v', { jitterPct: 0 });

    const write = spy.mock.calls.find((c) => c[2] === 'EX');
    expect(Number(write![3])).toBe(45);
  });

  it('serves a stale value immediately and refreshes behind the request', async () => {
    const loader = jest.fn().mockResolvedValueOnce('v1').mockResolvedValueOnce('v2');
    const opts = { staleForSeconds: 300, jitterPct: 0 };

    expect(await cache.readThrough('k', 60, loader, opts)).toBe('v1');
    redis.makeStale('k');

    // The stale read returns the OLD value without awaiting the loader...
    expect(await cache.readThrough('k', 60, loader, opts)).toBe('v1');
    await flush();
    // ...and the background refresh has since replaced it.
    expect(await cache.readThrough('k', 60, loader, opts)).toBe('v2');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('only one reader refreshes a stale key', async () => {
    const loader = jest
      .fn()
      .mockResolvedValueOnce('v1')
      .mockImplementation(() => new Promise(() => {})); // refresh never settles
    const opts = { staleForSeconds: 300, jitterPct: 0 };

    await cache.readThrough('k', 60, loader, opts);
    redis.makeStale('k');

    const reads = await Promise.all(
      Array.from({ length: 5 }, () => cache.readThrough('k', 60, loader, opts)),
    );

    expect(reads).toEqual(Array(5).fill('v1'));
    expect(loader).toHaveBeenCalledTimes(2); // initial load + one refresh
  });

  it('falls back to the loader when Redis is unavailable', async () => {
    jest.spyOn(redis, 'get').mockRejectedValue(new Error('ECONNREFUSED'));
    jest.spyOn(redis, 'set').mockRejectedValue(new Error('ECONNREFUSED'));
    const loader = jest.fn().mockResolvedValue('live');

    expect(await cache.readThrough('k', 60, loader)).toBe('live');
    expect(loader).toHaveBeenCalled();
  });

  it('treats a corrupt entry as a miss instead of throwing', async () => {
    redis.store.set('k', { value: 'not-json', expiresAt: Date.now() + 60_000 });
    const loader = jest.fn().mockResolvedValue('fresh');

    expect(await cache.readThrough('k', 60, loader)).toBe('fresh');
  });
});
