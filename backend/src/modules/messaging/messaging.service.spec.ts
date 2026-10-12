import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MessagingService } from './messaging.service';

function makeMocks() {
  const prisma: any = {
    user: { findFirst: jest.fn() },
    conversation: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    conversationParticipant: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      upsert: jest.fn(),
    },
    mediaAsset: { findUnique: jest.fn() },
  };
  prisma.$transaction = jest.fn((fn: any) =>
    typeof fn === 'function' ? fn(prisma) : Promise.all(fn),
  );
  const dispatcher = { emit: jest.fn() };
  const emitter = {
    emitToUsers: jest.fn(),
    emitToUser: jest.fn(),
    evictFromConversation: jest.fn(),
  };
  const connections = { isBlockedPair: jest.fn().mockResolvedValue(false) };
  const service = new MessagingService(
    prisma,
    dispatcher as any,
    emitter as any,
    connections as any,
  );
  return { service, prisma, dispatcher, emitter, connections };
}

const A = '01900000-0000-7000-8000-0000000000a1';
const B = '01900000-0000-7000-8000-0000000000a2';

describe('MessagingService.startDirect', () => {
  it('rejects a self-conversation', async () => {
    const { service } = makeMocks();
    await expect(service.startDirect(A, A)).rejects.toThrow(ConflictException);
  });

  it('rejects when the target is unavailable (deleted/suspended)', async () => {
    const { service, prisma } = makeMocks();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.startDirect(A, B)).rejects.toThrow(NotFoundException);
  });

  it('rejects a blocked pair in either direction', async () => {
    const { service, prisma, connections } = makeMocks();
    prisma.user.findFirst.mockResolvedValue({ accountStatus: 'active' });
    connections.isBlockedPair.mockResolvedValue(true);
    await expect(service.startDirect(A, B)).rejects.toThrow(ForbiddenException);
  });

  it('returns the existing conversation (idempotent start, no create)', async () => {
    const { service, prisma, dispatcher } = makeMocks();
    prisma.user.findFirst.mockResolvedValue({ accountStatus: 'active' });
    prisma.conversation.findUnique.mockResolvedValue({ id: 'existing', type: 'direct' });
    const res = await service.startDirect(A, B);
    expect(res).toEqual({ conversation: { id: 'existing', type: 'direct' }, created: false });
    expect(prisma.conversation.create).not.toHaveBeenCalled();
    expect(dispatcher.emit).not.toHaveBeenCalled();
  });

  it('creates a new DM and emits conversation.created', async () => {
    const { service, prisma, dispatcher, emitter } = makeMocks();
    prisma.user.findFirst.mockResolvedValue({ accountStatus: 'active' });
    prisma.conversation.findUnique.mockResolvedValue(null);
    prisma.conversation.create.mockImplementation(({ data }: any) => ({ ...data }));
    const res = await service.startDirect(A, B);
    expect(res.created).toBe(true);
    expect(prisma.conversationParticipant.createMany).toHaveBeenCalled();
    expect(dispatcher.emit).toHaveBeenCalledTimes(1);
    expect(emitter.emitToUsers).toHaveBeenCalled();
  });
});

describe('MessagingService.createGroup', () => {
  it('rejects when creator + members exceeds 100', async () => {
    const { service } = makeMocks();
    const memberIds = Array.from(
      { length: 100 },
      (_, i) => `01900000-0000-7000-8000-${String(i).padStart(12, '0')}`,
    );
    await expect(
      service.createGroup(A, { type: 'group', title: 'Big', memberIds } as any),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('deduplicates memberIds and excludes the creator', async () => {
    const { service, prisma } = makeMocks();
    prisma.user.findFirst.mockResolvedValue({ accountStatus: 'active' });
    prisma.conversation.create.mockImplementation(({ data }: any) => ({ ...data }));
    await service.createGroup(A, { type: 'group', title: 'Dup', memberIds: [B, B, A] } as any);
    const createManyCall = prisma.conversationParticipant.createMany.mock.calls[0][0];
    const ids = createManyCall.data.map((d: any) => d.userId);
    expect(ids).toEqual([A, B]);
  });

  it('assigns admin role only to the creator', async () => {
    const { service, prisma } = makeMocks();
    prisma.user.findFirst.mockResolvedValue({ accountStatus: 'active' });
    prisma.conversation.create.mockImplementation(({ data }: any) => ({ ...data }));
    await service.createGroup(A, { type: 'group', title: 'T', memberIds: [B] } as any);
    const data = prisma.conversationParticipant.createMany.mock.calls[0][0].data;
    expect(data.find((d: any) => d.userId === A).role).toBe('admin');
    expect(data.find((d: any) => d.userId === B).role).toBe('member');
  });
});

describe('MessagingService.removeParticipant', () => {
  it('non-admin cannot remove another participant', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      role: 'member',
    });
    await expect(service.removeParticipant(A, 'c1', B)).rejects.toThrow(ForbiddenException);
  });

  it('auto-promotes longest-tenured member when last admin leaves', async () => {
    const C = '01900000-0000-7000-8000-0000000000a3';
    const { service, prisma, emitter } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      role: 'admin',
    });
    prisma.conversationParticipant.findMany.mockResolvedValue([
      { conversationId: 'c1', userId: B, role: 'member', joinedAt: new Date('2026-01-01') },
      { conversationId: 'c1', userId: C, role: 'member', joinedAt: new Date('2026-06-01') },
    ]);
    prisma.$queryRaw = jest.fn();

    await service.removeParticipant(A, 'c1', A);

    // the removed member's open sockets must leave the typing room
    expect(emitter.evictFromConversation).toHaveBeenCalledWith(A, 'c1');
    expect(prisma.conversationParticipant.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { conversationId_userId: { conversationId: 'c1', userId: B } },
        data: { role: 'admin' },
      }),
    );
  });

  it('soft-deletes conversation when last participant leaves', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      role: 'admin',
    });
    prisma.conversationParticipant.findMany.mockResolvedValue([]); // no remaining
    prisma.$queryRaw = jest.fn();

    await service.removeParticipant(A, 'c1', A);

    expect(prisma.conversation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1' },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }),
    );
  });
});

describe('MessagingService.patchConversation', () => {
  it('rejects direct conversations', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'direct' });
    await expect(service.patchConversation(A, 'c1', { title: 'x' } as any)).rejects.toThrow(
      'Direct conversations cannot be edited',
    );
  });

  it('rejects a non-admin rename', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      role: 'member',
    });
    await expect(service.patchConversation(A, 'c1', { title: 'new' } as any)).rejects.toThrow(
      ForbiddenException,
    );
  });
});

describe('MessagingService.setParticipantRole', () => {
  it('prevents demoting the last admin', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique
      .mockResolvedValueOnce({ conversationId: 'c1', userId: A, role: 'admin' }) // caller
      .mockResolvedValueOnce({ conversationId: 'c1', userId: A, role: 'admin' }); // target
    prisma.conversationParticipant.count.mockResolvedValue(1);
    await expect(service.setParticipantRole(A, 'c1', A, 'member')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });
});

describe('MessagingService.patchMyParticipant (pin cap)', () => {
  it('rejects pinning a 6th conversation', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      isPinned: false,
    });
    prisma.conversationParticipant.count.mockResolvedValue(5);
    await expect(service.patchMyParticipant(A, 'c1', { isPinned: true } as any)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('allows pinning within the cap', async () => {
    const { service, prisma } = makeMocks();
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1', type: 'group' });
    prisma.conversationParticipant.findUnique.mockResolvedValue({
      conversationId: 'c1',
      userId: A,
      isPinned: false,
    });
    prisma.conversationParticipant.count.mockResolvedValue(3);
    prisma.conversationParticipant.update.mockResolvedValue({ isPinned: true });
    const res = await service.patchMyParticipant(A, 'c1', { isPinned: true } as any);
    expect(res.isPinned).toBe(true);
  });
});
