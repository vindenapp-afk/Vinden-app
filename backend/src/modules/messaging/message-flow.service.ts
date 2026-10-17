import {
  Injectable,
  Inject,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { Prisma, Message } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { DomainEvent } from '../../lib/domain';
import { generateId } from '../../lib/db/id.helper';
import { CACHE_REDIS } from '../../lib/redis/redis.provider';
import { QUEUES } from '../../lib/queue/queues';
import { LINK_PREVIEW_FETCH_JOB } from '../../lib/queue/job-names';
import { HatchConfigService } from '../../lib/config/config.service';
import { RealtimeEmitter } from '../../lib/realtime';
import { MessagingService } from './messaging.service';
import { SendMessageInput } from './schemas/message.schema';

const URL_RE = /https?:\/\/[^\s]+/i;

/** Redis Lua: HDEL a conversation field then recompute `total` atomically. */
const RESET_UNREAD_LUA = `
local key = KEYS[1]
redis.call('HDEL', key, ARGV[1])
local all = redis.call('HGETALL', key)
local total = 0
for i = 1, #all, 2 do
  if all[i] ~= 'total' then total = total + tonumber(all[i+1]) end
end
if total > 0 then
  redis.call('HSET', key, 'total', total)
else
  redis.call('HDEL', key, 'total')
end
return total
`;

@Injectable()
export class MessageFlowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly emitter: RealtimeEmitter,
    private readonly messaging: MessagingService,
    private readonly config: HatchConfigService,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.LINK_PREVIEW) private readonly linkPreviewQueue: Queue,
  ) {}

  private unreadKey(userId: string) {
    return `unread:msg:${userId}`;
  }

  // ---- WS5.1: send (one path, two transports) --------------------------

  async sendMessage(
    senderId: string,
    conversationId: string,
    input: SendMessageInput,
    opts: { forwardOfMessageId?: string } = {},
  ) {
    const ctx = await this.messaging.resolveSendContext(conversationId, senderId);

    // Validate reply target: same conversation, not deleted-for-everyone.
    if (input.replyToMessageId) {
      const target = await this.prisma.message.findUnique({
        where: { id: input.replyToMessageId },
        select: { conversationId: true, deletedScope: true },
      });
      if (!target || target.conversationId !== conversationId) {
        throw new BadRequestException('Reply target not found in this conversation');
      }
      if (target.deletedScope === 'everyone') {
        throw new BadRequestException('Cannot reply to a deleted message');
      }
    }

    // Validate attachment ownership/kind for media messages. Forwards copy an
    // already-validated attachment reference the forwarder need not own.
    const attachmentMediaId = 'attachmentMediaId' in input ? input.attachmentMediaId : undefined;
    if (attachmentMediaId && !opts.forwardOfMessageId) {
      const kind =
        input.contentType === 'image'
          ? 'chat_image'
          : input.contentType === 'audio'
            ? 'chat_audio'
            : 'chat_document';
      await this.assertOwnedReadyMedia(senderId, attachmentMediaId, kind);
    }

    const id = generateId();
    const contentBody = 'contentBody' in input ? (input.contentBody ?? null) : null;
    const location = input.contentType === 'location' ? input.location : undefined;
    const nonce = input.clientGeneratedNonce ?? null;

    let message: Message;
    let sentEvent!: DomainEvent;
    try {
      message = await this.prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            id,
            conversationId,
            senderId,
            contentType: input.contentType,
            contentBody,
            attachmentMediaId: attachmentMediaId ?? null,
            locationLat: location?.lat ?? null,
            locationLng: location?.lng ?? null,
            clientNonce: nonce,
            replyToMessageId: input.replyToMessageId ?? null,
            forwardOfMessageId: opts.forwardOfMessageId ?? null,
          },
        });
        await tx.conversation.update({
          where: { id: conversationId },
          data: { lastMessageId: id, lastMessageAt: created.createdAt },
        });
        sentEvent = createDomainEvent('message.sent', 'Message', id, senderId, {
          conversationId,
          conversationType: ctx.conversation.type,
          senderId,
          recipientIds: ctx.recipientUserIds,
          preview: this.previewOf(created),
        });
        await this.dispatcher.record(tx, sentEvent);
        return created;
      });
    } catch (err) {
      // Idempotent retry: duplicate (conversation, sender, nonce) → return the
      // winner with NO side effects re-run.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && nonce) {
        const existing = await this.prisma.message.findFirst({
          where: { conversationId, senderId, clientNonce: nonce },
        });
        if (existing) return { message: this.toDto(existing), deduped: true };
      }
      throw err;
    }

    // Post-commit fan-out (new messages only).
    const dto = this.toDto(message);
    this.emitter.emitToUsers(ctx.recipientUserIds, 'MESSAGE_NEW', dto);

    // Per-recipient unread counters.
    if (ctx.recipientUserIds.length > 0) {
      const pipeline = this.redis.pipeline();
      for (const rid of ctx.recipientUserIds) {
        pipeline.hincrby(this.unreadKey(rid), conversationId, 1);
        pipeline.hincrby(this.unreadKey(rid), 'total', 1);
      }
      await pipeline.exec();
      // Live counter refresh for recipients currently connected.
      for (const rid of ctx.recipientUserIds) {
        void this.emitUnread(rid);
      }
    }

    // Link preview (SSRF-guarded worker) when enabled and a URL is present.
    if (this.config.get('LINK_PREVIEW_ENABLED') && contentBody) {
      const match = contentBody.match(URL_RE);
      if (match) {
        await this.linkPreviewQueue.add(LINK_PREVIEW_FETCH_JOB, {
          messageId: id,
          url: match[0],
        });
      }
    }

    // Async side effects (push, etc.).
    await this.dispatcher.emit(sentEvent);

    return { message: dto, deduped: false };
  }

  private async assertOwnedReadyMedia(userId: string, mediaId: string, kind: string) {
    const media = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!media || media.ownerUserId !== userId) {
      throw new BadRequestException('Media asset not found or not owned by you');
    }
    if (media.status !== 'ready') throw new BadRequestException('Media asset is not ready');
    if (media.kind !== kind) throw new BadRequestException(`Media asset must be of kind ${kind}`);
  }

  // ---- WS5.2: history & inbox ------------------------------------------

  async listMessages(
    userId: string,
    conversationId: string,
    opts: { before?: string; limit: number },
  ) {
    await this.messaging.resolveAccess(conversationId, userId);

    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        ...(opts.before ? { id: { lt: opts.before } } : {}),
        hides: { none: { userId } }, // exclude caller-hidden
      },
      orderBy: { id: 'desc' },
      take: opts.limit,
    });

    const messages = await this.hydrate(rows, userId, conversationId);
    const nextBefore = rows.length === opts.limit ? rows[rows.length - 1].id : undefined;
    return { messages, nextBefore };
  }

  async listInbox(userId: string, opts: { limit: number; cursor?: string }) {
    const participations = await this.prisma.conversationParticipant.findMany({
      where: { userId, conversation: { deletedAt: null } },
      include: { conversation: true },
      orderBy: [{ isPinned: 'desc' }, { conversation: { lastMessageAt: 'desc' } }],
      take: opts.limit + 1,
      ...(opts.cursor
        ? { skip: 1, cursor: { conversationId_userId: { conversationId: opts.cursor, userId } } }
        : {}),
    });

    let nextCursor: string | undefined;
    if (participations.length > opts.limit) {
      // Last returned row as cursor: the next page skips the cursor row itself
      // (skip: 1), so using the popped extra row dropped one conversation per page.
      participations.pop();
      nextCursor = participations[participations.length - 1].conversationId;
    }

    const unread = (await this.getUnreadCounts(userId)).conversations;

    // Resolve every DM peer up front: one id lookup per direct conversation, then
    // a single batched user read. The inbox renders a name + avatar per row, so
    // without this the client has to page each thread just to learn who it is with.
    const peerIds = new Map<string, string>(); // conversationId → peer userId
    await Promise.all(
      participations
        .filter((p) => p.conversation.type === 'direct')
        .map(async (p) => {
          const otherId = await this.messaging.directPeerId(p.conversationId, userId);
          if (otherId) peerIds.set(p.conversationId, otherId);
        }),
    );
    const peerUsers = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(peerIds.values())] } },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        showOnlineStatus: true,
      },
    });
    const peerById = new Map(peerUsers.map((u) => [u.id, u]));

    const items = await Promise.all(
      participations.map(async (p) => {
        const conv = p.conversation;
        const lastMessage = conv.lastMessageId
          ? await this.prisma.message.findUnique({ where: { id: conv.lastMessageId } })
          : null;
        let peer:
          | {
              userId: string;
              isOnline: boolean;
              name: string | null;
              username: string | null;
              avatarUrl: string | null;
            }
          | undefined;
        const otherId = peerIds.get(conv.id);
        if (otherId) {
          const other = peerById.get(otherId);
          peer = {
            userId: otherId,
            isOnline: other?.showOnlineStatus ? await this.emitter.isOnline(otherId) : false,
            name: other
              ? [other.firstName, other.lastName].filter(Boolean).join(' ').trim() || other.username
              : null,
            username: other?.username ?? null,
            avatarUrl: other?.avatarUrl ?? null,
          };
        }
        return {
          conversationId: conv.id,
          type: conv.type,
          title: conv.title,
          avatarMediaId: conv.avatarMediaId,
          communityId: conv.communityId,
          isPinned: p.isPinned,
          isMuted: p.isMuted,
          notifLevel: p.notifLevel,
          lastMessageAt: conv.lastMessageAt,
          lastMessagePreview: lastMessage ? this.previewOf(lastMessage) : null,
          unreadCount: Number(unread[conv.id] ?? 0),
          peer,
        };
      }),
    );

    return { conversations: items, nextCursor };
  }

  async getUnreadCounts(userId: string) {
    // Read pointers/messages are durable. Cache eviction or a process stopping
    // before a Redis increment must not turn acknowledged messages into zero unread.
    const rows = await this.prisma.$queryRaw<{ conversation_id: string; count: number }[]>`
      SELECT p.conversation_id, count(m.id)::int AS count
      FROM conversation_participants p
      JOIN conversations c ON c.id = p.conversation_id AND c.deleted_at IS NULL
      JOIN messages m ON m.conversation_id = p.conversation_id
        AND m.sender_id <> ${userId}::uuid
        AND m.created_at >= p.joined_at
        AND (p.last_read_message_id IS NULL OR m.id > p.last_read_message_id)
        AND m.deleted_scope IS DISTINCT FROM 'everyone'
      LEFT JOIN message_hides h ON h.message_id = m.id AND h.user_id = ${userId}::uuid
      WHERE p.user_id = ${userId}::uuid AND h.message_id IS NULL
      GROUP BY p.conversation_id`;
    const conversations: Record<string, number> = {};
    let total = 0;
    for (const row of rows) {
      conversations[row.conversation_id] = Number(row.count);
      total += Number(row.count);
    }
    return { conversations, total };
  }

  // ---- WS5.3: read receipts & mark-read --------------------------------

  async markRead(userId: string, conversationId: string, lastReadMessageId: string) {
    const { participant } = await this.messaging.resolveAccess(conversationId, userId, {
      ensureParticipant: true,
    });
    if (!participant) throw new ForbiddenException('Not a participant in this conversation');

    const target = await this.prisma.message.findUnique({
      where: { id: lastReadMessageId },
      select: { conversationId: true },
    });
    if (!target || target.conversationId !== conversationId) {
      throw new BadRequestException('Read pointer target not in this conversation');
    }

    // Monotonic: only advance forward (UUIDv7 lexical compare == time order).
    const current = participant.lastReadMessageId;
    if (!current || lastReadMessageId > current) {
      await this.prisma.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: {
          lastReadMessageId,
          // reading implies delivery up to here too
          lastDeliveredMessageId:
            !participant.lastDeliveredMessageId ||
            lastReadMessageId > participant.lastDeliveredMessageId
              ? lastReadMessageId
              : participant.lastDeliveredMessageId,
        },
      });
    }

    // Reset the unread counter for this conversation and recompute total.
    await this.redis.eval(RESET_UNREAD_LUA, 1, this.unreadKey(userId), conversationId);
    void this.emitUnread(userId);

    // Notify peers' read pointer only if this reader shares read receipts.
    if (participant.showReadReceipts) {
      const others = await this.prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: userId } },
        select: { userId: true },
      });
      this.emitter.emitToUsers(
        others.map((o) => o.userId),
        'READ_UPDATED',
        { conversationId, userId, lastReadMessageId },
      );
    }
    return { lastReadMessageId };
  }

  // ---- WS5.4: reconnect backfill ---------------------------------------

  async sync(userId: string, opts: { since_id?: string; limit: number }) {
    const convIds = await this.prisma.conversationParticipant.findMany({
      where: { userId, conversation: { deletedAt: null } },
      select: { conversationId: true },
    });
    const conversationIds = convIds.map((c) => c.conversationId);
    if (conversationIds.length === 0) {
      return {
        messages: [],
        hasMore: false,
        nextSinceId: opts.since_id ?? null,
        unread: await this.getUnreadCounts(userId),
      };
    }

    const rows = await this.prisma.message.findMany({
      where: {
        conversationId: { in: conversationIds },
        ...(opts.since_id ? { id: { gt: opts.since_id } } : {}),
        hides: { none: { userId } },
      },
      orderBy: { id: 'asc' },
      take: opts.limit + 1,
    });

    const hasMore = rows.length > opts.limit;
    if (hasMore) rows.pop();

    // Advance delivered pointer per conversation to the max returned id.
    const maxByConv = new Map<string, string>();
    for (const m of rows) {
      const cur = maxByConv.get(m.conversationId);
      if (!cur || m.id > cur) maxByConv.set(m.conversationId, m.id);
    }
    for (const [cid, maxId] of maxByConv) {
      await this.advanceDelivered(userId, cid, maxId);
    }

    const messages = rows.map((m) => this.toDto(m));
    const nextSinceId = rows.length > 0 ? rows[rows.length - 1].id : (opts.since_id ?? null);
    return { messages, hasMore, nextSinceId, unread: await this.getUnreadCounts(userId) };
  }

  async advanceDelivered(userId: string, conversationId: string, lastMessageId: string) {
    const p = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { lastDeliveredMessageId: true },
    });
    if (!p) return;
    if (!p.lastDeliveredMessageId || lastMessageId > p.lastDeliveredMessageId) {
      await this.prisma.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastDeliveredMessageId: lastMessageId },
      });
    }
  }

  // ---- WS6.1: delete ----------------------------------------------------

  async deleteMessage(userId: string, messageId: string, scope: 'self' | 'everyone') {
    const message = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Message not found');
    // Access to the conversation (participant / active community member).
    await this.messaging.resolveAccess(message.conversationId, userId, {
      ensureParticipant: true,
    });

    if (scope === 'self') {
      await this.prisma.messageHide.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId },
        update: {},
      });
      return { id: messageId, scope };
    }

    // scope === 'everyone': sender only, within 1h.
    if (message.senderId !== userId) {
      throw new ForbiddenException('Only the sender can delete this message for everyone');
    }
    if (message.deletedScope === 'everyone') return { id: messageId, scope };
    const ageMs = Date.now() - message.createdAt.getTime();
    if (ageMs > 60 * 60 * 1000) {
      throw new ForbiddenException(
        'Messages can only be deleted for everyone within 1 hour of sending',
      );
    }

    await this.prisma.message.update({
      where: { id: messageId },
      data: {
        deletedAt: new Date(),
        deletedScope: 'everyone',
        contentBody: null,
        attachmentMediaId: null,
        linkPreview: Prisma.DbNull,
        locationLat: null,
        locationLng: null,
      },
    });

    // If it was the conversation's last message, recompute last_message_*.
    const conv = await this.prisma.conversation.findUnique({
      where: { id: message.conversationId },
      select: { lastMessageId: true },
    });
    if (conv?.lastMessageId === messageId) {
      const prev = await this.prisma.message.findFirst({
        where: { conversationId: message.conversationId },
        orderBy: { id: 'desc' },
        select: { id: true, createdAt: true },
      });
      await this.prisma.conversation.update({
        where: { id: message.conversationId },
        data: {
          lastMessageId: prev?.id ?? null,
          lastMessageAt: prev?.createdAt ?? null,
        },
      });
    }

    const participants = await this.messaging.participantIds(message.conversationId);
    this.emitter.emitToUsers(participants, 'MESSAGE_DELETED', {
      conversationId: message.conversationId,
      messageId,
      scope: 'everyone',
    });
    await this.dispatcher.emit(
      createDomainEvent('message.deleted', 'Message', messageId, userId, {
        conversationId: message.conversationId,
      }),
    );
    return { id: messageId, scope };
  }

  // ---- WS6.2: forward ---------------------------------------------------

  async forwardMessage(userId: string, messageId: string, targetConversationIds: string[]) {
    const source = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!source) throw new NotFoundException('Message not found');
    if (source.deletedScope === 'everyone') {
      throw new BadRequestException('Cannot forward a deleted message');
    }
    // Caller must have access to the source and not have hidden it.
    await this.messaging.resolveAccess(source.conversationId, userId);
    const hidden = await this.prisma.messageHide.findUnique({
      where: { messageId_userId: { messageId, userId } },
    });
    if (hidden) throw new BadRequestException('Cannot forward a hidden message');

    const input = this.sourceToInput(source);

    const results: { conversationId: string; ok: boolean; messageId?: string; error?: string }[] =
      [];
    for (const targetId of [...new Set(targetConversationIds)]) {
      try {
        const res = await this.sendMessage(userId, targetId, input, {
          forwardOfMessageId: messageId,
        });
        results.push({ conversationId: targetId, ok: true, messageId: res.message.id });
      } catch (err) {
        results.push({
          conversationId: targetId,
          ok: false,
          error: (err as Error).message,
        });
      }
    }
    return { results };
  }

  private sourceToInput(source: Message): SendMessageInput {
    switch (source.contentType) {
      case 'image':
      case 'audio':
      case 'document':
        return {
          contentType: source.contentType,
          attachmentMediaId: source.attachmentMediaId!,
          contentBody: source.contentBody ?? undefined,
        };
      case 'location':
        return {
          contentType: 'location',
          location: { lat: source.locationLat!, lng: source.locationLng! },
          contentBody: source.contentBody ?? undefined,
        };
      default:
        return { contentType: 'text', contentBody: source.contentBody ?? '' };
    }
  }

  // ---- WS6.3: conversation-scoped search (light) ------------------------

  async searchMessages(userId: string, conversationId: string, q: string) {
    await this.messaging.resolveAccess(conversationId, userId);
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        deletedScope: null,
        contentBody: { contains: q, mode: 'insensitive' },
        hides: { none: { userId } },
      },
      orderBy: { id: 'desc' },
      take: 50,
    });
    return { messages: rows.map((m) => this.toDto(m)) };
  }

  // ---- helpers ----------------------------------------------------------

  private async emitUnread(userId: string) {
    const counts = await this.getUnreadCounts(userId);
    this.emitter.emitToUser(userId, 'UNREAD_COUNTS', counts);
  }

  /** Batch-hydrate reply snippets + sender summaries; tombstone-aware. */
  private async hydrate(rows: Message[], viewerId: string, conversationId: string) {
    const senderIds = [...new Set(rows.map((r) => r.senderId))];
    const replyIds = [...new Set(rows.map((r) => r.replyToMessageId).filter(Boolean) as string[])];

    const senders = await this.prisma.user.findMany({
      where: { id: { in: senderIds } },
      select: { id: true, firstName: true, lastName: true, username: true, avatarUrl: true },
    });
    const senderMap = new Map(senders.map((s) => [s.id, s]));

    const replies = replyIds.length
      ? await this.prisma.message.findMany({
          where: { id: { in: replyIds } },
          select: { id: true, senderId: true, contentBody: true, deletedScope: true },
        })
      : [];
    const replyMap = new Map(replies.map((r) => [r.id, r]));

    // Read-receipt participants (for status derivation on the viewer's own msgs).
    const participants = await this.prisma.conversationParticipant.findMany({
      where: { conversationId, userId: { not: viewerId } },
      select: {
        userId: true,
        lastReadMessageId: true,
        lastDeliveredMessageId: true,
        showReadReceipts: true,
      },
    });

    return rows.map((m) => {
      const dto = this.toDto(m);
      const sender = senderMap.get(m.senderId);
      const reply = m.replyToMessageId ? replyMap.get(m.replyToMessageId) : undefined;
      return {
        ...dto,
        sender: sender
          ? {
              id: sender.id,
              name:
                [sender.firstName, sender.lastName].filter(Boolean).join(' ') || sender.username,
              username: sender.username,
              avatarUrl: sender.avatarUrl,
            }
          : undefined,
        replyTo: reply
          ? reply.deletedScope === 'everyone'
            ? { id: reply.id, deleted: true }
            : {
                id: reply.id,
                senderId: reply.senderId,
                snippet: (reply.contentBody ?? '').slice(0, 120),
              }
          : undefined,
        status: m.senderId === viewerId ? this.deriveStatus(m, participants) : undefined,
      };
    });
  }

  /**
   * Sender-side status: read if every other active participant's read pointer
   * ≥ id; else delivered if any delivery pointer ≥ id; else sent. A recipient
   * with showReadReceipts=false caps the reported status at delivered. Groups
   * additionally expose readBy count.
   */
  private deriveStatus(
    m: Message,
    participants: {
      lastReadMessageId: string | null;
      lastDeliveredMessageId: string | null;
      showReadReceipts: boolean;
    }[],
  ) {
    if (participants.length === 0) return { state: 'sent', readBy: 0 };
    let readBy = 0;
    let anyDelivered = false;
    let allRead = true;
    let anyHidesReceipts = false;
    for (const p of participants) {
      const read = !!p.lastReadMessageId && p.lastReadMessageId >= m.id;
      const delivered = read || (!!p.lastDeliveredMessageId && p.lastDeliveredMessageId >= m.id);
      if (read && p.showReadReceipts) readBy++;
      if (!p.showReadReceipts && read) anyHidesReceipts = true;
      if (delivered) anyDelivered = true;
      if (!(read && p.showReadReceipts)) allRead = false;
    }
    let state: 'sent' | 'delivered' | 'read';
    if (allRead) state = 'read';
    else if (anyDelivered || anyHidesReceipts) state = 'delivered';
    else state = 'sent';
    return { state, readBy };
  }

  private previewOf(m: Message): string {
    if (m.deletedScope === 'everyone') return 'This message was deleted';
    switch (m.contentType) {
      case 'image':
        return '📷 Photo';
      case 'audio':
        return '🎤 Voice message';
      case 'document':
        return '📄 Document';
      case 'location':
        return '📍 Location';
      default:
        return (m.contentBody ?? '').slice(0, 140);
    }
  }

  toDto(m: Message) {
    if (m.deletedScope === 'everyone') {
      return {
        id: m.id,
        conversationId: m.conversationId,
        senderId: m.senderId,
        deleted: true as const,
        createdAt: m.createdAt,
      };
    }
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      contentType: m.contentType,
      contentBody: m.contentBody,
      attachmentMediaId: m.attachmentMediaId,
      location:
        m.locationLat != null && m.locationLng != null
          ? { lat: m.locationLat, lng: m.locationLng }
          : null,
      replyToMessageId: m.replyToMessageId,
      forwardOfMessageId: m.forwardOfMessageId,
      linkPreview: m.linkPreview,
      createdAt: m.createdAt,
      deleted: false as const,
    };
  }
}
