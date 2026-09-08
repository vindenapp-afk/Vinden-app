import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventsService } from './events.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

const future = (ms: number) => new Date(Date.now() + ms);
const H = 60 * 60 * 1000;
const D = 24 * H;

function baseCreateDto(overrides: any = {}) {
  return {
    title: 'My Event',
    startAt: future(7 * D).toISOString(),
    endAt: future(7 * D + 2 * H).toISOString(),
    timezone: 'Asia/Kolkata',
    venue: 'Hall A',
    category: 'technology',
    eventType: 'workshop',
    priceType: 'free',
    status: 'published',
    ...overrides,
  };
}

describe('EventsService', () => {
  let service: EventsService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;
  let delayedJobs: { scheduleAt: jest.Mock; cancel: jest.Mock };
  let content: { createEventCard: jest.Mock; moderatorDeletePost: jest.Mock };
  let discovery: { getDetail: jest.Mock; report: jest.Mock };

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    delayedJobs = { scheduleAt: jest.fn(), cancel: jest.fn() };
    content = {
      createEventCard: jest.fn().mockResolvedValue('post-1'),
      moderatorDeletePost: jest.fn(),
    };
    discovery = { getDetail: jest.fn().mockResolvedValue({ id: 'evt-1' }), report: jest.fn() };
    service = new EventsService(
      prisma as any,
      dispatcher as any,
      delayedJobs as any,
      content as any,
      discovery as any,
    );
  });

  describe('create', () => {
    it('publishes a standalone event: links exactly one card + schedules 3 lifecycle jobs + emits event.created', async () => {
      await service.create('u1', baseCreateDto() as any);

      expect(content.createEventCard).toHaveBeenCalledTimes(1);
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ postId: 'post-1' }) }),
      );
      expect(delayedJobs.scheduleAt).toHaveBeenCalledTimes(3); // live + past + reminder
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'event.created' }),
      );
    });

    it('draft: writes no card, emits nothing, schedules nothing', async () => {
      await service.create('u1', baseCreateDto({ status: 'draft' }) as any);
      expect(content.createEventCard).not.toHaveBeenCalled();
      expect(delayedJobs.scheduleAt).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('skips the reminder job when publish happens inside the 24h window', async () => {
      await service.create(
        'u1',
        baseCreateDto({
          startAt: future(2 * H).toISOString(),
          endAt: future(4 * H).toISOString(),
        }) as any,
      );
      // live + past only — reminder instant is already in the past.
      expect(delayedJobs.scheduleAt).toHaveBeenCalledTimes(2);
    });

    it('runs the community gate when communityId is present', async () => {
      prisma.community.findFirst.mockResolvedValue({
        eventsEnabled: true,
        eventAccess: 'everyone',
      });
      prisma.communityMember.findUnique.mockResolvedValue({ role: 'member', status: 'active' });
      await service.create('u1', baseCreateDto({ communityId: 'c1' }) as any);
      expect(prisma.community.findFirst).toHaveBeenCalled();
      expect(content.createEventCard).toHaveBeenCalledWith(expect.anything(), 'u1', 'c1');
    });

    it('rejects a poster of the wrong media kind', async () => {
      prisma.mediaAsset.findUnique.mockResolvedValue({
        ownerUserId: 'u1',
        kind: 'post_media',
        status: 'ready',
      });
      await expect(
        service.create('u1', baseCreateDto({ posterMediaId: 'm1' }) as any),
      ).rejects.toThrow(UnprocessableEntityException);
    });
  });

  describe('update', () => {
    const existing = {
      id: 'evt-1',
      creatorId: 'u1',
      communityId: null,
      status: 'upcoming',
      startAt: future(7 * D),
      endAt: future(7 * D + 2 * H),
      venue: 'Hall A',
      meetingUrl: null,
      attendeeCount: 5,
      title: 'Old',
    };

    it('rejects lowering capacity below current attendance (422)', async () => {
      prisma.event.findFirst.mockResolvedValue({ ...existing });
      await expect(service.update('u1', 'evt-1', { capacity: 3 } as any)).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('emits event.updated with changedFields for a major (venue) change', async () => {
      prisma.event.findFirst.mockResolvedValue({ ...existing });
      await service.update('u1', 'evt-1', { venue: 'New Hall' } as any);
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'event.updated',
          payload: expect.objectContaining({ changedFields: ['venue'] }),
        }),
      );
    });

    it('emits event.updated with empty changedFields for a cosmetic (title) edit', async () => {
      prisma.event.findFirst.mockResolvedValue({ ...existing });
      await service.update('u1', 'evt-1', { title: 'New Title' } as any);
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'event.updated',
          payload: expect.objectContaining({ changedFields: [] }),
        }),
      );
    });

    it('reschedules lifecycle jobs on a time change', async () => {
      prisma.event.findFirst.mockResolvedValue({ ...existing });
      await service.update('u1', 'evt-1', { startAt: future(6 * D).toISOString() } as any);
      expect(delayedJobs.cancel).toHaveBeenCalledTimes(3);
      expect(delayedJobs.scheduleAt).toHaveBeenCalled();
    });

    it('403s a stranger; 403s a past event; 409s a cancelled event', async () => {
      prisma.event.findFirst.mockResolvedValueOnce({ ...existing });
      await expect(service.update('stranger', 'evt-1', { title: 'x' } as any)).rejects.toThrow(
        ForbiddenException,
      );

      prisma.event.findFirst.mockResolvedValueOnce({
        ...existing,
        startAt: future(-2 * D),
        endAt: future(-2 * D + 2 * H),
      });
      await expect(service.update('u1', 'evt-1', { title: 'x' } as any)).rejects.toThrow(
        ForbiddenException,
      );

      prisma.event.findFirst.mockResolvedValueOnce({ ...existing, status: 'cancelled' });
      await expect(service.update('u1', 'evt-1', { title: 'x' } as any)).rejects.toThrow(
        ConflictException,
      );
    });

    it('allows a community admin to edit a community event', async () => {
      prisma.event.findFirst.mockResolvedValue({ ...existing, communityId: 'c1' });
      prisma.communityMember.findUnique.mockResolvedValue({ role: 'admin', status: 'active' });
      await service.update('admin-user', 'evt-1', { title: 'x' } as any);
      expect(prisma.event.update).toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('is idempotent for an already-cancelled event (no emit, no update)', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'evt-1',
        creatorId: 'u1',
        communityId: null,
        status: 'cancelled',
        startAt: future(D),
        endAt: future(D + H),
      });
      await service.cancel('u1', 'evt-1');
      expect(prisma.event.update).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('cancels + emits event.cancelled + cancels the 3 jobs', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'evt-1',
        creatorId: 'u1',
        communityId: null,
        status: 'upcoming',
        startAt: future(D),
        endAt: future(D + H),
        title: 'E',
      });
      await service.cancel('u1', 'evt-1');
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'cancelled' }) }),
      );
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'event.cancelled' }),
      );
      expect(delayedJobs.cancel).toHaveBeenCalledTimes(3);
    });

    it('404s a missing event', async () => {
      prisma.event.findFirst.mockResolvedValue(null);
      await expect(service.cancel('u1', 'evt-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('moderatorRemoveEvent', () => {
    it('soft-deletes the event + card, cancels jobs, and notifies attendees when not already cancelled', async () => {
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'upcoming',
        deletedAt: null,
        cancelledAt: null,
        postId: 'post-1',
        communityId: 'c1',
        title: 'E',
      });
      await service.moderatorRemoveEvent('mod-1', 'evt-1');
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
      );
      expect(content.moderatorDeletePost).toHaveBeenCalledWith('post-1', 'mod-1');
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'event.cancelled' }),
      );
      expect(delayedJobs.cancel).toHaveBeenCalledTimes(3);
    });

    it('is a no-op for an already-deleted event', async () => {
      prisma.event.findUnique.mockResolvedValue({ id: 'evt-1', deletedAt: new Date() });
      await service.moderatorRemoveEvent('mod-1', 'evt-1');
      expect(prisma.event.update).not.toHaveBeenCalled();
    });
  });

  describe('lifecycle delegates', () => {
    it('goLive flips only upcoming rows (WHERE-guarded idempotency)', async () => {
      await service.goLive('evt-1');
      expect(prisma.event.updateMany).toHaveBeenCalledWith({
        where: { id: 'evt-1', status: 'upcoming', deletedAt: null },
        data: { status: 'live' },
      });
    });

    it('remind skips a cancelled event', async () => {
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'cancelled',
        deletedAt: null,
      });
      await service.remind('evt-1');
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('remind emits event.reminder for a live-in-future event', async () => {
      prisma.event.findUnique.mockResolvedValue({
        id: 'evt-1',
        status: 'upcoming',
        deletedAt: null,
        startAt: future(D),
        title: 'E',
        communityId: null,
      });
      await service.remind('evt-1');
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'event.reminder' }),
      );
    });
  });
});
