import {
  WebSocketGateway,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Logger, Inject, OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { SessionTokenService } from '../../lib/auth/session-token.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { isInfrastructureError } from '../../lib/db/infrastructure-error';
import { HatchConfigService } from '../../lib/config/config.service';
import { CACHE_REDIS } from '../../lib/redis/redis.provider';
import { MetricsService } from '../../lib/metrics/metrics.service';
import { SlidingWindowRateLimiter } from '../../lib/redis/rate-limiter';
import { socketIoCorsOptions } from '../../lib/http/cors';
import { MessagingService, MessageFlowService } from '../messaging';
import { sendMessageSchema } from '../messaging/schemas/message.schema';
import { RealtimeEmitter } from './realtime-emitter.service';

/**
 * Strongly-typed data we attach to every authenticated socket. Keyed by the
 * *internal* user id (mirrors SessionAuthGuard) so rooms/presence share the key
 * space every other subsystem uses.
 */
export interface RealtimeSocketData {
  userId: string;
  authSubject: string;
  /** Session the handshake token belongs to — lets logout/revoke drop this socket. */
  sessionId?: string;
}

type AuthedSocket = Socket<any, any, any, RealtimeSocketData>;

const PRESENCE_TTL_SECONDS = 60;

/**
 * WebSocket Gateway for real-time features (arch §4.4).
 *
 * Handshake resolves the Clerk token to the internal user id and rejects
 * users that are missing, suspended/pending-deletion, or not onboarded — the
 * same gate the HTTP OnboardingGuard applies. All rooms and presence keys use
 * `user:{internalUserId}` / `presence:{internalUserId}`.
 *
 * A Socket.IO Redis adapter on the cache Redis makes every `server.to(room)`
 * emit reach sockets on *all* API nodes, not just the local process.
 *
 * Origins follow the same CORS_ORIGINS policy as HTTP (lib/http/cors.ts): a
 * non-allowlisted Origin is refused at the handshake on both the polling and
 * websocket transports. The mobile app's React Native WebSocket sends the API's
 * own origin, so that origin must be allowlisted; requests with no Origin at
 * all (server-side clients) are accepted.
 */
@WebSocketGateway(socketIoCorsOptions())
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnApplicationShutdown
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  /** Dedicated adapter connections (sub enters subscriber mode — cannot share CACHE_REDIS). */
  private adapterPub?: Redis;
  private adapterSub?: Redis;

  constructor(
    private sessionTokens: SessionTokenService,
    private prisma: PrismaService,
    private config: HatchConfigService,
    private emitter: RealtimeEmitter,
    private messaging: MessagingService,
    private flow: MessageFlowService,
    private rateLimiter: SlidingWindowRateLimiter,
    private metrics: MetricsService,
    @Inject(CACHE_REDIS) private redis: Redis,
  ) {}

  afterInit(server: Server) {
    // Two dedicated connections for the Socket.IO Redis adapter. The sub
    // connection enters subscriber mode, so it cannot be the shared CACHE_REDIS.
    const url = this.config.get('REDIS_CACHE_URL');
    this.adapterPub = new Redis(url, { maxRetriesPerRequest: null });
    this.adapterSub = this.adapterPub.duplicate();
    server.adapter(createAdapter(this.adapterPub, this.adapterSub));
    // Hand the adapter-backed server to the emitter so messaging + workers
    // emit cross-node through the barrel, never touching the raw Server.
    this.emitter.registerServer(server);
    this.logger.log('Socket.IO Redis adapter attached to cache Redis');
  }

  /**
   * Throttled write of users.last_active_at (at most once / 5min per user via a
   * Redis SET NX EX guard) so a 60s heartbeat doesn't hammer Postgres.
   */
  private async touchLastActive(userId: string) {
    const guard = await this.redis.set(`lastactive:guard:${userId}`, '1', 'EX', 300, 'NX');
    if (guard === 'OK') {
      await this.prisma.user
        .update({ where: { id: userId }, data: { lastActiveAt: new Date() } })
        .catch(() => undefined);
    }
  }

  async handleConnection(client: AuthedSocket) {
    try {
      const token = client.handshake.auth?.token;
      if (!token) {
        this.logger.warn('Connection rejected: no token provided');
        client.disconnect(true);
        return;
      }

      // 1. Verify the Clerk session token.
      const { sub: authSubject, sessionId } = await this.sessionTokens.verifySessionToken(token);

      // 2. Resolve to the internal user and apply the gated-surface rules.
      const user = await this.prisma.user.findUnique({
        where: { authSubject: authSubject },
        select: { id: true, accountStatus: true, isOnboardingComplete: true },
      });

      if (!user) {
        this.logger.warn(`Connection rejected: no user for authSubject=${authSubject} (webhook race)`);
        client.disconnect(true);
        return;
      }
      if (['pending_deletion', 'suspended', 'deleted'].includes(user.accountStatus)) {
        this.logger.warn(`Connection rejected: account status ${user.accountStatus}`);
        client.disconnect(true);
        return;
      }
      if (!user.isOnboardingComplete) {
        this.logger.warn(`Connection rejected: user ${user.id} has not completed onboarding`);
        client.disconnect(true);
        return;
      }

      // 3. Store typed identity, join the per-user room, register presence.
      client.data.userId = user.id;
      client.data.authSubject = authSubject;
      client.data.sessionId = sessionId;
      client.join(`user:${user.id}`);
      await this.redis.set(`presence:${user.id}`, 'online', 'EX', PRESENCE_TTL_SECONDS);
      // Stage 10: authed-connection gauge (decremented in handleDisconnect,
      // which only counts sockets that reached this point — userId is set).
      this.metrics.wsConnections.inc();

      this.logger.log(`Client connected: ${client.id} (user: ${user.id})`);
    } catch (error) {
      if (isInfrastructureError(error)) {
        // Not the client's fault — a dependency (database) is unreachable. Say so,
        // so the client retries with backoff instead of treating its session as
        // invalid, and so the log does not blame the token.
        this.logger.warn(`Connection rejected: dependency unavailable (${(error as Error).name})`);
        client.emit('ERROR', { code: 'service_unavailable' });
        client.disconnect(true);
        return;
      }
      this.logger.warn(`Connection rejected: invalid token (${(error as Error).message})`);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: AuthedSocket) {
    const userId = client.data?.userId;
    if (!userId) return;

    this.metrics.wsConnections.dec();
    this.logger.log(`Client disconnected: ${client.id} (user: ${userId})`);

    // Only clear presence when this was the user's last socket on this node.
    const room = this.server.sockets.adapter.rooms.get(`user:${userId}`);
    const remaining = room ? room.size : 0;
    if (remaining === 0) {
      await this.redis.del(`presence:${userId}`);
      this.logger.debug(`Removed presence for user ${userId} (last socket disconnected)`);
    }
  }

  @SubscribeMessage('ping')
  async handlePing(@ConnectedSocket() client: AuthedSocket) {
    const userId = client.data?.userId;
    if (userId) {
      await this.redis.set(`presence:${userId}`, 'online', 'EX', PRESENCE_TTL_SECONDS);
      await this.touchLastActive(userId);
    }
    return { event: 'pong', data: { timestamp: new Date().toISOString() } };
  }

  // ---- WS3.1: conversation rooms (ephemeral typing fan-out) -------------

  @SubscribeMessage('CONVERSATION_OPEN')
  async handleConversationOpen(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string },
  ) {
    const userId = client.data?.userId;
    if (!userId || !data?.conversationId) return { event: 'ERROR', data: { code: 'bad_request' } };
    try {
      await this.messaging.resolveAccess(data.conversationId, userId);
      client.join(`conversation:${data.conversationId}`);
      return { event: 'CONVERSATION_OPENED', data: { conversationId: data.conversationId } };
    } catch {
      return { event: 'ERROR', data: { code: 'forbidden' } };
    }
  }

  @SubscribeMessage('CONVERSATION_CLOSE')
  handleConversationClose(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string },
  ) {
    if (data?.conversationId) client.leave(`conversation:${data.conversationId}`);
    return { event: 'CONVERSATION_CLOSED', data: { conversationId: data?.conversationId } };
  }

  @SubscribeMessage('NEW_MESSAGE_SUBMIT')
  async handleNewMessage(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string } & Record<string, unknown>,
  ) {
    const userId = client.data?.userId;
    if (!userId) return { event: 'ERROR', data: { code: 'unauthenticated' } };
    if (!data?.conversationId) return { event: 'ERROR', data: { code: 'bad_request' } };

    // WS-side rate check (same key/class as the REST @RateLimit('messaging')).
    const rl = await this.rateLimiter.check(`ratelimit:messaging:${userId}`, 30, 60_000);
    if (!rl.allowed) {
      client.emit('ERROR', { code: 'slow_down', message: 'You are sending messages too fast' });
      return { event: 'ERROR', data: { code: 'slow_down' } };
    }

    const parsed = sendMessageSchema.safeParse(data);
    if (!parsed.success) {
      return { event: 'ERROR', data: { code: 'invalid_message', issues: parsed.error.issues } };
    }

    try {
      const { message } = await this.flow.sendMessage(userId, data.conversationId, parsed.data);
      // Ack frame to the sender (client reconciles its optimistic message by nonce).
      return {
        event: 'MESSAGE_ACK',
        data: {
          clientGeneratedNonce: parsed.data.clientGeneratedNonce,
          messageId: message.id,
          createdAt: message.createdAt,
        },
      };
    } catch (err) {
      return { event: 'ERROR', data: { code: 'send_failed', message: (err as Error).message } };
    }
  }

  @SubscribeMessage('MESSAGES_DELIVERED')
  async handleDelivered(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string; lastMessageId?: string },
  ) {
    const userId = client.data?.userId;
    if (userId && data?.conversationId && data?.lastMessageId) {
      await this.flow
        .advanceDelivered(userId, data.conversationId, data.lastMessageId)
        .catch(() => undefined);
    }
  }

  @SubscribeMessage('TYPING_START')
  async handleTypingStart(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string },
  ) {
    await this.emitTyping(client, data?.conversationId, true);
  }

  @SubscribeMessage('TYPING_STOP')
  async handleTypingStop(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() data: { conversationId?: string },
  ) {
    await this.emitTyping(client, data?.conversationId, false);
  }

  private async emitTyping(
    client: AuthedSocket,
    conversationId: string | undefined,
    isTyping: boolean,
  ) {
    const userId = client.data?.userId;
    if (!userId || !conversationId) return;

    // Membership check, cached 60s to keep typing cheap.
    const cacheKey = `member:cache:${conversationId}:${userId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached !== 'ok') {
      try {
        await this.messaging.resolveAccess(conversationId, userId);
        await this.redis.set(cacheKey, 'ok', 'EX', 60);
      } catch {
        return;
      }
    }

    // Throttle: at most 1 typing frame / 2s per sender per conversation.
    if (isTyping) {
      const ok = await this.redis.set(
        `typing:throttle:${userId}:${conversationId}`,
        '1',
        'EX',
        2,
        'NX',
      );
      if (ok !== 'OK') return;
    }

    this.emitter.emitToConversation(
      conversationId,
      'TYPING',
      { conversationId, userId, isTyping },
      userId,
    );
  }

  /**
   * Quit the dedicated adapter connections on shutdown. This must run in
   * `onApplicationShutdown` (not `onModuleDestroy`): Nest disposes the
   * SocketModule — which calls the Redis adapter's `close()` → `punsubscribe`
   * on the sub connection — *after* module-destroy hooks. Quitting here, after
   * that dispose, keeps those connections alive for socket.io's own teardown
   * and avoids a "Connection is closed" throw during graceful shutdown.
   */
  async onApplicationShutdown() {
    await this.adapterPub?.quit().catch(() => undefined);
    await this.adapterSub?.quit().catch(() => undefined);
  }
}
