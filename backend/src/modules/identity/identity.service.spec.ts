import { IdentityService } from './identity.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

describe('IdentityService — purgeAccount (Stage 10)', () => {
  let service: IdentityService;
  let prisma: MockPrismaService;
  let emitter: { disconnectUser: jest.Mock };
  let dispatcher: { record: jest.Mock };

  const pendingUser = {
    id: 'user-1',
    clerkId: 'local_abc',
    accountStatus: 'pending_deletion',
    deletedAt: new Date('2026-07-01T00:00:00Z'),
  };

  beforeEach(() => {
    prisma = createMockPrismaService();
    emitter = { disconnectUser: jest.fn().mockResolvedValue(1) };
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    dispatcher = { record: jest.fn().mockResolvedValue(undefined) };
    service = new IdentityService(prisma as any, dispatcher as any, emitter as any);
  });

  it('skip-guards when the account is not pending deletion (cancel raced the job)', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: false });
    expect(prisma.identity.deleteMany).not.toHaveBeenCalled();
  });

  it('skip-guards when the user row is gone', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: false });
  });

  it('hard-deletes private rows and anonymizes the user row', async () => {
    prisma.user.update.mockResolvedValue({});

    const result = await service.purgeAccount('user-1');

    expect(result).toEqual({ purged: true });

    // Private/relationship rows hard-deleted
    expect(prisma.identity.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(prisma.userDevice.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(prisma.userConnection.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ userId: 'user-1' }, { connectionId: 'user-1' }] },
    });
    expect(prisma.workVouch.deleteMany).toHaveBeenCalledWith({
      where: { voucherId: 'user-1' },
    });

    // User row anonymized, never deleted (authored content survives)
    const update = prisma.user.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'user-1' });
    expect(update.data.firstName).toBe('Deleted');
    expect(update.data.clerkId).toBe('deleted_user-1');
    expect(update.data.passwordHash).toBeNull();
    expect(update.data.mobile).toBeNull();
    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'user-1', accountStatus: 'pending_deletion' }),
        data: { accountStatus: 'deleted' },
      }),
    );
    expect(update.data.primaryEmail).toBeNull();
    expect(update.data.username).toBeNull();
    expect(update.data.avatarUrl).toBeNull();

    expect(dispatcher.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ type: 'user.deleted', entity_id: 'user-1', actor_id: null }),
    );
  });

  it('purge is idempotent — a terminal row is not purged twice', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.purgeAccount('user-1')).resolves.toEqual({ purged: false });
    expect(prisma.identity.deleteMany).not.toHaveBeenCalled();
  });

  it('does not remove private rows when the 30-day grace period has not elapsed', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.purgeAccount('user-1')).resolves.toEqual({ purged: false });
    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ deletedAt: { lte: expect.any(Date) } }),
      }),
    );
    expect(prisma.identity.deleteMany).not.toHaveBeenCalled();
  });
});

describe('IdentityService — durable sessions', () => {
  let service: IdentityService;
  let prisma: MockPrismaService;
  let emitter: { disconnectUser: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    emitter = { disconnectUser: jest.fn().mockResolvedValue(1) };
    prisma.user.findUnique.mockResolvedValue({ id: 'owner-1' });
    service = new IdentityService(prisma as any, { emit: jest.fn() } as any, emitter as any);
  });

  it('lists only active sessions for the current account', async () => {
    const createdAt = new Date('2026-10-04T10:00:00Z');
    const expiresAt = new Date('2026-11-03T10:00:00Z');
    prisma.userSession.findMany.mockResolvedValue([{ id: 'session-1', createdAt, expiresAt }]);
    expect(await service.listSessions('email_owner@example.com')).toEqual({
      sessions: [
        {
          id: 'session-1',
          status: 'active',
          createdAt: createdAt.getTime(),
          lastActiveAt: null,
          expireAt: expiresAt.getTime(),
        },
      ],
    });
    expect(prisma.userSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'owner-1', revokedAt: null }),
      }),
    );
  });

  it('revokes only an owned active session and rejects an absent one', async () => {
    prisma.userSession.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    expect(await service.revokeSession('session-1', 'email_owner@example.com')).toEqual({
      revoked: true,
    });
    expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'session-1', userId: 'owner-1', revokedAt: null },
      }),
    );
    await expect(service.revokeSession('session-1', 'email_owner@example.com')).rejects.toThrow(
      'Session not found',
    );
  });

  it('drops the revoked sessions live sockets, and only on success', async () => {
    prisma.userSession.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await service.revokeSession('session-1', 'email_owner@example.com');
    expect(emitter.disconnectUser).toHaveBeenCalledWith('owner-1', 'session-1');

    emitter.disconnectUser.mockClear();
    await expect(service.revokeSession('session-2', 'email_owner@example.com')).rejects.toThrow();
    expect(emitter.disconnectUser).not.toHaveBeenCalled();
  });

  it('still revokes when the socket layer fails', async () => {
    prisma.userSession.updateMany.mockResolvedValue({ count: 1 });
    emitter.disconnectUser.mockRejectedValue(new Error('redis down'));
    await expect(service.revokeSession('session-1', 'email_owner@example.com')).resolves.toEqual({
      revoked: true,
    });
  });
});
