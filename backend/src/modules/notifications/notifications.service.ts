import { Injectable, Logger, Inject } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { CACHE_REDIS } from '../../lib/redis/redis.provider';
import Redis from 'ioredis';
import { NotificationCategory } from '@prisma/client';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_REDIS) private redis: Redis,
  ) {}

  /**
   * Fetch paginated notifications with optional category and date filtering.
   */
  async getNotifications(
    userId: string,
    category?: NotificationCategory,
    datePreset: string = 'all',
    cursor?: string,
  ) {
    const limit = 20;

    let dateFilter: Date | undefined;
    if (datePreset === 'today') {
      dateFilter = new Date();
      dateFilter.setHours(0, 0, 0, 0);
    } else if (datePreset === 'last_7_days') {
      dateFilter = new Date();
      dateFilter.setDate(dateFilter.getDate() - 7);
    } else if (datePreset === 'last_30_days') {
      dateFilter = new Date();
      dateFilter.setDate(dateFilter.getDate() - 30);
    }

    const where = {
      recipientId: userId,
      ...(category ? { category } : {}),
      ...(dateFilter ? { createdAt: { gte: dateFilter } } : {}),
    };

    const items = await this.prisma.notification.findMany({
      where,
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: 'desc' },
      // Note: in a real app, we might need to populate actor metadata here
      // For V1, the frontend uses templateDisplayText
    });

    let nextCursor: string | null = null;
    if (items.length > limit) {
      const nextItem = items.pop();
      nextCursor = nextItem!.id;
    }

    return { items, nextCursor };
  }

  /**
   * Fetch per-category unread counts from Redis.
   */
  async getUnreadCounts(userId: string) {
    const counts = await this.redis.hgetall(`unread:${userId}`);
    return {
      all: parseInt(counts.all || '0', 10),
      activities: parseInt(counts.activities || '0', 10),
      connections: parseInt(counts.connections || '0', 10),
      events: parseInt(counts.events || '0', 10),
      mentions: parseInt(counts.mentions || '0', 10),
    };
  }

  /**
   * Mark specific notifications as read and decrement Redis counters.
   */
  async markRead(userId: string, notificationIds: string[]) {
    if (notificationIds.length === 0) return { success: true };

    const notifications = await this.prisma.notification.findMany({
      where: {
        id: { in: notificationIds },
        recipientId: userId,
        isRead: false,
      },
      select: { id: true, category: true },
    });

    if (notifications.length === 0) return { success: true };

    const idsToMark = notifications.map((n) => n.id);

    // Update DB
    await this.prisma.notification.updateMany({
      where: { id: { in: idsToMark } },
      data: { isRead: true },
    });

    // Update Redis counters
    const pipeline = this.redis.pipeline();
    let totalDecrement = 0;
    const categoryDecrements: Record<string, number> = {};

    for (const notif of notifications) {
      totalDecrement++;
      categoryDecrements[notif.category] = (categoryDecrements[notif.category] || 0) + 1;
    }

    pipeline.hincrby(`unread:${userId}`, 'all', -totalDecrement);
    for (const [cat, count] of Object.entries(categoryDecrements)) {
      pipeline.hincrby(`unread:${userId}`, cat, -count);
    }
    await pipeline.exec();

    this.logger.debug(`Marked ${totalDecrement} notifications as read for user ${userId}`);
    return { success: true, markedCount: totalDecrement };
  }
}
