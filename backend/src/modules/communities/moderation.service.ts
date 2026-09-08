import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { withTransaction } from '../../lib/db/transaction.helper';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { fileReport, resolveReport } from '../../lib/reports/report.helper';
import { ContentService } from '../content';
import { EngagementService } from '../content';
import { EventsService } from '../events';
import { MembershipService } from './membership.service';

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly membership: MembershipService,
    private readonly content: ContentService,
    private readonly engagement: EngagementService,
    private readonly events: EventsService,
  ) {}

  // ---- WS7.2: report a member (flagged-users producer) -------------------

  async reportMember(
    reporterId: string,
    communityId: string,
    targetUserId: string,
    dto: { reason: string; detail?: string },
  ) {
    // Reporter must be an active member; target must be a member.
    await this.membership.assertCommunityRole(communityId, reporterId, 'member');
    const target = await this.membership.getMembership(communityId, targetUserId);
    if (!target) throw new BadRequestException('Target is not a member of this community');
    if (targetUserId === reporterId) throw new BadRequestException('You cannot report yourself');

    const { created } = await fileReport(this.prisma, {
      reporterId,
      entityType: 'profile',
      entityId: targetUserId,
      communityId,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('user.reported', 'profile', targetUserId, reporterId, {
          communityId,
          reason: dto.reason,
        }),
      );
    }
    return { success: true, ...(created ? {} : { warning: 'Already reported' }) };
  }

  /**
   * Report the community itself (the "Report community" action on the community
   * screen) — distinct from reportMember, which reports a person *within* one.
   * Filed with communityId = null: a report ABOUT a community must not land in
   * that community's own moderator panel, where its admins could dismiss it.
   */
  async reportCommunity(
    reporterId: string,
    communityId: string,
    dto: { reason: string; detail?: string },
  ) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { id: true },
    });
    if (!community) throw new NotFoundException('community_not_found');

    const { created } = await fileReport(this.prisma, {
      reporterId,
      entityType: 'community',
      entityId: communityId,
      communityId: null,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('community.reported', 'community', communityId, reporterId, {
          communityId,
          reason: dto.reason,
        }),
      );
    }
    return { success: true, ...(created ? {} : { warning: 'Already reported' }) };
  }

  // ---- WS7.3: moderator panel -------------------------------------------

  async listReports(
    userId: string,
    communityId: string,
    query: {
      entityType?: 'post' | 'comment' | 'profile' | 'event';
      status: string;
      cursor?: string;
      limit: number;
    },
  ) {
    await this.membership.assertCommunityRole(communityId, userId, 'moderator');
    const cursor = this.decodeCursor(query.cursor);

    const rows = await this.prisma.report.findMany({
      where: {
        communityId,
        status: query.status as any,
        ...(query.entityType ? { entityType: query.entityType } : {}),
        ...(cursor ? { createdAt: { lt: cursor } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit + 1,
    });

    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);

    // Hydrate entity snapshots; lazily auto-dismiss reports whose entity is gone.
    const hydrated = [];
    for (const r of page) {
      const snapshot = await this.snapshot(r.entityType, r.entityId);
      if (snapshot === null) {
        // Entity already removed → resolve + hide (arch §12.5).
        await this.prisma.report.update({
          where: { id: r.id },
          data: { status: 'dismissed' },
        });
        continue;
      }
      hydrated.push({
        reportId: r.id,
        entityType: r.entityType,
        entityId: r.entityId,
        reporterId: r.reporterId,
        reason: r.reason,
        detail: r.detail,
        status: r.status,
        createdAt: r.createdAt,
        snapshot,
      });
    }

    const last = page[page.length - 1];
    return {
      reports: hydrated,
      nextCursor: hasMore && last ? last.createdAt.toISOString() : null,
    };
  }

  async actionReport(
    userId: string,
    communityId: string,
    reportId: string,
    action: 'remove' | 'dismiss',
  ) {
    await this.membership.assertCommunityRole(communityId, userId, 'moderator');
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report || report.communityId !== communityId) {
      throw new NotFoundException('Report not found in this community');
    }
    if (report.status !== 'pending') {
      throw new ConflictException('Report already actioned');
    }

    if (action === 'dismiss') {
      await withTransaction(this.prisma, async (tx) => {
        await resolveReport(tx, reportId, 'dismissed');
      });
      return { status: 'dismissed' };
    }

    // remove → enforce, then mark actioned. Enforcement runs its own event path
    // (content soft-delete / member ban); the report transition is a small tx.
    if (report.entityType === 'post') {
      await this.content.moderatorDeletePost(report.entityId, userId);
    } else if (report.entityType === 'comment') {
      await this.engagement.moderatorDeleteComment(report.entityId, userId);
    } else if (report.entityType === 'event') {
      // Cancel semantics (attendees notified) + soft-delete event + card, and
      // cancel the lifecycle jobs — one flow via the events barrel (WS3.5).
      await this.events.moderatorRemoveEvent(userId, report.entityId);
    } else if (report.entityType === 'profile') {
      // Flagged user → ban the member (incl. last-admin guard + count decrement).
      await this.membership.ban(userId, communityId, report.entityId);
    }
    await withTransaction(this.prisma, async (tx) => {
      await resolveReport(tx, reportId, 'actioned');
    });
    return { status: 'actioned' };
  }

  // ---- Helpers -----------------------------------------------------------

  /** Returns a small display snapshot, or null when the entity is gone. */
  private async snapshot(
    entityType: string,
    entityId: string,
  ): Promise<Record<string, unknown> | null> {
    if (entityType === 'post') {
      const post = await this.prisma.post.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, contentText: true, authorId: true },
      });
      return post ? { ...post } : null;
    }
    if (entityType === 'comment') {
      const comment = await this.prisma.comment.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, contentText: true, authorId: true, postId: true },
      });
      return comment ? { ...comment } : null;
    }
    if (entityType === 'profile') {
      const user = await this.prisma.user.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, username: true, firstName: true, lastName: true, avatarUrl: true },
      });
      return user ? { ...user } : null;
    }
    if (entityType === 'event') {
      const event = await this.prisma.event.findFirst({
        where: { id: entityId, deletedAt: null },
        select: { id: true, title: true, startAt: true, creatorId: true, status: true },
      });
      return event ? { ...event } : null;
    }
    return null;
  }

  private decodeCursor(cursor?: string): Date | null {
    if (!cursor) return null;
    const d = new Date(cursor);
    if (isNaN(d.getTime())) throw new BadRequestException('Invalid cursor');
    return d;
  }
}
