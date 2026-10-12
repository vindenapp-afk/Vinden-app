import { ExecutionContext, ConflictException } from '@nestjs/common';
import { firstValueFrom, of, Subject } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { IdempotencyStore } from '../../lib/redis/idempotency.store';

describe('durable scoped idempotency', () => {
  function fixture() {
    const records = new Map<
      string,
      { fingerprint: string; state: string; statusCode: number; body: unknown }
    >();
    const store = {
      reserve: jest.fn(async (id: string, fingerprint: string) => {
        const old = records.get(id);
        if (old) return { claimed: false, record: old };
        const record = { fingerprint, state: 'processing', statusCode: 201, body: null as unknown };
        records.set(id, record);
        return { claimed: true, record };
      }),
      complete: jest.fn(async (id: string, statusCode: number, body: unknown) => {
        Object.assign(records.get(id)!, { state: 'completed', statusCode, body });
      }),
      uncertain: jest.fn(async (id: string) => {
        records.get(id)!.state = 'uncertain';
      }),
    };
    const interceptor = new IdempotencyInterceptor(store as unknown as IdempotencyStore);
    const context = (user = 'a', url = '/posts', body: unknown = { text: 'hello' }) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            originalUrl: url,
            body,
            headers: { 'idempotency-key': 'operation-1' },
            user: { userId: user },
          }),
          getResponse: () => ({ statusCode: 201, status: jest.fn(), setHeader: jest.fn() }),
        }),
      }) as unknown as ExecutionContext;
    return { records, store, interceptor, context };
  }
  it('replays a response without another write and isolates actors and routes', async () => {
    const { interceptor, context } = fixture();
    const handle = jest.fn(() => of({ id: 'record' }));
    for (const args of [[], [], ['b'], ['a', '/other']] as string[][]) {
      expect(
        await firstValueFrom(await interceptor.intercept(context(...args), { handle })),
      ).toEqual({ id: 'record' });
    }
    expect(handle).toHaveBeenCalledTimes(3);
  });
  it('rejects changed payloads but ignores object-key ordering', async () => {
    const { interceptor, context } = fixture();
    const next = { handle: () => of({ id: 'record' }) };
    await firstValueFrom(await interceptor.intercept(context('a', '/posts', { a: 1, b: 2 }), next));
    await firstValueFrom(await interceptor.intercept(context('a', '/posts', { b: 2, a: 1 }), next));
    await expect(
      interceptor.intercept(context('a', '/posts', { a: 2 }), next),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('blocks simultaneous double taps while the first handler is active', async () => {
    const { interceptor, context } = fixture();
    const subject = new Subject<unknown>();
    const handle = jest.fn(() => subject);
    const first = firstValueFrom(await interceptor.intercept(context(), { handle }));
    await expect(interceptor.intercept(context(), { handle })).rejects.toBeInstanceOf(
      ConflictException,
    );
    subject.next({ id: 'record' });
    subject.complete();
    await first;
    expect(handle).toHaveBeenCalledTimes(1);
  });
  it('awaits durable completion before returning success', async () => {
    const { interceptor, context, store } = fixture();
    let release!: () => void;
    let resolved = false;
    store.complete.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const first = firstValueFrom(
      await interceptor.intercept(context(), { handle: () => of({ id: 'record' }) }),
    ).then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    release();
    await first;
    expect(resolved).toBe(true);
  });
  it('does not repeat an unconfirmed operation after an API process restart', async () => {
    const { context, store, interceptor } = fixture();
    const source = new Subject<unknown>();
    const first = firstValueFrom(
      await interceptor.intercept(context(), { handle: () => source }),
    ).catch((e) => e);
    source.error(new Error('lost connection after write'));
    await first;
    const restarted = new IdempotencyInterceptor(store as unknown as IdempotencyStore);
    const handle = jest.fn(() => of({ id: 'duplicate' }));
    await expect(restarted.intercept(context(), { handle })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(handle).not.toHaveBeenCalled();
  });
});
