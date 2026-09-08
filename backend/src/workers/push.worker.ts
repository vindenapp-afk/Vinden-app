import { Processor } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import { PrismaService } from '../lib/db/prisma.service';
import { IdempotentEventHandler } from '../lib/queue/idempotent-handler';
import { RealtimeEmitter } from '../modules/realtime/realtime-emitter.service';
import { PUSH_DRIVER, PushDriver } from '../lib/push/push-driver';

interface MessageSentPayload {
  conversationId: string;
  conversationType: string;
  senderId: string;
  recipientIds: string[];
  preview: string;
}

/**
 * Push worker (WS7.2). On `message.sent`, delivers a mobile push to each
 * OFFLINE recipient whose prefs allow it, collapsed to one push per
 * conversation per 30s burst. Online recipients already got the WS frame.
 */
@Processor(QUEUES.PUSH, { concurrency: 5 })
export class PushWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(PushWorker.name);

  get consumerName() {
    return 'push-worker';
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly emitter: RealtimeEmitter,
    @Inject(PUSH_DRIVER) private readonly driver: PushDriver,
  ) {
    super();
  }

  async handle(event: DomainEvent): Promise<void> {
    if (event.type !== 'message.sent') return;
    const payload = event.payload as MessageSentPayload;
    const { conversationId, senderId, recipientIds, preview } = payload;
    if (!recipientIds?.length) return;

    const sender = await this.prisma.user.findUnique({
      where: { id: senderId },
      select: { firstName: true, lastName: true, username: true },
    });
    const senderName =
      [sender?.firstName, sender?.lastName].filter(Boolean).join(' ') ||
      sender?.username ||
      'New message';

    for (const recipientId of recipientIds) {
      if (recipientId === senderId) continue;
      // Online recipients already got the live WS frame.
      if (await this.emitter.isOnline(recipientId)) continue;

      // Per-conversation mute / notif-level.
      const participant = await this.prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: recipientId } },
        select: { isMuted: true, notifLevel: true },
      });
      if (participant?.isMuted) continue;
      // Chat mentions aren't parsed in MVP → a mentions-only recipient gets no push.
      if (participant?.notifLevel === 'mentions') continue;

      // Global message-notification prefs.
      const settings = await this.prisma.userNotificationSettings.findUnique({
        where: { userId: recipientId },
        select: { allEnabled: true, messages: true },
      });
      if (settings && (!settings.allEnabled || !settings.messages)) continue;

      // Collapse: one push per conversation per 30s burst.
      const collapse = await this.redis.set(
        `push:collapse:${recipientId}:${conversationId}`,
        '1',
        'EX',
        30,
        'NX',
      );
      if (collapse !== 'OK') continue;

      const devices = await this.prisma.userDevice.findMany({
        where: { userId: recipientId },
        select: { pushToken: true },
      });
      if (devices.length === 0) continue;
      const tokens = devices.map((d) => d.pushToken);

      const { invalidTokens } = await this.driver.send(tokens, {
        title: senderName,
        body: preview,
        data: { conversationId, messageId: event.entity_id },
      });

      if (invalidTokens.length > 0) {
        await this.prisma.userDevice.deleteMany({
          where: { pushToken: { in: invalidTokens } },
        });
      }
    }
  }
}
