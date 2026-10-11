import { PushWorker } from './push.worker';
import { createDomainEvent } from '../lib/domain/events/event-factory';

/**
 * Push worker (WS7.2): only OFFLINE, unmuted, prefs-allowed recipients get a
 * push; one per conversation per 30s burst; redelivery is idempotent.
 */
function makeWorker() {
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Sam', lastName: 'Doe' }) },
    conversationParticipant: {
      findUnique: jest.fn().mockResolvedValue({ isMuted: false, notifLevel: 'all' }),
    },
    userNotificationSettings: {
      findUnique: jest.fn().mockResolvedValue({ allEnabled: true, messages: true }),
    },
    userDevice: {
      findMany: jest.fn().mockResolvedValue([{ pushToken: 't1' }]),
      deleteMany: jest.fn(),
    },
  };
  const emitter = { isOnline: jest.fn().mockResolvedValue(false) };
  const driver = { send: jest.fn().mockResolvedValue({ invalidTokens: [] }) };
  const redis: any = {
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn(),
    exists: jest.fn().mockResolvedValue(0),
    pttl: jest.fn().mockResolvedValue(-2),
    eval: jest.fn().mockResolvedValue(1),
  };
  const worker = new PushWorker(prisma as any, emitter as any, driver as any);
  (worker as any).redis = redis;
  return { worker, prisma, emitter, driver, redis };
}

const CONV = '01900000-0000-7000-8000-0000000000c1';
const SENDER = '01900000-0000-7000-8000-0000000000a1';
const R = '01900000-0000-7000-8000-0000000000a2';

function messageSent() {
  return createDomainEvent('message.sent', 'Message', 'm1', SENDER, {
    conversationId: CONV,
    conversationType: 'direct',
    senderId: SENDER,
    recipientIds: [R],
    preview: 'hello',
  });
}

describe('PushWorker.handle', () => {
  it('sends a push to an offline, unmuted, prefs-allowed recipient', async () => {
    const { worker, driver } = makeWorker();
    await worker.handle(messageSent());
    expect(driver.send).toHaveBeenCalledWith(
      ['t1'],
      expect.objectContaining({ title: 'Sam Doe', body: 'hello' }),
    );
  });

  it('skips a recipient that is currently online (already got the WS frame)', async () => {
    const { worker, emitter, driver } = makeWorker();
    emitter.isOnline.mockResolvedValue(true);
    await worker.handle(messageSent());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('skips a muted conversation', async () => {
    const { worker, prisma, driver } = makeWorker();
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      isMuted: true,
      notifLevel: 'all',
    });
    await worker.handle(messageSent());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('skips a mentions-only recipient (no mention parsing in MVP)', async () => {
    const { worker, prisma, driver } = makeWorker();
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      isMuted: false,
      notifLevel: 'mentions',
    });
    await worker.handle(messageSent());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('skips when message notifications are disabled in settings', async () => {
    const { worker, prisma, driver } = makeWorker();
    prisma.userNotificationSettings.findUnique.mockResolvedValue({
      allEnabled: true,
      messages: false,
    });
    await worker.handle(messageSent());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('collapses to one push per conversation per burst', async () => {
    const { worker, redis, driver } = makeWorker();
    redis.set.mockResolvedValue(null); // NX guard already set
    await worker.handle(messageSent());
    expect(driver.send).not.toHaveBeenCalled();
  });

  it('prunes device tokens the driver reports invalid', async () => {
    const { worker, prisma, driver } = makeWorker();
    driver.send.mockResolvedValue({ invalidTokens: ['t1'] });
    await worker.handle(messageSent());
    expect(prisma.userDevice.deleteMany).toHaveBeenCalledWith({
      where: { pushToken: { in: ['t1'] } },
    });
  });

  it('never pushes the message back to its own sender', async () => {
    const { worker, driver } = makeWorker();
    const ev = createDomainEvent('message.sent', 'Message', 'm1', SENDER, {
      conversationId: CONV,
      conversationType: 'direct',
      senderId: SENDER,
      recipientIds: [SENDER],
      preview: 'hi',
    });
    await worker.handle(ev);
    expect(driver.send).not.toHaveBeenCalled();
  });
});

describe('PushWorker.process (idempotent redelivery)', () => {
  it('does not re-run handle when the event was already processed', async () => {
    const { worker, redis } = makeWorker();
    const spy = jest.spyOn(worker, 'handle').mockResolvedValue();
    redis.exists.mockResolvedValue(1); // completion marker present
    await worker.process({ data: messageSent() } as any);
    expect(spy).not.toHaveBeenCalled();
  });

  it('runs handle for a first-seen event and marks it done afterwards', async () => {
    const { worker, redis } = makeWorker();
    const spy = jest.spyOn(worker, 'handle').mockResolvedValue();
    await worker.process({ data: messageSent() } as any);
    expect(spy).toHaveBeenCalled();
    const doneWrite = redis.set.mock.calls.find((c: unknown[]) =>
      String(c[0]).startsWith('event:processed:'),
    );
    expect(doneWrite).toBeDefined();
  });

  it('does not mark the event done when handle throws, so redelivery retries it', async () => {
    const { worker, redis } = makeWorker();
    jest.spyOn(worker, 'handle').mockRejectedValue(new Error('fcm down'));
    await expect(worker.process({ data: messageSent() } as any)).rejects.toThrow('fcm down');
    const doneWrite = redis.set.mock.calls.find((c: unknown[]) =>
      String(c[0]).startsWith('event:processed:'),
    );
    expect(doneWrite).toBeUndefined();
  });
});
