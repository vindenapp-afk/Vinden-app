import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MessageFlowService } from './message-flow.service';

/**
 * Unit coverage for the send/read/delete/status heart of Stage 4 (WS5/WS6).
 * The access + block + permission logic lives in MessagingService.resolveSendContext,
 * which is mocked here so these tests isolate the flow mechanics.
 */
function makeMocks() {
  const pipeline = { hincrby: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue([]) };
  const redis: any = {
    pipeline: jest.fn(() => pipeline),
    eval: jest.fn().mockResolvedValue(0),
    hgetall: jest.fn().mockResolvedValue({}),
  };
  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    message: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    conversation: { update: jest.fn(), findUnique: jest.fn() },
    conversationParticipant: { update: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    messageHide: { upsert: jest.fn(), findUnique: jest.fn() },
    mediaAsset: { findUnique: jest.fn() },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const dispatcher = { emit: jest.fn(), record: jest.fn().mockResolvedValue(undefined) };
  const emitter = { emitToUsers: jest.fn(), emitToUser: jest.fn(), isOnline: jest.fn() };
  const messaging: any = {
    resolveSendContext: jest.fn(),
    resolveAccess: jest.fn(),
    participantIds: jest.fn().mockResolvedValue([]),
  };
  const config = { get: jest.fn().mockReturnValue(false) };
  const linkPreviewQueue = { add: jest.fn() };
  const service = new MessageFlowService(
    prisma,
    dispatcher as any,
    emitter as any,
    messaging as any,
    config as any,
    redis as any,
    linkPreviewQueue as any,
  );
  return {
    service,
    prisma,
    dispatcher,
    emitter,
    messaging,
    config,
    redis,
    linkPreviewQueue,
    pipeline,
  };
}

const CONV = '01900000-0000-7000-8000-0000000000c1';
const A = '01900000-0000-7000-8000-0000000000a1';
const B = '01900000-0000-7000-8000-0000000000a2';

function directCtx(recipients = [B]) {
  return {
    conversation: { id: CONV, type: 'direct' },
    recipientUserIds: recipients,
    senderParticipant: { conversationId: CONV, userId: A, role: 'member' },
  };
}

describe('MessageFlowService.sendMessage', () => {
  it('persists, fans out over WS, increments unread, and emits message.sent', async () => {
    const { service, prisma, emitter, dispatcher, messaging, pipeline } = makeMocks();
    messaging.resolveSendContext.mockResolvedValue(directCtx());
    const created = {
      id: 'm1',
      conversationId: CONV,
      senderId: A,
      contentType: 'text',
      contentBody: 'hi',
      createdAt: new Date(),
      deletedScope: null,
    };
    prisma.message.create.mockResolvedValue(created);

    const res = await service.sendMessage(A, CONV, {
      contentType: 'text',
      contentBody: 'hi',
    } as any);

    expect(res.deduped).toBe(false);
    expect(res.message.id).toBe('m1');
    expect(emitter.emitToUsers).toHaveBeenCalledWith([B], 'MESSAGE_NEW', expect.any(Object));
    expect(pipeline.hincrby).toHaveBeenCalledWith('unread:msg:' + B, CONV, 1);
    expect(pipeline.hincrby).toHaveBeenCalledWith('unread:msg:' + B, 'total', 1);
    const emitted = dispatcher.emit.mock.calls.map((c: any[]) => c[0].type);
    expect(emitted).toContain('message.sent');
  });

  it('returns the existing message and runs NO side effects on a nonce conflict', async () => {
    const { service, prisma, emitter, dispatcher, messaging, pipeline } = makeMocks();
    messaging.resolveSendContext.mockResolvedValue(directCtx());
    const p2002 = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
    });
    prisma.message.create.mockRejectedValue(p2002);
    prisma.message.findFirst.mockResolvedValue({
      id: 'existing',
      conversationId: CONV,
      senderId: A,
      contentType: 'text',
      contentBody: 'hi',
      createdAt: new Date(),
      deletedScope: null,
    });

    const res = await service.sendMessage(A, CONV, {
      contentType: 'text',
      contentBody: 'hi',
      clientGeneratedNonce: 'nonce-1',
    } as any);

    expect(res.deduped).toBe(true);
    expect(res.message.id).toBe('existing');
    expect(emitter.emitToUsers).not.toHaveBeenCalled();
    expect(pipeline.hincrby).not.toHaveBeenCalled();
    expect(dispatcher.emit).not.toHaveBeenCalled();
  });

  it('propagates a block/permission rejection from resolveSendContext', async () => {
    const { service, messaging } = makeMocks();
    messaging.resolveSendContext.mockRejectedValue(new ForbiddenException('blocked'));
    await expect(
      service.sendMessage(A, CONV, { contentType: 'text', contentBody: 'hi' } as any),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects a reply to a message from another conversation', async () => {
    const { service, prisma, messaging } = makeMocks();
    messaging.resolveSendContext.mockResolvedValue(directCtx());
    prisma.message.findUnique.mockResolvedValue({ conversationId: 'other', deletedScope: null });
    await expect(
      service.sendMessage(A, CONV, {
        contentType: 'text',
        contentBody: 'hi',
        replyToMessageId: '01900000-0000-7000-8000-0000000000f1',
      } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('enqueues a link-preview job when enabled and the text carries a URL', async () => {
    const { service, prisma, messaging, config, linkPreviewQueue } = makeMocks();
    messaging.resolveSendContext.mockResolvedValue(directCtx());
    config.get.mockReturnValue(true);
    prisma.message.create.mockResolvedValue({
      id: 'm2',
      conversationId: CONV,
      senderId: A,
      contentType: 'text',
      contentBody: 'see https://example.com/x',
      createdAt: new Date(),
      deletedScope: null,
    });
    await service.sendMessage(A, CONV, {
      contentType: 'text',
      contentBody: 'see https://example.com/x',
    } as any);
    expect(linkPreviewQueue.add).toHaveBeenCalledWith(
      'link-preview.fetch',
      expect.objectContaining({ url: 'https://example.com/x' }),
    );
  });
});

describe('MessageFlowService.markRead (read-pointer monotonicity)', () => {
  const LOW = '01900000-0000-7000-8000-000000000010';
  const HIGH = '01900000-0000-7000-8000-000000000090';

  it('advances the read pointer forward and notifies peers when receipts are shared', async () => {
    const { service, prisma, messaging, emitter } = makeMocks();
    messaging.resolveAccess.mockResolvedValue({
      participant: { lastReadMessageId: LOW, lastDeliveredMessageId: LOW, showReadReceipts: true },
    });
    prisma.message.findUnique.mockResolvedValue({ conversationId: CONV });
    prisma.conversationParticipant.findMany.mockResolvedValue([{ userId: B }]);

    await service.markRead(A, CONV, HIGH);

    expect(prisma.conversationParticipant.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastReadMessageId: HIGH }) }),
    );
    expect(emitter.emitToUsers).toHaveBeenCalledWith([B], 'READ_UPDATED', expect.any(Object));
  });

  it('does not move the pointer backward', async () => {
    const { service, prisma, messaging } = makeMocks();
    messaging.resolveAccess.mockResolvedValue({
      participant: {
        lastReadMessageId: HIGH,
        lastDeliveredMessageId: HIGH,
        showReadReceipts: true,
      },
    });
    prisma.message.findUnique.mockResolvedValue({ conversationId: CONV });

    await service.markRead(A, CONV, LOW);

    expect(prisma.conversationParticipant.update).not.toHaveBeenCalled();
  });

  it('suppresses READ_UPDATED when the reader hides read receipts', async () => {
    const { service, prisma, messaging, emitter } = makeMocks();
    messaging.resolveAccess.mockResolvedValue({
      participant: {
        lastReadMessageId: null,
        lastDeliveredMessageId: null,
        showReadReceipts: false,
      },
    });
    prisma.message.findUnique.mockResolvedValue({ conversationId: CONV });

    await service.markRead(A, CONV, HIGH);

    expect(emitter.emitToUsers).not.toHaveBeenCalled();
  });
});

describe('MessageFlowService.deriveStatus', () => {
  const M = { id: '01900000-0000-7000-8000-000000000050' } as any;
  const above = '01900000-0000-7000-8000-000000000099';
  const below = '01900000-0000-7000-8000-000000000001';

  const call = (svc: MessageFlowService, participants: any[]) =>
    (svc as any).deriveStatus(M, participants);

  it('reports read when every sharing participant has read past the message', () => {
    const { service } = makeMocks();
    const s = call(service, [
      { lastReadMessageId: above, lastDeliveredMessageId: above, showReadReceipts: true },
    ]);
    expect(s.state).toBe('read');
    expect(s.readBy).toBe(1);
  });

  it('reports delivered when a delivery pointer passed but no read', () => {
    const { service } = makeMocks();
    const s = call(service, [
      { lastReadMessageId: below, lastDeliveredMessageId: above, showReadReceipts: true },
    ]);
    expect(s.state).toBe('delivered');
  });

  it('caps at delivered when the recipient read it but hides read receipts', () => {
    const { service } = makeMocks();
    const s = call(service, [
      { lastReadMessageId: above, lastDeliveredMessageId: above, showReadReceipts: false },
    ]);
    expect(s.state).toBe('delivered');
    expect(s.readBy).toBe(0);
  });

  it('reports sent when nothing was delivered', () => {
    const { service } = makeMocks();
    const s = call(service, [
      { lastReadMessageId: null, lastDeliveredMessageId: null, showReadReceipts: true },
    ]);
    expect(s.state).toBe('sent');
  });
});

describe('MessageFlowService.deleteMessage', () => {
  it('hides for self via message_hides without WS fan-out', async () => {
    const { service, prisma, messaging, emitter } = makeMocks();
    prisma.message.findUnique.mockResolvedValue({ id: 'm1', conversationId: CONV, senderId: B });
    messaging.resolveAccess.mockResolvedValue({ participant: {} });

    const res = await service.deleteMessage(A, 'm1', 'self');

    expect(res.scope).toBe('self');
    expect(prisma.messageHide.upsert).toHaveBeenCalled();
    expect(emitter.emitToUsers).not.toHaveBeenCalled();
  });

  it('rejects delete-for-everyone by a non-sender', async () => {
    const { service, prisma, messaging } = makeMocks();
    prisma.message.findUnique.mockResolvedValue({
      id: 'm1',
      conversationId: CONV,
      senderId: B,
      createdAt: new Date(),
      deletedScope: null,
    });
    messaging.resolveAccess.mockResolvedValue({ participant: {} });

    await expect(service.deleteMessage(A, 'm1', 'everyone')).rejects.toThrow(ForbiddenException);
  });

  it('rejects delete-for-everyone after the 1-hour window', async () => {
    const { service, prisma, messaging } = makeMocks();
    prisma.message.findUnique.mockResolvedValue({
      id: 'm1',
      conversationId: CONV,
      senderId: A,
      createdAt: new Date(Date.now() - 61 * 60 * 1000),
      deletedScope: null,
    });
    messaging.resolveAccess.mockResolvedValue({ participant: {} });

    await expect(service.deleteMessage(A, 'm1', 'everyone')).rejects.toThrow(ForbiddenException);
  });

  it('tombstones the row and fans out MESSAGE_DELETED within the window', async () => {
    const { service, prisma, messaging, emitter, dispatcher } = makeMocks();
    prisma.message.findUnique.mockResolvedValue({
      id: 'm1',
      conversationId: CONV,
      senderId: A,
      createdAt: new Date(),
      deletedScope: null,
    });
    messaging.resolveAccess.mockResolvedValue({ participant: {} });
    prisma.conversation.findUnique.mockResolvedValue({ lastMessageId: 'other' });
    messaging.participantIds.mockResolvedValue([A, B]);

    const res = await service.deleteMessage(A, 'm1', 'everyone');

    expect(res.scope).toBe('everyone');
    expect(prisma.message.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ deletedScope: 'everyone', contentBody: null }),
      }),
    );
    expect(emitter.emitToUsers).toHaveBeenCalledWith(
      [A, B],
      'MESSAGE_DELETED',
      expect.objectContaining({ scope: 'everyone' }),
    );
    expect(dispatcher.emit).toHaveBeenCalled();
  });
});
