import { EventOutbox } from './event-outbox.service';
import { PrismaService } from '../db/prisma.service';
import { Queue } from 'bullmq';
import { createDomainEvent } from '../domain';

describe('Durable event delivery deadlines', () => {
  afterEach(() => jest.useRealTimers());
  function setup() {
    const event = createDomainEvent('sample.test_event', 'sample', 'entity', null, {});
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: event.event_id, event }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (value: typeof tx) => Promise<boolean>) => fn(tx)),
    };
    const queue = { add: jest.fn() };
    return {
      service: new EventOutbox(prisma as unknown as PrismaService, queue as unknown as Queue),
      tx,
      queue,
      event,
    };
  }
  it('leaves the row pending when queue acknowledgement exceeds the deadline', async () => {
    jest.useFakeTimers();
    const ctx = setup();
    ctx.queue.add.mockImplementation(() => new Promise(() => {}));
    const delivery = ctx.service.deliver();
    await jest.advanceTimersByTimeAsync(3001);
    expect(await delivery).toBe(false);
    expect(ctx.tx.$executeRaw).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('marks delivered only after queue acknowledgement and preserves the event ID', async () => {
    const ctx = setup();
    let acknowledge!: () => void;
    ctx.queue.add.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve;
        }),
    );
    const delivery = ctx.service.deliver();
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.tx.$executeRaw).not.toHaveBeenCalled();
    expect(ctx.queue.add).toHaveBeenCalledWith(
      ctx.event.type,
      ctx.event,
      expect.objectContaining({ jobId: ctx.event.event_id }),
    );
    acknowledge();
    expect(await delivery).toBe(true);
    expect(ctx.tx.$executeRaw).toHaveBeenCalledTimes(1);
  });
});
