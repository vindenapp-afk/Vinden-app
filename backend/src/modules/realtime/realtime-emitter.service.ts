import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Server } from 'socket.io';
import Redis from 'ioredis';
import { CACHE_REDIS } from '../../lib/redis/redis.provider';

/**
 * The single injectable that owns all outbound WS emits (WS3.2). Exported
 * through the realtime barrel so MessagingModule and the workers emit through
 * it and never touch the raw Socket.IO `Server`.
 *
 * The gateway registers its `Server` here in `afterInit`; because the Socket.IO
 * Redis adapter is attached, every `server.to(room).emit(...)` reaches sockets
 * on all API nodes, not just the local process.
 */
@Injectable()
export class RealtimeEmitter implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeEmitter.name);
  private server?: Server;

  constructor(@Inject(CACHE_REDIS) private redis: Redis) {}

  /** Called once by the gateway's afterInit. */
  registerServer(server: Server) {
    this.server = server;
  }

  onModuleDestroy() {
    // Workers may finish durable notifications after the gateway starts closing.
    // Reconnect/history provides backfill; never publish through a closed adapter.
    this.server = undefined;
  }

  private roomEmit(room: string, event: string, payload: unknown) {
    if (!this.server) {
      // Gateway not initialized yet (e.g. worker-only boot in a test). Emitting
      // is best-effort delivery; persistence + sync backfill are the source of truth.
      this.logger.debug(`No server registered; dropping ${event} to ${room}`);
      return;
    }
    this.server.to(room).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.roomEmit(`user:${userId}`, event, payload);
  }

  emitToUsers(userIds: string[], event: string, payload: unknown) {
    for (const userId of userIds) {
      this.emitToUser(userId, event, payload);
    }
  }

  /** Ephemeral fan-out to an open conversation (typing). Optionally exclude the sender. */
  emitToConversation(
    conversationId: string,
    event: string,
    payload: unknown,
    exceptUserId?: string,
  ) {
    if (!this.server) return;
    let channel = this.server.to(`conversation:${conversationId}`);
    if (exceptUserId) {
      channel = channel.except(`user:${exceptUserId}`);
    }
    channel.emit(event, payload);
  }

  /** presence:{userId} EXISTS — a user is online if any socket on any node holds presence. */
  async isOnline(userId: string): Promise<boolean> {
    const exists = await this.redis.exists(`presence:${userId}`);
    return exists === 1;
  }
}
