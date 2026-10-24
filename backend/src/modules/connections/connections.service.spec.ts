import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConnectionsService } from './connections.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

describe('ConnectionsService', () => {
  let service: ConnectionsService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new ConnectionsService(prisma as any, dispatcher as any);
  });

  describe('requestConnection', () => {
    it('throws ConflictException when connecting to yourself', async () => {
      await expect(
        service.requestConnection('user-1', { targetUserId: 'user-1' } as any),
      ).rejects.toThrow(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('throws ConflictException when a connection already exists in either direction', async () => {
      prisma.$queryRaw.mockResolvedValue([{ state: 'accepted' }]);

      await expect(
        service.requestConnection('user-1', { targetUserId: 'user-2' } as any),
      ).rejects.toThrow(ConflictException);
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('creates a pending connection and emits connection.requested', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.userConnection.create.mockResolvedValue({
        id: 'conn-1',
        userId: 'user-1',
        connectionId: 'user-2',
        state: 'pending',
        requestedBy: 'user-1',
      });

      const result = await service.requestConnection('user-1', { targetUserId: 'user-2' } as any);

      expect(prisma.userConnection.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          connectionId: 'user-2',
          state: 'pending',
          requestedBy: 'user-1',
        }),
      });
      expect(result.id).toBe('conn-1');
      expect(dispatcher.emit).toHaveBeenCalledTimes(1);
      const event = dispatcher.emit.mock.calls[0][0];
      expect(event.type).toBe('connection.requested');
      expect(event.entity_id).toBe('conn-1');
      expect(event.actor_id).toBe('user-1');
      expect(event.payload).toEqual({ targetUserId: 'user-2' });
    });

    it('translates a P2002 error from the transaction into ConflictException', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.userConnection.create.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.requestConnection('user-1', { targetUserId: 'user-2' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('translates a chk_no_self_connect violation into ConflictException', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.userConnection.create.mockRejectedValue(
        new Error('violates check constraint "chk_no_self_connect"'),
      );

      await expect(
        service.requestConnection('user-1', { targetUserId: 'user-2' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('rethrows unrelated errors from the transaction', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      const dbError = new Error('connection lost');
      prisma.userConnection.create.mockRejectedValue(dbError);

      await expect(
        service.requestConnection('user-1', { targetUserId: 'user-2' } as any),
      ).rejects.toThrow(dbError);
    });
  });

  describe('updateConnection', () => {
    it('throws NotFoundException when the connection does not exist', async () => {
      prisma.userConnection.findUnique.mockResolvedValue(null);

      await expect(
        service.updateConnection('user-1', 'conn-1', { action: 'accept' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    describe('accept', () => {
      it('throws BadRequestException when the connection is not pending', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'accepted',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });

        await expect(
          service.updateConnection('user-2', 'conn-1', { action: 'accept' } as any),
        ).rejects.toThrow(BadRequestException);
      });

      it('throws ForbiddenException when the requester tries to accept their own request', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });

        await expect(
          service.updateConnection('user-1', 'conn-1', { action: 'accept' } as any),
        ).rejects.toThrow(ForbiddenException);
      });

      it('throws ForbiddenException when the caller is not part of the connection', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });

        await expect(
          service.updateConnection('stranger', 'conn-1', { action: 'accept' } as any),
        ).rejects.toThrow(ForbiddenException);
      });

      it('accepts the request, increments both connectionCounts, and emits connection.accepted', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });
        prisma.userConnection.updateMany.mockResolvedValue({ count: 1 });
        prisma.user.updateMany.mockResolvedValue({ count: 2 });

        const result = await service.updateConnection('user-2', 'conn-1', {
          action: 'accept',
        } as any);

        expect(prisma.userConnection.updateMany).toHaveBeenCalledWith({
          where: { id: 'conn-1', state: 'pending' },
          data: { state: 'accepted' },
        });
        expect(prisma.user.updateMany).toHaveBeenCalledWith({
          where: { id: { in: ['user-1', 'user-2'] } },
          data: { connectionCount: { increment: 1 } },
        });
        expect(result).toEqual({ success: true, state: 'accepted' });
        const event = dispatcher.emit.mock.calls[0][0];
        expect(event.type).toBe('connection.accepted');
        expect(event.payload).toEqual({ targetUserId: 'user-1' });
      });

      it('conflicts without counting or notifying when the request stopped being pending meanwhile (double tap, racing decline)', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });
        prisma.userConnection.updateMany.mockResolvedValue({ count: 0 });

        await expect(
          service.updateConnection('user-2', 'conn-1', { action: 'accept' } as any),
        ).rejects.toThrow(ConflictException);
        expect(prisma.user.updateMany).not.toHaveBeenCalled();
        expect(dispatcher.emit).not.toHaveBeenCalled();
      });
    });

    describe('withdraw', () => {
      it('throws ForbiddenException when someone other than the requester withdraws', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });

        await expect(
          service.updateConnection('user-2', 'conn-1', { action: 'withdraw' } as any),
        ).rejects.toThrow(ForbiddenException);
      });

      it('allows the requester to withdraw, deleting the row', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });
        prisma.userConnection.deleteMany.mockResolvedValue({ count: 1 });

        const result = await service.updateConnection('user-1', 'conn-1', {
          action: 'withdraw',
        } as any);

        expect(prisma.userConnection.deleteMany).toHaveBeenCalledWith({
          where: { id: 'conn-1', state: 'pending' },
        });
        expect(result).toEqual({ success: true, state: 'removed' });
      });
    });

    describe('third-party and non-pending guards', () => {
      const pending = {
        id: 'conn-1',
        state: 'pending',
        userId: 'user-1',
        connectionId: 'user-2',
        requestedBy: 'user-1',
      };

      it.each(['decline', 'withdraw', 'accept'] as const)(
        'rejects a non-party attempting %s and deletes nothing',
        async (action) => {
          prisma.userConnection.findUnique.mockResolvedValue(pending);

          await expect(
            service.updateConnection('stranger', 'conn-1', { action } as any),
          ).rejects.toThrow(ForbiddenException);
          expect(prisma.userConnection.deleteMany).not.toHaveBeenCalled();
        },
      );

      it.each(['decline', 'withdraw'] as const)(
        'refuses to %s an already-accepted connection (use DELETE so counts stay correct)',
        async (action) => {
          prisma.userConnection.findUnique.mockResolvedValue({
            ...pending,
            state: 'accepted',
          });

          await expect(
            service.updateConnection(action === 'withdraw' ? 'user-1' : 'user-2', 'conn-1', {
              action,
            } as any),
          ).rejects.toThrow(BadRequestException);
          expect(prisma.userConnection.deleteMany).not.toHaveBeenCalled();
        },
      );
    });

    describe('decline', () => {
      it('throws ForbiddenException when the requester tries to decline their own request', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });

        await expect(
          service.updateConnection('user-1', 'conn-1', { action: 'decline' } as any),
        ).rejects.toThrow(ForbiddenException);
      });

      it('allows the recipient to decline, deleting the row', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });
        prisma.userConnection.deleteMany.mockResolvedValue({ count: 1 });

        const result = await service.updateConnection('user-2', 'conn-1', {
          action: 'decline',
        } as any);

        expect(prisma.userConnection.deleteMany).toHaveBeenCalledWith({
          where: { id: 'conn-1', state: 'pending' },
        });
        expect(result).toEqual({ success: true, state: 'removed' });
      });

      it('conflicts when the request was accepted before the decline landed', async () => {
        prisma.userConnection.findUnique.mockResolvedValue({
          id: 'conn-1',
          state: 'pending',
          userId: 'user-1',
          connectionId: 'user-2',
          requestedBy: 'user-1',
        });
        prisma.userConnection.deleteMany.mockResolvedValue({ count: 0 });

        await expect(
          service.updateConnection('user-2', 'conn-1', { action: 'decline' } as any),
        ).rejects.toThrow(ConflictException);
      });
    });
  });

  describe('removeConnection', () => {
    it('throws NotFoundException when the connection does not exist', async () => {
      prisma.userConnection.findUnique.mockResolvedValue(null);

      await expect(service.removeConnection('user-1', 'conn-1')).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when the connection is blocked', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'blocked',
        userId: 'user-1',
        connectionId: 'user-2',
      });

      await expect(service.removeConnection('user-1', 'conn-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws ForbiddenException when the caller is not part of the connection', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'accepted',
        userId: 'user-1',
        connectionId: 'user-2',
      });

      await expect(service.removeConnection('stranger', 'conn-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('removes an accepted connection, decrements both counts, and emits connection.removed', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'accepted',
        userId: 'user-1',
        connectionId: 'user-2',
      });
      prisma.userConnection.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.updateMany.mockResolvedValue({ count: 2 });

      const result = await service.removeConnection('user-1', 'conn-1');

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['user-1', 'user-2'] } },
        data: { connectionCount: { decrement: 1 } },
      });
      expect(result).toEqual({ success: true });
      const event = dispatcher.emit.mock.calls[0][0];
      expect(event.type).toBe('connection.removed');
      expect(event.payload).toEqual({ targetUserId: 'user-2' });
    });

    it('resolves targetUserId as the other party regardless of caller position', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'accepted',
        userId: 'user-1',
        connectionId: 'user-2',
      });
      prisma.userConnection.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.updateMany.mockResolvedValue({ count: 2 });

      await service.removeConnection('user-2', 'conn-1');

      const event = dispatcher.emit.mock.calls[0][0];
      expect(event.payload).toEqual({ targetUserId: 'user-1' });
    });

    it('deletes a pending request without touching the counts (they were never incremented)', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'pending',
        userId: 'user-1',
        connectionId: 'user-2',
      });
      prisma.userConnection.deleteMany.mockResolvedValue({ count: 1 });

      await service.removeConnection('user-1', 'conn-1');

      expect(prisma.userConnection.deleteMany).toHaveBeenCalledWith({
        where: { id: 'conn-1', state: 'pending' },
      });
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('conflicts without decrementing when the row changed or was already removed', async () => {
      prisma.userConnection.findUnique.mockResolvedValue({
        id: 'conn-1',
        state: 'accepted',
        userId: 'user-1',
        connectionId: 'user-2',
      });
      prisma.userConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.removeConnection('user-1', 'conn-1')).rejects.toThrow(ConflictException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });
  });

  describe('blockUser', () => {
    it('throws ConflictException when blocking yourself', async () => {
      await expect(service.blockUser('user-1', 'user-1')).rejects.toThrow(ConflictException);
    });

    it('decrements both counts and updates the row when blocking an accepted connection', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'conn-1', state: 'accepted', userId: 'user-1', connectionId: 'user-2' },
      ]);
      prisma.user.updateMany.mockResolvedValue({ count: 2 });
      prisma.userConnection.update.mockResolvedValue({});

      const result = await service.blockUser('user-1', 'user-2');

      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['user-1', 'user-2'] } },
        data: { connectionCount: { decrement: 1 } },
      });
      expect(prisma.userConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: { state: 'blocked', requestedBy: 'user-1' },
      });
      expect(result).toEqual({ success: true, state: 'blocked' });
    });

    it('skips the count decrement when blocking a non-accepted pair', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'conn-1', state: 'pending', userId: 'user-1', connectionId: 'user-2' },
      ]);
      prisma.userConnection.update.mockResolvedValue({});

      await service.blockUser('user-1', 'user-2');

      expect(prisma.user.updateMany).not.toHaveBeenCalled();
      expect(prisma.userConnection.update).toHaveBeenCalledWith({
        where: { id: 'conn-1' },
        data: { state: 'blocked', requestedBy: 'user-1' },
      });
    });

    it('creates a new blocked row when no pair exists yet', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.userConnection.create.mockResolvedValue({});

      await service.blockUser('user-1', 'user-2');

      expect(prisma.userConnection.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-1',
          connectionId: 'user-2',
          state: 'blocked',
          requestedBy: 'user-1',
        }),
      });
    });

    it('emits user.blocked in all cases', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.userConnection.create.mockResolvedValue({});

      await service.blockUser('user-1', 'user-2');

      const event = dispatcher.emit.mock.calls[0][0];
      expect(event.type).toBe('user.blocked');
      expect(event.entity_id).toBe('user-2');
      expect(event.actor_id).toBe('user-1');
    });
  });

  describe('unblockUser', () => {
    it('throws NotFoundException when there is no pair at all', async () => {
      prisma.$queryRaw.mockResolvedValue([]);

      await expect(service.unblockUser('user-1', 'user-2')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when the pair exists but is not blocked', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'conn-1', state: 'accepted', requestedBy: 'user-1' },
      ]);

      await expect(service.unblockUser('user-1', 'user-2')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when blocked by the other party, not the caller', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'conn-1', state: 'blocked', requestedBy: 'user-2' },
      ]);

      await expect(service.unblockUser('user-1', 'user-2')).rejects.toThrow(NotFoundException);
    });

    it('deletes the block row when the caller created it', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'conn-1', state: 'blocked', requestedBy: 'user-1' },
      ]);
      prisma.userConnection.delete.mockResolvedValue({});

      const result = await service.unblockUser('user-1', 'user-2');

      expect(prisma.userConnection.delete).toHaveBeenCalledWith({ where: { id: 'conn-1' } });
      expect(result).toEqual({ success: true });
    });
  });

  describe('listConnections', () => {
    beforeEach(() => {
      // Rows are hydrated with their counterpart user; default to "no users found"
      // so the shape assertions below don't depend on a fixture.
      prisma.user.findMany.mockResolvedValue([]);
    });

    it('excludes blocked connections by default', async () => {
      prisma.userConnection.findMany.mockResolvedValue([]);

      await service.listConnections('user-1', {} as any);

      const where = prisma.userConnection.findMany.mock.calls[0][0].where;
      expect(where.state).toEqual({ not: 'blocked' });
      expect(where.requestedBy).toBeUndefined();
    });

    it('scopes blocked-state queries to connections the caller initiated', async () => {
      prisma.userConnection.findMany.mockResolvedValue([]);

      await service.listConnections('user-1', { state: 'blocked' } as any);

      const where = prisma.userConnection.findMany.mock.calls[0][0].where;
      expect(where.requestedBy).toBe('user-1');
      expect(where.state).toBe('blocked');
    });

    it('filters by an explicit non-blocked state without a requestedBy scope', async () => {
      prisma.userConnection.findMany.mockResolvedValue([]);

      await service.listConnections('user-1', { state: 'accepted' } as any);

      const where = prisma.userConnection.findMany.mock.calls[0][0].where;
      expect(where.state).toBe('accepted');
      expect(where.requestedBy).toBeUndefined();
    });

    it('returns no nextCursor when results fit within a page', async () => {
      prisma.userConnection.findMany.mockResolvedValue([{ id: 'c1' }]);

      const result = await service.listConnections('user-1', {} as any);

      expect(result.nextCursor).toBeUndefined();
      expect(result.connections).toHaveLength(1);
    });

    it('pops the extra row and sets nextCursor when results overflow a page', async () => {
      const items = Array.from({ length: 21 }, (_, i) => ({ id: `c${i}` }));
      prisma.userConnection.findMany.mockResolvedValue(items);

      const result = await service.listConnections('user-1', {} as any);

      expect(result.connections).toHaveLength(20);
      expect(result.nextCursor).toBe('c20');
    });

    it('hydrates the counterpart user and labels the request direction', async () => {
      prisma.userConnection.findMany.mockResolvedValue([
        { id: 'c1', userId: 'user-2', connectionId: 'user-1', state: 'pending', requestedBy: 'user-2' },
        { id: 'c2', userId: 'user-1', connectionId: 'user-3', state: 'pending', requestedBy: 'user-1' },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'user-2', username: 'jane', firstName: 'Jane', lastName: null, avatarUrl: null, headline: null, isVerified: false },
      ]);

      const result = await service.listConnections('user-1', {} as any);

      // Only the other side of each pair is looked up — never the viewer.
      expect(prisma.user.findMany.mock.calls[0][0].where.id.in.sort()).toEqual(['user-2', 'user-3']);
      expect(result.connections[0]).toMatchObject({
        id: 'c1',
        direction: 'incoming',
        user: { username: 'jane' },
      });
      expect(result.connections[1]).toMatchObject({ id: 'c2', direction: 'outgoing', user: null });
    });
  });
});
