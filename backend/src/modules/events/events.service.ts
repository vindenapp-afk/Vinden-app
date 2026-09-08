import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, Event } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { withTransaction } from '../../lib/db/transaction.helper';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { DelayedJobHelper } from '../../lib/queue/delayed-job.helper';
import { generateId } from '../../lib/db/id.helper';
import {
  EVENT_GO_LIVE_JOB,
  EVENT_GO_PAST_JOB,
  EVENT_REMINDER_JOB,
} from '../../lib/queue/job-names';
import {
  assertCanCreateCommunityEvent,
  getActiveCommunityRole,
} from '../../lib/community/membership';
import { effectiveStatus } from '../../lib/events/visibility';
import { assertRecruiter } from '../../lib/company-access';
import { ContentService } from '../content';
import { DiscoveryService } from './discovery.service';
import { CreateEventDto, UpdateEventDto } from './schemas/event.schema';

type Tx = Prisma.TransactionClient;

/** Fields whose change notifies attendees (arch §13: "notify on major change"). */
const MAJOR_FIELDS = ['startAt', 'endAt', 'venue', 'meetingUrl'] as const;

const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly delayedJobs: DelayedJobHelper,
    private readonly content: ContentService,
    private readonly discovery: DiscoveryService,
  ) {}

  // ---- Create / publish --------------------------------------------------

  async create(userId: string, dto: CreateEventDto) {
    if (dto.communityId) {
      await assertCanCreateCommunityEvent(this.prisma, dto.communityId, userId);
    }
    if (dto.companyId) {
      await this.assertCompanyRecruiter(dto.companyId, userId);
    }
    await this.assertPoster(userId, dto.posterMediaId);

    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    const published = dto.status === 'published';

    const eventId = generateId();
    await withTransaction(this.prisma, async (tx) => {
      await tx.event.create({
        data: {
          id: eventId,
          creatorId: userId,
          communityId: dto.communityId ?? null,
          companyId: dto.companyId ?? null,
          title: dto.title,
          description: dto.description ?? null,
          posterMediaId: dto.posterMediaId ?? null,
          startAt,
          endAt,
          timezone: dto.timezone,
          venue: dto.venue ?? null,
          meetingUrl: dto.meetingUrl ?? null,
          language: dto.language ?? null,
          category: dto.category,
          eventType: dto.eventType,
          priceType: dto.priceType,
          capacity: dto.capacity ?? null,
          status: published ? 'upcoming' : 'draft',
        },
      });
      await this.writeChildren(tx, eventId, dto);
      if (published) {
        const postId = await this.content.createEventCard(tx, userId, dto.communityId);
        await tx.event.update({ where: { id: eventId }, data: { postId } });
      }
    });

    if (published) {
      await this.emitCreated(
        eventId,
        userId,
        dto.title,
        dto.communityId ?? null,
        dto.companyId ?? null,
      );
      await this.scheduleLifecycleJobs(eventId, startAt, endAt);
    }
    return this.discovery.getDetail(userId, eventId);
  }

  async publish(userId: string, eventId: string) {
    const event = await this.requireEvent(eventId);
    if (event.creatorId !== userId) {
      throw new ForbiddenException('Only the creator can publish this event');
    }
    if (event.status !== 'draft') {
      throw new ConflictException('Only draft events can be published');
    }
    if (event.startAt.getTime() <= Date.now()) {
      throw new BadRequestException('startAt must be in the future to publish');
    }

    await withTransaction(this.prisma, async (tx) => {
      const postId = await this.content.createEventCard(tx, userId, event.communityId);
      await tx.event.update({
        where: { id: eventId },
        data: { postId, status: 'upcoming' },
      });
    });

    await this.emitCreated(eventId, userId, event.title, event.communityId, event.companyId);
    await this.scheduleLifecycleJobs(eventId, event.startAt, event.endAt);
    return this.discovery.getDetail(userId, eventId);
  }

  // ---- Edit --------------------------------------------------------------

  async update(userId: string, eventId: string, dto: UpdateEventDto) {
    const event = await this.requireEvent(eventId);
    await this.assertCanManage(event, userId);
    if (event.status === 'cancelled') {
      throw new ConflictException('A cancelled event cannot be edited');
    }
    if (effectiveStatus(event) === 'past') {
      throw new ForbiddenException('A past event cannot be edited');
    }
    if (dto.posterMediaId) await this.assertPoster(userId, dto.posterMediaId);
    if (dto.companyId) await this.assertCompanyRecruiter(dto.companyId, userId);

    const newStart = dto.startAt ? new Date(dto.startAt) : event.startAt;
    const newEnd = dto.endAt ? new Date(dto.endAt) : event.endAt;
    if (newEnd.getTime() <= newStart.getTime()) {
      throw new UnprocessableEntityException('endAt must be after startAt');
    }
    if (dto.capacity != null && dto.capacity < event.attendeeCount) {
      throw new UnprocessableEntityException('capacity_below_attendance');
    }

    const changedFields = this.majorChanges(event, dto, newStart, newEnd);
    const timeChanged = changedFields.includes('startAt') || changedFields.includes('endAt');

    await withTransaction(this.prisma, async (tx) => {
      await tx.event.update({
        where: { id: eventId },
        data: {
          title: dto.title ?? undefined,
          description: dto.description === undefined ? undefined : dto.description,
          startAt: dto.startAt ? newStart : undefined,
          endAt: dto.endAt ? newEnd : undefined,
          timezone: dto.timezone ?? undefined,
          venue: dto.venue === undefined ? undefined : dto.venue,
          meetingUrl: dto.meetingUrl === undefined ? undefined : dto.meetingUrl,
          language: dto.language === undefined ? undefined : dto.language,
          category: dto.category ?? undefined,
          eventType: dto.eventType ?? undefined,
          priceType: dto.priceType ?? undefined,
          capacity: dto.capacity === undefined ? undefined : dto.capacity,
          posterMediaId: dto.posterMediaId === undefined ? undefined : dto.posterMediaId,
          companyId: dto.companyId === undefined ? undefined : dto.companyId,
        },
      });
      await this.rewriteChildren(tx, eventId, dto);
    });

    // Drafts stay silent — no events, no scheduled jobs (§WS3.3).
    if (event.status !== 'draft') {
      if (timeChanged) {
        await this.rescheduleLifecycleJobs(eventId, newStart, newEnd);
      }
      await this.dispatcher.emit(
        createDomainEvent('event.updated', 'event', eventId, userId, {
          eventId,
          eventTitle: dto.title ?? event.title,
          communityId: event.communityId,
          changedFields,
        }),
      );
    }
    return this.discovery.getDetail(userId, eventId);
  }

  // ---- Cancel ------------------------------------------------------------

  async cancel(userId: string, eventId: string) {
    const event = await this.requireEvent(eventId);
    await this.assertCanManage(event, userId);
    // Idempotent + terminal.
    if (event.status === 'cancelled') {
      return this.discovery.getDetail(userId, eventId);
    }

    await this.prisma.event.update({
      where: { id: eventId },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });

    if (event.status !== 'draft') {
      await this.dispatcher.emit(
        createDomainEvent('event.cancelled', 'event', eventId, userId, {
          eventId,
          eventTitle: event.title,
          communityId: event.communityId,
        }),
      );
    }
    await this.cancelLifecycleJobs(eventId);
    return this.discovery.getDetail(userId, eventId);
  }

  // ---- Report ------------------------------------------------------------

  async report(userId: string, eventId: string, dto: { reason: string; detail?: string }) {
    return this.discovery.report(userId, eventId, dto);
  }

  // ---- Moderator removal (events barrel — communities-moderation) --------

  /**
   * WS3.5 — moderator remove: cancel semantics (notify attendees if not already
   * cancelled) + soft-delete the event + soft-delete its card, and cancel the
   * lifecycle jobs. Exposed through the barrel for communities-moderation only.
   */
  async moderatorRemoveEvent(moderatorId: string, eventId: string): Promise<void> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) return; // idempotent
    const wasCancelled = event.status === 'cancelled';

    await this.prisma.event.update({
      where: { id: eventId },
      data: {
        deletedAt: new Date(),
        status: 'cancelled',
        cancelledAt: event.cancelledAt ?? new Date(),
      },
    });

    if (event.postId) {
      await this.content.moderatorDeletePost(event.postId, moderatorId);
    }
    if (!wasCancelled && event.status !== 'draft') {
      await this.dispatcher.emit(
        createDomainEvent('event.cancelled', 'event', eventId, moderatorId, {
          eventId,
          eventTitle: event.title,
          communityId: event.communityId,
        }),
      );
    }
    await this.cancelLifecycleJobs(eventId);
  }

  // ---- Lifecycle delegates (called by SchedulerWorker) -------------------

  /** `upcoming → live` at start_at; the WHERE is the idempotency guard. */
  async goLive(eventId: string): Promise<void> {
    await this.prisma.event.updateMany({
      where: { id: eventId, status: 'upcoming', deletedAt: null },
      data: { status: 'live' },
    });
  }

  /** `upcoming|live → past` at end_at. */
  async goPast(eventId: string): Promise<void> {
    await this.prisma.event.updateMany({
      where: { id: eventId, status: { in: ['upcoming', 'live'] }, deletedAt: null },
      data: { status: 'past' },
    });
  }

  /** Emit `event.reminder` at start_at − 24h; skip if cancelled/deleted/started. */
  async remind(eventId: string): Promise<void> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt || event.status === 'cancelled' || event.status === 'draft') {
      return;
    }
    if (event.startAt.getTime() <= Date.now()) return; // already started
    await this.dispatcher.emit(
      createDomainEvent('event.reminder', 'event', eventId, null, {
        eventId,
        eventTitle: event.title,
        communityId: event.communityId,
      }),
    );
  }

  // ---- Scheduling --------------------------------------------------------

  // NB: BullMQ forbids ':' in a custom jobId (it is the internal key separator),
  // so the deterministic ids use a hyphen. Still idempotent on re-schedule.
  private async scheduleLifecycleJobs(eventId: string, startAt: Date, endAt: Date): Promise<void> {
    await this.delayedJobs.scheduleAt(EVENT_GO_LIVE_JOB, { eventId }, startAt, `evlive-${eventId}`);
    await this.delayedJobs.scheduleAt(EVENT_GO_PAST_JOB, { eventId }, endAt, `evpast-${eventId}`);
    const remindAt = new Date(startAt.getTime() - REMINDER_LEAD_MS);
    if (remindAt.getTime() > Date.now()) {
      await this.delayedJobs.scheduleAt(
        EVENT_REMINDER_JOB,
        { eventId },
        remindAt,
        `evremind-${eventId}`,
      );
    }
  }

  private async cancelLifecycleJobs(eventId: string): Promise<void> {
    await this.delayedJobs.cancel(`evlive-${eventId}`);
    await this.delayedJobs.cancel(`evpast-${eventId}`);
    await this.delayedJobs.cancel(`evremind-${eventId}`);
  }

  private async rescheduleLifecycleJobs(
    eventId: string,
    startAt: Date,
    endAt: Date,
  ): Promise<void> {
    await this.cancelLifecycleJobs(eventId);
    await this.scheduleLifecycleJobs(eventId, startAt, endAt);
  }

  // ---- Helpers -----------------------------------------------------------

  private async emitCreated(
    eventId: string,
    creatorId: string,
    title: string,
    communityId: string | null,
    companyId: string | null = null,
  ): Promise<void> {
    await this.dispatcher.emit(
      createDomainEvent('event.created', 'event', eventId, creatorId, {
        eventId,
        eventTitle: title,
        communityId,
        companyId, // Stage 8 — followers of this company are notified (WS2.3)
      }),
    );
  }

  /**
   * Stage 8 (WS8.3) — company-event authz via the shared lib (NO CompanyModule
   * import — that would cycle). Company must be live + viewer admin|moderator.
   */
  private async assertCompanyRecruiter(companyId: string, userId: string): Promise<void> {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new UnprocessableEntityException('company_not_found');
    await assertRecruiter(this.prisma, companyId, userId);
  }

  /** Stage 8 (WS4.3) — Overview rail: this company's upcoming published events. */
  async listUpcomingByCompany(companyId: string, limit: number) {
    return this.prisma.event.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: { notIn: ['draft', 'cancelled'] },
        startAt: { gte: new Date() },
      },
      orderBy: { startAt: 'asc' },
      take: limit,
      select: {
        id: true,
        title: true,
        startAt: true,
        endAt: true,
        venue: true,
        posterMediaId: true,
        status: true,
        attendeeCount: true,
      },
    });
  }

  private majorChanges(event: Event, dto: UpdateEventDto, newStart: Date, newEnd: Date): string[] {
    const changed: string[] = [];
    if (dto.startAt && newStart.getTime() !== event.startAt.getTime()) changed.push('startAt');
    if (dto.endAt && newEnd.getTime() !== event.endAt.getTime()) changed.push('endAt');
    if (dto.venue !== undefined && (dto.venue ?? null) !== event.venue) changed.push('venue');
    if (dto.meetingUrl !== undefined && (dto.meetingUrl ?? null) !== event.meetingUrl) {
      changed.push('meetingUrl');
    }
    return changed.filter((f) => (MAJOR_FIELDS as readonly string[]).includes(f));
  }

  private async assertCanManage(event: Event, userId: string): Promise<void> {
    if (event.creatorId === userId) return;
    if (event.communityId) {
      const role = await getActiveCommunityRole(this.prisma, event.communityId, userId);
      if (role === 'admin') return;
    }
    throw new ForbiddenException('You cannot manage this event');
  }

  private async requireEvent(eventId: string): Promise<Event> {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
    });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async assertPoster(userId: string, posterMediaId: string | null | undefined) {
    if (!posterMediaId) return;
    const media = await this.prisma.mediaAsset.findUnique({
      where: { id: posterMediaId },
      select: { ownerUserId: true, kind: true, status: true },
    });
    if (!media || media.ownerUserId !== userId) {
      throw new ForbiddenException('Poster media not found or not owned by you');
    }
    if (media.kind !== 'event_poster') {
      throw new UnprocessableEntityException('Poster media is not an event poster');
    }
    if (media.status !== 'ready') {
      throw new UnprocessableEntityException('Poster media upload is not ready');
    }
  }

  private async writeChildren(tx: Tx, eventId: string, dto: CreateEventDto): Promise<void> {
    if (dto.speakers && dto.speakers.length > 0) {
      await tx.eventSpeaker.createMany({
        data: dto.speakers.map((s, ordinal) => ({
          eventId,
          ordinal,
          name: s.name,
          company: s.company ?? null,
          designation: s.designation ?? null,
          intro: s.intro ?? null,
        })),
      });
    }
    if (dto.guidelines && dto.guidelines.length > 0) {
      await tx.eventGuideline.createMany({
        data: dto.guidelines.map((text, ordinal) => ({ eventId, ordinal, text })),
      });
    }
    if (dto.tags && dto.tags.length > 0) {
      await tx.eventTag.createMany({
        data: [...new Set(dto.tags)].map((tag) => ({ eventId, tag })),
      });
    }
  }

  /** Atomic clear + batch-insert-by-ordinal rewrite (only for provided arrays). */
  private async rewriteChildren(tx: Tx, eventId: string, dto: UpdateEventDto): Promise<void> {
    if (dto.speakers) {
      await tx.eventSpeaker.deleteMany({ where: { eventId } });
      if (dto.speakers.length > 0) {
        await tx.eventSpeaker.createMany({
          data: dto.speakers.map((s, ordinal) => ({
            eventId,
            ordinal,
            name: s.name,
            company: s.company ?? null,
            designation: s.designation ?? null,
            intro: s.intro ?? null,
          })),
        });
      }
    }
    if (dto.guidelines) {
      await tx.eventGuideline.deleteMany({ where: { eventId } });
      if (dto.guidelines.length > 0) {
        await tx.eventGuideline.createMany({
          data: dto.guidelines.map((text, ordinal) => ({ eventId, ordinal, text })),
        });
      }
    }
    if (dto.tags) {
      await tx.eventTag.deleteMany({ where: { eventId } });
      if (dto.tags.length > 0) {
        await tx.eventTag.createMany({
          data: [...new Set(dto.tags)].map((tag) => ({ eventId, tag })),
        });
      }
    }
  }
}
