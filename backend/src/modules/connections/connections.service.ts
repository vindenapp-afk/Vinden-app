import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import {
  CreateConnectionDto,
  UpdateConnectionDto,
  ListConnectionsDto,
} from './schemas/connection.schema';

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  /**
   * True if either user has blocked the other (in either direction). Exported
   * through the module barrel for MessagingModule to gate DM start/send/forward
   * (Stage 4 boundary rule — no foreign JOINs from messaging into connections).
   */
  async isBlockedPair(a: string, b: string): Promise<boolean> {
    if (a === b) return false;
    const pair = await this.getPair(a, b);
    return pair?.state === 'blocked';
  }

  /**
   * Stage 8 (WS4.1) — of a candidate set, which are accepted connections of the
   * viewer? One indexed query, no N+1. Used by the company People tab
   * (people-you-may-know) and mutual-connection previews.
   */
  async connectedIdsAmong(viewerId: string, candidateUserIds: string[]): Promise<Set<string>> {
    if (candidateUserIds.length === 0) return new Set();
    const rows = await this.prisma.userConnection.findMany({
      where: {
        state: 'accepted',
        OR: [
          { userId: viewerId, connectionId: { in: candidateUserIds } },
          { connectionId: viewerId, userId: { in: candidateUserIds } },
        ],
      },
      select: { userId: true, connectionId: true },
    });
    return new Set(rows.map((r) => (r.userId === viewerId ? r.connectionId : r.userId)));
  }

  /** Stage 8 — of a candidate set, which have a pending request with the viewer. */
  async pendingIdsAmong(viewerId: string, candidateUserIds: string[]): Promise<Set<string>> {
    if (candidateUserIds.length === 0) return new Set();
    const rows = await this.prisma.userConnection.findMany({
      where: {
        state: 'pending',
        OR: [
          { userId: viewerId, connectionId: { in: candidateUserIds } },
          { connectionId: viewerId, userId: { in: candidateUserIds } },
        ],
      },
      select: { userId: true, connectionId: true },
    });
    return new Set(rows.map((r) => (r.userId === viewerId ? r.connectionId : r.userId)));
  }

  private async getPair(userId: string, targetId: string) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT id, user_id AS "userId", connection_id AS "connectionId",
             state, requested_by AS "requestedBy",
             created_at AS "createdAt", updated_at AS "updatedAt"
      FROM user_connections
      WHERE (user_id = ${userId}::uuid AND connection_id = ${targetId}::uuid)
         OR (user_id = ${targetId}::uuid AND connection_id = ${userId}::uuid)
      LIMIT 1;
    `;
    return rows.length > 0 ? rows[0] : null;
  }

  async requestConnection(userId: string, data: CreateConnectionDto) {
    if (userId === data.targetUserId) {
      throw new ConflictException('Cannot connect to yourself');
    }

    try {
      const conn = await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<any[]>`
          SELECT state FROM user_connections
          WHERE (user_id = ${userId}::uuid AND connection_id = ${data.targetUserId}::uuid)
             OR (user_id = ${data.targetUserId}::uuid AND connection_id = ${userId}::uuid)
          LIMIT 1;
        `;
          if (rows.length > 0) {
            throw new ConflictException(`Connection already exists in state: ${rows[0].state}`);
          }

          const connectionId = generateId();
          return await tx.userConnection.create({
            data: {
              id: connectionId,
              userId: userId,
              connectionId: data.targetUserId,
              state: 'pending',
              requestedBy: userId,
            },
          });
        },
        { isolationLevel: 'Serializable' },
      );

      const event = createDomainEvent('connection.requested', 'UserConnection', conn.id, userId, {
        targetUserId: data.targetUserId,
      });
      await this.dispatcher.emit(event);

      return conn;
    } catch (err: any) {
      if (err instanceof ConflictException) throw err;
      if (
        err.code === 'P2002' ||
        err.message?.includes('chk_no_self_connect') ||
        err.code === 'P2034'
      ) {
        throw new ConflictException('Connection request invalid or already exists');
      }
      throw err;
    }
  }

  async updateConnection(userId: string, id: string, data: UpdateConnectionDto) {
    const conn = await this.prisma.userConnection.findUnique({ where: { id } });
    if (!conn) throw new NotFoundException('Connection not found');
    // Only the two parties may act on a connection — never an arbitrary caller who
    // learned its id (decline/withdraw previously skipped this check entirely).
    if (conn.userId !== userId && conn.connectionId !== userId) {
      throw new ForbiddenException('Not authorized');
    }

    if (data.action === 'accept') {
      if (conn.state !== 'pending') {
        throw new BadRequestException('Connection is not in pending state');
      }
      if (conn.requestedBy === userId) {
        throw new ForbiddenException('Cannot accept your own request');
      }

      // Conditional write: only a row that is still pending flips, so a double
      // tap, a second device, or a racing decline/withdraw cannot count the
      // connection twice or accept a request that was just deleted.
      const accepted = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.userConnection.updateMany({
          where: { id, state: 'pending' },
          data: { state: 'accepted' },
        });
        if (count === 0) return false;

        // Increment denormalized counts
        await tx.user.updateMany({
          where: { id: { in: [conn.userId, conn.connectionId] } },
          data: { connectionCount: { increment: 1 } },
        });
        return true;
      });
      if (!accepted) {
        throw new ConflictException('This request was already answered or withdrawn');
      }

      const event = createDomainEvent('connection.accepted', 'UserConnection', id, userId, {
        targetUserId: conn.requestedBy,
      });
      await this.dispatcher.emit(event);
      return { success: true, state: 'accepted' };
    }

    if (data.action === 'decline' || data.action === 'withdraw') {
      // Accepted/blocked rows are removed via DELETE /connections/:id, which also
      // maintains the denormalized connectionCount.
      if (conn.state !== 'pending') {
        throw new BadRequestException('Connection is not in pending state');
      }
      if (data.action === 'withdraw' && conn.requestedBy !== userId) {
        throw new ForbiddenException('Only the requester can withdraw');
      }
      if (data.action === 'decline' && conn.requestedBy === userId) {
        throw new ForbiddenException('Requester cannot decline');
      }

      // Same guard as accept: never delete a row that was accepted meanwhile
      // (that would drop a connection without decrementing the counts).
      const { count } = await this.prisma.userConnection.deleteMany({
        where: { id, state: 'pending' },
      });
      if (count === 0) {
        throw new ConflictException('This request was already answered or withdrawn');
      }
      return { success: true, state: 'removed' };
    }
  }

  async removeConnection(userId: string, id: string) {
    const conn = await this.prisma.userConnection.findUnique({ where: { id } });
    if (!conn) throw new NotFoundException('Connection not found');
    if (conn.state === 'blocked')
      throw new BadRequestException('Cannot remove a blocked connection via this endpoint');
    if (conn.userId !== userId && conn.connectionId !== userId)
      throw new ForbiddenException('Not authorized');

    // Only an accepted connection was ever counted; deleting a pending request
    // here must not decrement. The state guard makes a concurrent accept or a
    // second delete a conflict instead of a miscount.
    const removed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.userConnection.deleteMany({ where: { id, state: conn.state } });
      if (count === 0) return false;
      if (conn.state === 'accepted') {
        await tx.user.updateMany({
          where: { id: { in: [conn.userId, conn.connectionId] } },
          data: { connectionCount: { decrement: 1 } },
        });
      }
      return true;
    });
    if (!removed) {
      throw new ConflictException('This connection changed; refresh and try again');
    }

    const targetUserId = conn.userId === userId ? conn.connectionId : conn.userId;
    const event = createDomainEvent('connection.removed', 'UserConnection', id, userId, {
      targetUserId,
    });
    await this.dispatcher.emit(event);

    return { success: true };
  }

  async blockUser(userId: string, targetId: string) {
    if (userId === targetId) throw new ConflictException('Cannot block yourself');

    const pair = await this.getPair(userId, targetId);
    await this.prisma.$transaction(async (tx) => {
      if (pair) {
        // If they were connected, decrement counts
        if (pair.state === 'accepted') {
          await tx.user.updateMany({
            where: { id: { in: [userId, targetId] } },
            data: { connectionCount: { decrement: 1 } },
          });
        }
        await tx.userConnection.update({
          where: { id: pair.id },
          data: { state: 'blocked', requestedBy: userId },
        });
      } else {
        await tx.userConnection.create({
          data: {
            id: generateId(),
            userId: userId,
            connectionId: targetId,
            state: 'blocked',
            requestedBy: userId,
          },
        });
      }
    });

    const event = createDomainEvent('user.blocked', 'User', targetId, userId, {});
    await this.dispatcher.emit(event);

    return { success: true, state: 'blocked' };
  }

  async unblockUser(userId: string, targetId: string) {
    const pair = await this.getPair(userId, targetId);
    if (!pair || pair.state !== 'blocked' || pair.requestedBy !== userId) {
      throw new NotFoundException('Block record not found or not created by you');
    }

    await this.prisma.userConnection.delete({ where: { id: pair.id } });
    return { success: true };
  }

  async listConnections(userId: string, query: ListConnectionsDto) {
    const take = 20;

    // Construct Prisma where clause. This user must be part of the connection.
    const where: any = {
      OR: [{ userId: userId }, { connectionId: userId }],
    };

    if (query.state) {
      if (query.state === 'blocked') {
        // Blocked party shouldn't see they were blocked
        where.requestedBy = userId;
      }
      where.state = query.state;
    } else {
      // By default, don't show blocked connections unless requested
      where.state = { not: 'blocked' };
    }

    const connections = await this.prisma.userConnection.findMany({
      where,
      take: take + 1,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      // id breaks createdAt ties so the id cursor never skips or repeats a row.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    let nextCursor: string | undefined = undefined;
    if (connections.length > take) {
      const nextItem = connections.pop();
      nextCursor = nextItem?.id;
    }

    // Hydrate the counterpart so the client can render a row (name, avatar, the
    // username to open their profile) without an N+1 lookup per connection, and
    // label the direction so incoming requests can be accepted and outgoing ones
    // withdrawn.
    const otherIds = [
      ...new Set(connections.map((c) => (c.userId === userId ? c.connectionId : c.userId))),
    ];
    const users = await this.prisma.user.findMany({
      where: { id: { in: otherIds }, deletedAt: null },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        headline: true,
        isVerified: true,
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));

    return {
      connections: connections.map((c) => {
        const otherId = c.userId === userId ? c.connectionId : c.userId;
        return {
          id: c.id,
          state: c.state,
          requestedBy: c.requestedBy,
          direction: c.requestedBy === userId ? ('outgoing' as const) : ('incoming' as const),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          user: byId.get(otherId) ?? null,
        };
      }),
      nextCursor,
    };
  }
}
