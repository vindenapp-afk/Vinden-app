import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUES } from '../lib/queue/queues';
import { DomainEvent } from '../lib/domain/events/event-envelope';
import { PrismaService } from '../lib/db/prisma.service';
import { generateId } from '../lib/db/id.helper';
import { NotificationCategory } from '@prisma/client';
import { IdempotentEventHandler } from '../lib/queue/idempotent-handler';
import { RealtimeEmitter } from '../modules/realtime/realtime-emitter.service';

/**
 * Worker that processes domain events and fans them out into notifications.
 * Handles time-windowed aggregation and Redis counter updates. Dedupes on
 * event_id (via IdempotentEventHandler) so a BullMQ redelivery of the same
 * event can't double-increment aggregateCount.
 */
@Processor(QUEUES.NOTIFICATIONS, {
  concurrency: 5,
})
export class NotificationFanOutWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(NotificationFanOutWorker.name);

  get consumerName() {
    return 'notification-fan-out-worker';
  }

  constructor(
    private prisma: PrismaService,
    private emitter: RealtimeEmitter,
  ) {
    super();
  }

  async handle(event: DomainEvent): Promise<void> {
    // Stage 4: group-invite notifications (multi-recipient / distinct payload).
    if (event.type === 'conversation.created' || event.type === 'conversation.member_added') {
      await this.handleGroupInvite(event);
      return;
    }

    // Stage 5: community join-request notifies every admin (multi-recipient).
    if (event.type === 'community.join_requested') {
      await this.handleJoinRequested(event);
      return;
    }

    // Stage 6: events fan out to UNBOUNDED recipient sets (community members /
    // attendees). Ids never ride the payload — the worker queries at consume
    // time in batches (it already owns a Prisma handle).
    if (
      event.type === 'event.created' ||
      event.type === 'event.updated' ||
      event.type === 'event.cancelled' ||
      event.type === 'event.reminder'
    ) {
      await this.handleEventFanOut(event);
      return;
    }

    // Stage 8: job fan-out to followers (published) / applicants (updated,
    // deleted). Recipients resolved at consume time in batches (never in payload).
    if (
      event.type === 'job.published' ||
      event.type === 'job.updated' ||
      event.type === 'job.deleted'
    ) {
      await this.handleJobFanOut(event);
      return;
    }

    let recipientId: string | undefined | null;

    switch (event.type) {
      case 'user.created':
      case 'post.created':
        // Legacy stub
        recipientId = event.actor_id;
        break;
      // connection + Stage 3 content social events all target payload.targetUserId
      case 'connection.requested':
      case 'connection.accepted':
      case 'post.liked':
      case 'comment.added':
      case 'comment.liked':
      case 'post.reposted':
      case 'mention.created':
      case 'community.invite_sent': // Stage 5: community single-recipient notifications
      case 'community.invite_accepted':
      case 'community.join_approved':
      case 'community.join_declined':
      case 'community.role_changed':
      case 'event.rsvp': // Stage 6: creator notified an attendee RSVP'd
      case 'application.submitted': // Stage 7: hiring contact notified of an apply
      case 'application.status_changed': // Stage 8: recruiter → applicant arms
      case 'interview.scheduled':
      case 'interview.cancelled':
      case 'work.vouched': // Stage 9: work author notified of a vouch
      case 'work.recruiter_viewed': // Stage 9: actor-less (scheduler-emitted) arm
      case 'account.export_ready': // Stage 10: actor-less (ExportWorker-emitted)
      case 'work.verification.completed': // Vinden V1: actor-less (VerificationWorker-emitted)
      case 'work.verification.failed': // …and notified too: it leaves the work unpublished
        recipientId = (event.payload as any)?.targetUserId;
        break;
      default:
        this.logger.debug(`Unhandled event type in notification fan-out: ${event.type}`);
        return;
    }

    if (!recipientId) return;
    // Never notify a user about their own action (self-like, self-comment, self-mention).
    if (recipientId === event.actor_id) return;

    // Stage 9: the recruiter-view notification is emitted by the nightly rollup
    // (actor-less) and carries the day's recruiter-view count on the payload —
    // seed the new notification's aggregateCount from it rather than 1.
    const aggregateCountOverride =
      event.type === 'work.recruiter_viewed'
        ? ((event.payload as any)?.count as number | undefined)
        : undefined;

    await this.deliverNotification(event, recipientId, aggregateCountOverride);
  }

  /**
   * The per-recipient delivery path: settings filter → aggregate-or-create →
   * Redis counters → live badge. Shared by the single-recipient switch above
   * and the multi-recipient event fan-out (WS2.3). Never notifies the actor
   * about their own action — callers strip the actor before delegating here.
   */
  private async deliverNotification(
    event: DomainEvent,
    recipientId: string,
    aggregateCountOverride?: number,
  ): Promise<void> {
    const category = this.mapCategory(event.type);

    // Check user settings
    const settings = await this.prisma.userNotificationSettings.findUnique({
      where: { userId: recipientId },
    });

    // Default to true if no settings row exists yet
    if (settings && !settings.allEnabled) {
      this.logger.debug(`User ${recipientId} has all notifications disabled`);
      return;
    }

    if (settings && !this.isCategoryEnabled(settings, category)) {
      this.logger.debug(`User ${recipientId} has disabled notifications for ${category}`);
      return;
    }

    // Aggregation check: look for unread notif of same type/entity within last hour
    const oneHourAgo = new Date();
    oneHourAgo.setHours(oneHourAgo.getHours() - 1);

    const existingNotif = await this.prisma.notification.findFirst({
      where: {
        recipientId,
        notifType: event.type,
        entityType: event.entity_type,
        entityId: event.entity_id,
        isRead: false,
        createdAt: { gte: oneHourAgo },
      },
    });

    if (existingNotif) {
      // Aggregate
      const actors = (existingNotif.aggregatedActorIds as string[]) || [];
      if (event.actor_id && !actors.includes(event.actor_id)) {
        actors.push(event.actor_id);
      }

      await this.prisma.notification.update({
        where: { id: existingNotif.id },
        data: {
          aggregatedActorIds: actors,
          aggregateCount: existingNotif.aggregateCount + 1,
        },
      });

      this.logger.debug(`Aggregated notification ${existingNotif.id}`);
    } else {
      // Create new
      await this.prisma.notification.create({
        data: {
          id: generateId(),
          recipientId,
          category,
          notifType: event.type,
          actorId: event.actor_id,
          templateDisplayText: this.displayTextFor(event.type, event.payload),
          entityType: event.entity_type,
          entityId: event.entity_id,
          aggregatedActorIds: event.actor_id ? [event.actor_id] : [],
          aggregateCount: aggregateCountOverride ?? 1,
        },
      });

      // Increment Redis counters (only for new notifications)
      const pipeline = this.redis.pipeline();
      pipeline.hincrby(`unread:${recipientId}`, 'all', 1);
      pipeline.hincrby(`unread:${recipientId}`, category, 1);
      await pipeline.exec();

      this.logger.debug(`Created new notification and incremented counters for ${recipientId}`);
    }

    // WS3.3: push a live badge frame over WS (closes the Stage-1 track 1.3→1.4 gap).
    await this.emitBadge(recipientId, category);
  }

  /**
   * WS2.3 — multi-recipient event fan-out. Resolves the recipient set at consume
   * time (never from the payload) in 500-row batches:
   *   - event.created  → active community members minus the creator (standalone
   *                      events notify nobody in MVP — no follower graph yet).
   *   - event.updated  → attendees, but ONLY when changedFields is non-empty
   *                      (cosmetic edits re-index search but notify no one).
   *   - event.cancelled / event.reminder → attendees (state='attending').
   */
  private async handleEventFanOut(event: DomainEvent): Promise<void> {
    const payload = (event.payload ?? {}) as {
      communityId?: string | null;
      companyId?: string | null;
      changedFields?: string[];
    };
    const BATCH = 500;

    const deliver = async (recipientIds: string[]) => {
      for (const recipientId of recipientIds) {
        if (recipientId === event.actor_id) continue;
        await this.deliverNotification(event, recipientId);
      }
    };

    if (event.type === 'event.created') {
      // Community events notify active community members (Stage 6). Company
      // events (Stage 8) notify company followers. A standalone event with
      // neither notifies nobody (no follower graph — MVP).
      if (payload.communityId) {
        for (let skip = 0; ; skip += BATCH) {
          const members = await this.prisma.communityMember.findMany({
            where: { communityId: payload.communityId, status: 'active' },
            select: { userId: true },
            orderBy: { userId: 'asc' },
            take: BATCH,
            skip,
          });
          if (members.length === 0) break;
          await deliver(members.map((m) => m.userId));
          if (members.length < BATCH) break;
        }
      }
      if (payload.companyId) {
        await this.deliverToCompanyFollowers(event, payload.companyId, deliver, BATCH);
      }
      return;
    }

    // event.updated: only major changes (non-empty changedFields) notify.
    if (event.type === 'event.updated' && (payload.changedFields ?? []).length === 0) {
      return;
    }

    for (let skip = 0; ; skip += BATCH) {
      const attendees = await this.prisma.eventAttendee.findMany({
        where: { eventId: event.entity_id, state: 'attending' },
        select: { userId: true },
        orderBy: { userId: 'asc' },
        take: BATCH,
        skip,
      });
      if (attendees.length === 0) break;
      await deliver(attendees.map((a) => a.userId));
      if (attendees.length < BATCH) break;
    }
  }

  /**
   * WS2.3 — job fan-out. `job.published` notifies the company's followers (the
   * aggregation entity is the COMPANY so "posted a new job — and N others"
   * collapses per company). `job.updated`/`job.deleted` notify the job's
   * applicants (aggregation on the job); `job.updated` only when changedFields
   * is non-empty (the event.updated rule). Recipients resolved here, never in
   * the payload.
   */
  private async handleJobFanOut(event: DomainEvent): Promise<void> {
    const payload = (event.payload ?? {}) as {
      companyId?: string | null;
      changedFields?: string[];
    };
    const BATCH = 500;

    const deliver = async (recipientIds: string[]) => {
      for (const recipientId of recipientIds) {
        if (recipientId === event.actor_id) continue;
        await this.deliverNotification(event, recipientId);
      }
    };

    if (event.type === 'job.published') {
      if (!payload.companyId) return;
      // Aggregate per company, not per job — a follower sees one "posted a new
      // job" row per company that collapses across jobs within the hour.
      const companyEvent: DomainEvent = {
        ...event,
        entity_type: 'company',
        entity_id: payload.companyId,
      };
      await this.deliverToCompanyFollowers(
        companyEvent,
        payload.companyId,
        async (recipientIds) => {
          for (const recipientId of recipientIds) {
            if (recipientId === event.actor_id) continue;
            await this.deliverNotification(companyEvent, recipientId);
          }
        },
        BATCH,
      );
      return;
    }

    // job.updated: only material changes notify.
    if (event.type === 'job.updated' && (payload.changedFields ?? []).length === 0) {
      return;
    }

    // job.updated / job.deleted → the job's applicants (aggregation on the job).
    for (let skip = 0; ; skip += BATCH) {
      const applicants = await this.prisma.jobApplication.findMany({
        where: { jobId: event.entity_id },
        select: { applicantId: true },
        orderBy: { applicantId: 'asc' },
        take: BATCH,
        skip,
      });
      if (applicants.length === 0) break;
      await deliver(applicants.map((a) => a.applicantId));
      if (applicants.length < BATCH) break;
    }
  }

  /** Batched fan-out to a company's followers. */
  private async deliverToCompanyFollowers(
    event: DomainEvent,
    companyId: string,
    deliver: (recipientIds: string[]) => Promise<void>,
    batch: number,
  ): Promise<void> {
    for (let skip = 0; ; skip += batch) {
      const followers = await this.prisma.companyFollow.findMany({
        where: { companyId },
        select: { userId: true },
        orderBy: { userId: 'asc' },
        take: batch,
        skip,
      });
      if (followers.length === 0) break;
      await deliver(followers.map((f) => f.userId));
      if (followers.length < batch) break;
    }
  }

  /**
   * Emits a NOTIFICATION_BADGE frame to the recipient's user room with the
   * current per-category unread counts. Best-effort (no-op if the recipient
   * has no live socket / this is a worker-only boot).
   */
  private async emitBadge(recipientId: string, category: NotificationCategory) {
    const unreadCounts = await this.redis.hgetall(`unread:${recipientId}`);
    this.emitter.emitToUser(recipientId, 'NOTIFICATION_BADGE', { category, unreadCounts });
  }

  /**
   * WS7.4: "added you to a group" notifications. `conversation.created` (group)
   * notifies every member except the creator; `conversation.member_added`
   * notifies the single new member. Community conversations write no rows (they
   * belong on the activity log, not the notification inbox).
   */
  private async handleGroupInvite(event: DomainEvent): Promise<void> {
    const payload = (event.payload ?? {}) as {
      conversationType?: string;
      memberIds?: string[];
      userId?: string;
    };

    let recipients: string[] = [];
    if (event.type === 'conversation.created') {
      if (payload.conversationType !== 'group') return; // direct/community: no rows
      recipients = (payload.memberIds ?? []).filter((m) => m !== event.actor_id);
    } else {
      // conversation.member_added → single target
      recipients = payload.userId ? [payload.userId] : [];
    }

    for (const recipientId of recipients) {
      if (recipientId === event.actor_id) continue;
      const settings = await this.prisma.userNotificationSettings.findUnique({
        where: { userId: recipientId },
      });
      if (settings && !settings.allEnabled) continue;

      await this.prisma.notification.create({
        data: {
          id: generateId(),
          recipientId,
          category: 'activities',
          notifType: event.type,
          actorId: event.actor_id,
          templateDisplayText: 'added you to a group',
          entityType: event.entity_type,
          entityId: event.entity_id,
          aggregatedActorIds: event.actor_id ? [event.actor_id] : [],
          aggregateCount: 1,
        },
      });
      const pipeline = this.redis.pipeline();
      pipeline.hincrby(`unread:${recipientId}`, 'all', 1);
      pipeline.hincrby(`unread:${recipientId}`, 'activities', 1);
      await pipeline.exec();

      await this.emitBadge(recipientId, 'activities');
    }
  }

  /**
   * WS2.3: community join-request → one notification per admin. Mirrors
   * handleGroupInvite; the admin id list rides on payload.adminIds so the
   * worker never re-queries the community's admins.
   */
  private async handleJoinRequested(event: DomainEvent): Promise<void> {
    const payload = (event.payload ?? {}) as { adminIds?: string[] };
    const recipients = (payload.adminIds ?? []).filter((a) => a !== event.actor_id);

    for (const recipientId of recipients) {
      const settings = await this.prisma.userNotificationSettings.findUnique({
        where: { userId: recipientId },
      });
      if (settings && !settings.allEnabled) continue;

      await this.prisma.notification.create({
        data: {
          id: generateId(),
          recipientId,
          category: 'activities',
          notifType: event.type,
          actorId: event.actor_id,
          templateDisplayText: 'requested to join your community',
          entityType: event.entity_type,
          entityId: event.entity_id,
          aggregatedActorIds: event.actor_id ? [event.actor_id] : [],
          aggregateCount: 1,
        },
      });
      const pipeline = this.redis.pipeline();
      pipeline.hincrby(`unread:${recipientId}`, 'all', 1);
      pipeline.hincrby(`unread:${recipientId}`, 'activities', 1);
      await pipeline.exec();

      await this.emitBadge(recipientId, 'activities');
    }
  }

  /**
   * Base display template per notification type. The aggregation branch above
   * appends "and N others" client-side from aggregateCount/aggregatedActorIds.
   */
  private displayTextFor(eventType: string, payload?: unknown): string {
    switch (eventType) {
      case 'post.liked':
        return 'reacted to your post';
      case 'comment.added':
        return 'commented on your post';
      case 'comment.liked':
        return 'liked your comment';
      case 'post.reposted':
        return 'reposted your post';
      case 'mention.created':
        return 'mentioned you';
      case 'connection.requested':
        return 'sent you a connection request';
      case 'connection.accepted':
        return 'accepted your connection request';
      // Stage 5: community notifications
      case 'community.invite_sent':
        return 'invited you to join a community';
      case 'community.invite_accepted':
        return 'accepted your community invitation';
      case 'community.join_approved':
        return 'approved your request to join';
      case 'community.join_declined':
        return 'declined your request to join';
      case 'community.role_changed':
        return 'changed your community role';
      // Stage 6: events
      case 'event.created':
        return 'posted a new event';
      case 'event.rsvp':
        return 'is attending your event';
      case 'event.updated':
        return "updated an event you're attending";
      case 'event.cancelled':
        return 'cancelled an event you were attending';
      case 'event.reminder':
        return "an event you're attending starts soon";
      // Stage 7: jobs
      case 'application.submitted':
        return 'applied to your job';
      // Stage 8: recruiter panel
      case 'job.published':
        return 'posted a new job';
      case 'job.updated':
        return 'updated a job you applied to';
      case 'job.deleted':
        return 'closed a job you applied to';
      case 'application.status_changed':
        return 'updated your application status';
      case 'interview.scheduled':
        return 'scheduled an interview with you';
      case 'interview.cancelled':
        return 'cancelled your interview';
      // Stage 9: work section
      case 'work.vouched':
        return 'vouched for your work';
      case 'work.recruiter_viewed':
        return 'Recruiters viewed your work';
      // Stage 10: account data export (actor-less; download URL in payload)
      case 'account.export_ready':
        return 'Your data export is ready';
      // Vinden V1: verification completed (actor-less; scores in payload)
      // Verification decides whether the work publishes at all, so the two
      // outcomes read very differently to the author.
      case 'work.verification.completed':
        return (payload as { verified?: boolean })?.verified
          ? 'Your work is verified and now live'
          : 'Your work didn’t pass verification — update it to publish';
      case 'work.verification.failed':
        return 'We couldn’t verify your work — update it to publish';
      default:
        return `New activity: ${eventType}`;
    }
  }

  private mapCategory(eventType: string): NotificationCategory {
    // Stage 7: jobs/applications/résumés have no dedicated tab (README fixes the
    // four) — bucket under activities. Checked ABOVE the generic prefix rules so
    // `job.*` never falls through to another category (WS0.2 note).
    if (
      eventType.startsWith('application') ||
      eventType.startsWith('job') ||
      eventType.startsWith('resume') ||
      // Stage 8: company + interview notifications have no dedicated tab either.
      eventType.startsWith('company') ||
      eventType.startsWith('interview') ||
      // Stage 9: work.* (vouches, recruiter-view) have no dedicated tab either.
      eventType.startsWith('work')
    ) {
      return 'activities';
    }
    // community.* has no dedicated notification tab in the README — bucket it
    // under activities (checked before the connection/user prefix rules).
    if (eventType.startsWith('community')) return 'activities';
    if (eventType.startsWith('post') || eventType.startsWith('comment')) return 'activities';
    if (eventType.startsWith('connection') || eventType.startsWith('user')) return 'connections';
    if (eventType.startsWith('event')) return 'events';
    if (eventType.startsWith('mention')) return 'mentions';
    return 'activities';
  }

  /**
   * Maps a NotificationCategory to the corresponding boolean field
   * on UserNotificationSettings. Returns true if no specific field exists
   * (i.e., 'activities' has no dedicated toggle — only allEnabled gates it).
   */
  private isCategoryEnabled(
    settings: {
      newFollowers: boolean;
      newConnections: boolean;
      mentions: boolean;
      events: boolean;
    },
    category: NotificationCategory,
  ): boolean {
    switch (category) {
      case 'connections':
        return settings.newConnections;
      case 'events':
        return settings.events;
      case 'mentions':
        return settings.mentions;
      case 'activities':
        return true; // gated only by allEnabled
      default:
        return true;
    }
  }
}
