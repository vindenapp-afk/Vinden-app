import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { unreadCounts } from '../../lib/notifications/unread-counts';
import { NotificationCategory } from '@prisma/client';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private prisma: PrismaService) {}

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
      // id breaks createdAt ties (fan-out writes many rows with the same
      // timestamp), so an id cursor never skips or repeats a row between pages.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
   * Fetch authoritative per-category unread counts, including after cache loss.
   */
  async getUnreadCounts(userId: string) {
    return unreadCounts(this.prisma, userId);
  }

  /**
   * Atomically mark only the caller's unread rows. Concurrent retries are harmless.
   */
  async markRead(userId: string, notificationIds: string[]) {
    if (notificationIds.length === 0) return { success: true };

    const result = await this.prisma.notification.updateMany({
      where: {
        id: { in: notificationIds },
        recipientId: userId,
        isRead: false,
      },
      data: { isRead: true },
    });

    this.logger.debug(`Marked ${result.count} notifications as read for user ${userId}`);
    return { success: true, markedCount: result.count };
  }
}
