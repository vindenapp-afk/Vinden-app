import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { withTransaction } from '../../lib/db/transaction.helper';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { effectiveStatus, isFull } from '../../lib/events/visibility';
import { isActiveCommunityMember } from '../../lib/community/membership';

interface LockedRow {
  id: string;
  status: string;
  startAt: Date;
  endAt: Date;
  capacity: number | null;
  attendeeCount: number;
  communityId: string | null;
  creatorId: string;
  title: string;
}

/**
 * Stage 6 (WS4) — capacity-safe RSVP/withdraw + saves. The invariant-heavy heart
 * of the stage: every attend/withdraw serializes on a single `SELECT … FOR
 * UPDATE` of the event row, so concurrent RSVPs for the same event can never
 * overbook (different events never contend). The `(event_id, user_id)` PK kills
 * double-RSVP at the constraint; the idempotent path handles benign retries.
 */
@Injectable()
export class RsvpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  private lockSql(eventId: string): Prisma.Sql {
    return Prisma.sql`
      SELECT id, status, start_at AS "startAt", end_at AS "endAt", capacity,
             attendee_count AS "attendeeCount", community_id AS "communityId",
             creator_id AS "creatorId", title
      FROM events WHERE id = ${eventId}::uuid AND deleted_at IS NULL
      FOR UPDATE`;
  }

  async attend(userId: string, eventId: string) {
    const result = await withTransaction(this.prisma, async (tx) => {
      const [ev] = await tx.$queryRaw<LockedRow[]>`${this.lockSql(eventId)}`;
      if (!ev || ev.status === 'draft') throw new NotFoundException('Event not found');
      await this.assertVisible(userId, ev);

      if (ev.status === 'cancelled') throw new ConflictException('Event is cancelled');
      if (effectiveStatus(ev) === 'past') throw new ConflictException('Event has ended');

      const existing = await tx.eventAttendee.findUnique({
        where: { eventId_userId: { eventId, userId } },
      });
      // Already attending ⇒ idempotent success (no increment, no re-notify).
      if (existing?.state === 'attending') {
        return { attendeeCount: ev.attendeeCount, isNew: false, ev };
      }
      // Capacity is checked against the LOCKED count (a freed slot is claimable).
      if (isFull(ev.capacity, ev.attendeeCount)) {
        throw new ConflictException('event_full');
      }
      await tx.eventAttendee.upsert({
        where: { eventId_userId: { eventId, userId } },
        create: { eventId, userId, state: 'attending' },
        update: { state: 'attending' },
      });
      await tx.event.update({
        where: { id: eventId },
        data: { attendeeCount: { increment: 1 } },
      });
      return { attendeeCount: ev.attendeeCount + 1, isNew: true, ev };
    });

    if (result.isNew && result.ev.creatorId !== userId) {
      await this.dispatcher.emit(
        createDomainEvent('event.rsvp', 'event', eventId, userId, {
          eventId,
          eventTitle: result.ev.title,
          communityId: result.ev.communityId,
          targetUserId: result.ev.creatorId,
        }),
      );
    }
    return { attending: true, attendeeCount: result.attendeeCount };
  }

  async withdraw(userId: string, eventId: string) {
    const result = await withTransaction(this.prisma, async (tx) => {
      const [ev] = await tx.$queryRaw<LockedRow[]>`${this.lockSql(eventId)}`;
      if (!ev || ev.status === 'draft') throw new NotFoundException('Event not found');
      if (ev.status === 'cancelled') throw new ConflictException('Event is cancelled');
      if (effectiveStatus(ev) === 'past') throw new ConflictException('Event has ended');

      const existing = await tx.eventAttendee.findUnique({
        where: { eventId_userId: { eventId, userId } },
      });
      // Not attending ⇒ idempotent no-op (double-withdraw ignored).
      if (existing?.state !== 'attending') {
        return { attendeeCount: ev.attendeeCount, isChange: false, ev };
      }
      await tx.eventAttendee.update({
        where: { eventId_userId: { eventId, userId } },
        data: { state: 'withdrawn' },
      });
      await tx.event.update({
        where: { id: eventId },
        data: { attendeeCount: { decrement: 1 } },
      });
      return { attendeeCount: ev.attendeeCount - 1, isChange: true, ev };
    });

    if (result.isChange) {
      await this.dispatcher.emit(
        createDomainEvent('event.withdrawn', 'event', eventId, userId, {
          eventId,
          eventTitle: result.ev.title,
          communityId: result.ev.communityId,
        }),
      );
    }
    return { attending: false, attendeeCount: result.attendeeCount };
  }

  /** Toggle a bookmark. Allowed for any visible non-draft event, including past. */
  async save(userId: string, eventId: string) {
    const event = await this.prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      select: {
        id: true,
        status: true,
        communityId: true,
        creatorId: true,
        startAt: true,
        endAt: true,
      },
    });
    if (!event || event.status === 'draft') throw new NotFoundException('Event not found');
    await this.assertVisible(userId, event as any);

    const existing = await this.prisma.eventSave.findUnique({
      where: { eventId_userId: { eventId, userId } },
    });
    if (existing) {
      await this.prisma.eventSave.delete({ where: { eventId_userId: { eventId, userId } } });
      return { saved: false };
    }
    await this.prisma.eventSave.create({ data: { eventId, userId } });
    return { saved: true };
  }

  /**
   * Community-event RSVP/save requires the same visibility as reading it: a
   * private community admits only active members (public admits everyone;
   * standalone events have no gate). Deleted communities hide their events.
   */
  private async assertVisible(
    userId: string,
    ev: { communityId: string | null; creatorId: string },
  ): Promise<void> {
    if (ev.creatorId === userId) return;
    if (!ev.communityId) return;
    const community = await this.prisma.community.findFirst({
      where: { id: ev.communityId, deletedAt: null },
      select: { visibility: true },
    });
    if (!community) throw new NotFoundException('Event not found');
    if (community.visibility === 'public') return;
    if (await isActiveCommunityMember(this.prisma, ev.communityId, userId)) return;
    throw new NotFoundException('Event not found');
  }
}
