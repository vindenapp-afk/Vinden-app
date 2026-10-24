import { NotificationsService } from './notifications.service';

const U = 'user-1';
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n-${i}`, recipientId: U }));

describe('NotificationsService', () => {
  let prisma: { notification: { findMany: jest.Mock; updateMany: jest.Mock }; user: { findMany: jest.Mock } };
  let service: NotificationsService;

  beforeEach(() => {
    prisma = { notification: { findMany: jest.fn(), updateMany: jest.fn() }, user: { findMany: jest.fn().mockResolvedValue([]) } };
    service = new NotificationsService(prisma as never);
  });

  describe('getNotifications', () => {
    it('returns a page of 20 and the 21st row as the next cursor', async () => {
      prisma.notification.findMany.mockResolvedValue(rows(21));
      const res = await service.getNotifications(U);
      expect(res.items).toHaveLength(20);
      expect(res.nextCursor).toBe('n-20');
      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { recipientId: U },
          take: 21,
          cursor: undefined,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
    });

    it('ends the list with a null cursor on the last page', async () => {
      prisma.notification.findMany.mockResolvedValue(rows(3));
      expect(await service.getNotifications(U)).toEqual({
        items: rows(3).map((r) => ({ ...r, actor: null })),
        nextCursor: null,
      });
    });

    it('attaches the actor name and avatar with one batched lookup', async () => {
      prisma.notification.findMany.mockResolvedValue([
        { id: 'n-1', recipientId: U, actorId: 'a-1' },
        { id: 'n-2', recipientId: U, actorId: 'a-1' },
        { id: 'n-3', recipientId: U, actorId: null },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'a-1', username: 'harsh', firstName: 'Harsh', lastName: 'Deep', avatarUrl: 'https://x/a.png' },
      ]);
      const res = await service.getNotifications(U);
      expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
      expect(res.items[0].actor).toEqual({ id: 'a-1', name: 'Harsh Deep', avatarUrl: 'https://x/a.png' });
      expect(res.items[2].actor).toBeNull();
    });

    it('continues from the cursor and filters by category', async () => {
      prisma.notification.findMany.mockResolvedValue([]);
      await service.getNotifications(U, 'mentions' as never, 'all', 'n-20');
      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { recipientId: U, category: 'mentions' }, cursor: { id: 'n-20' } }),
      );
    });

    it.each([
      ['today', 0],
      ['last_7_days', 7],
      ['last_30_days', 30],
    ])('limits %s to rows created since then', async (preset, days) => {
      prisma.notification.findMany.mockResolvedValue([]);
      const before = Date.now();
      await service.getNotifications(U, undefined, preset);
      const since: Date = prisma.notification.findMany.mock.calls[0][0].where.createdAt.gte;
      const expected = new Date(before);
      if (days) expected.setDate(expected.getDate() - days);
      else expected.setHours(0, 0, 0, 0);
      expect(Math.abs(since.getTime() - expected.getTime())).toBeLessThan(5_000);
    });

    it('applies no date filter for "all"', async () => {
      prisma.notification.findMany.mockResolvedValue([]);
      await service.getNotifications(U, undefined, 'all');
      expect(prisma.notification.findMany.mock.calls[0][0].where.createdAt).toBeUndefined();
    });
  });

  describe('markRead', () => {
    it('does nothing for an empty list', async () => {
      expect(await service.markRead(U, [])).toEqual({ success: true });
      expect(prisma.notification.updateMany).not.toHaveBeenCalled();
    });

    it("marks only the caller's own unread rows", async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 2 });
      expect(await service.markRead(U, ['a', 'b', 'c'])).toEqual({ success: true, markedCount: 2 });
      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['a', 'b', 'c'] }, recipientId: U, isRead: false },
        data: { isRead: true },
      });
    });
  });
});
