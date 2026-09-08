import { ConflictException, NotFoundException } from '@nestjs/common';
import { RsvpService } from './rsvp.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import {
  createMockEventDispatcher,
  MockEventDispatcher,
} from '../../../test/factories/event-dispatcher-mock.factory';

const H = 60 * 60 * 1000;
const future = (ms: number) => new Date(Date.now() + ms);

function lockedRow(overrides: any = {}) {
  return {
    id: 'evt-1',
    status: 'upcoming',
    startAt: future(24 * H),
    endAt: future(26 * H),
    capacity: null,
    attendeeCount: 0,
    communityId: null,
    creatorId: 'creator',
    title: 'E',
    ...overrides,
  };
}

describe('RsvpService', () => {
  let service: RsvpService;
  let prisma: MockPrismaService;
  let dispatcher: MockEventDispatcher;

  beforeEach(() => {
    prisma = createMockPrismaService();
    dispatcher = createMockEventDispatcher();
    service = new RsvpService(prisma as any, dispatcher as any);
  });

  describe('attend', () => {
    it('succeeds: upserts attending, increments the count, emits event.rsvp', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow()]);
      prisma.eventAttendee.findUnique.mockResolvedValue(null);
      const res = await service.attend('u2', 'evt-1');
      expect(res).toEqual({ attending: true, attendeeCount: 1 });
      expect(prisma.eventAttendee.upsert).toHaveBeenCalled();
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { attendeeCount: { increment: 1 } } }),
      );
      expect(dispatcher.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'event.rsvp' }));
    });

    it('is idempotent when already attending (no increment, no re-notify)', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ attendeeCount: 3 })]);
      prisma.eventAttendee.findUnique.mockResolvedValue({ state: 'attending' });
      const res = await service.attend('u2', 'evt-1');
      expect(res).toEqual({ attending: true, attendeeCount: 3 });
      expect(prisma.eventAttendee.upsert).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('409s when the event is full', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ capacity: 2, attendeeCount: 2 })]);
      prisma.eventAttendee.findUnique.mockResolvedValue(null);
      await expect(service.attend('u2', 'evt-1')).rejects.toThrow(ConflictException);
    });

    it('409s on a past event', async () => {
      prisma.$queryRaw.mockResolvedValue([
        lockedRow({ startAt: future(-4 * H), endAt: future(-2 * H) }),
      ]);
      prisma.eventAttendee.findUnique.mockResolvedValue(null);
      await expect(service.attend('u2', 'evt-1')).rejects.toThrow(ConflictException);
    });

    it('409s on a cancelled event', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ status: 'cancelled' })]);
      await expect(service.attend('u2', 'evt-1')).rejects.toThrow(ConflictException);
    });

    it('404s on a draft event', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ status: 'draft' })]);
      await expect(service.attend('u2', 'evt-1')).rejects.toThrow(NotFoundException);
    });

    it('re-claims a slot after a prior withdrawal (capacity re-checked, slot free)', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ capacity: 2, attendeeCount: 1 })]);
      prisma.eventAttendee.findUnique.mockResolvedValue({ state: 'withdrawn' });
      const res = await service.attend('u2', 'evt-1');
      expect(res.attending).toBe(true);
      expect(prisma.eventAttendee.upsert).toHaveBeenCalled();
    });
  });

  describe('withdraw', () => {
    it('flips attending → withdrawn, decrements, emits event.withdrawn', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ attendeeCount: 4 })]);
      prisma.eventAttendee.findUnique.mockResolvedValue({ state: 'attending' });
      const res = await service.withdraw('u2', 'evt-1');
      expect(res).toEqual({ attending: false, attendeeCount: 3 });
      expect(prisma.event.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { attendeeCount: { decrement: 1 } } }),
      );
      expect(dispatcher.emit).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'event.withdrawn' }),
      );
    });

    it('double-withdraw is an idempotent no-op', async () => {
      prisma.$queryRaw.mockResolvedValue([lockedRow({ attendeeCount: 4 })]);
      prisma.eventAttendee.findUnique.mockResolvedValue({ state: 'withdrawn' });
      const res = await service.withdraw('u2', 'evt-1');
      expect(res).toEqual({ attending: false, attendeeCount: 4 });
      expect(prisma.event.update).not.toHaveBeenCalled();
      expect(dispatcher.emit).not.toHaveBeenCalled();
    });

    it('409s withdrawing from a past event', async () => {
      prisma.$queryRaw.mockResolvedValue([
        lockedRow({ startAt: future(-4 * H), endAt: future(-2 * H) }),
      ]);
      await expect(service.withdraw('u2', 'evt-1')).rejects.toThrow(ConflictException);
    });
  });

  describe('save', () => {
    it('toggles a bookmark on', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'evt-1',
        status: 'upcoming',
        communityId: null,
        creatorId: 'creator',
      });
      prisma.eventSave.findUnique.mockResolvedValue(null);
      const res = await service.save('u2', 'evt-1');
      expect(res).toEqual({ saved: true });
      expect(prisma.eventSave.create).toHaveBeenCalled();
    });

    it('toggles a bookmark off', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'evt-1',
        status: 'past',
        communityId: null,
        creatorId: 'creator',
      });
      prisma.eventSave.findUnique.mockResolvedValue({ eventId: 'evt-1', userId: 'u2' });
      const res = await service.save('u2', 'evt-1');
      expect(res).toEqual({ saved: false });
      expect(prisma.eventSave.delete).toHaveBeenCalled();
    });

    it('404s saving a draft', async () => {
      prisma.event.findFirst.mockResolvedValue({
        id: 'evt-1',
        status: 'draft',
        communityId: null,
        creatorId: 'creator',
      });
      await expect(service.save('u2', 'evt-1')).rejects.toThrow(NotFoundException);
    });
  });
});
