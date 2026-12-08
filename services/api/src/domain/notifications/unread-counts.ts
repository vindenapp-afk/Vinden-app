import { PrismaService } from '../../infra/db/prisma.service';

/** SQL is authoritative: cache eviction and duplicate read requests cannot corrupt badges. */
export async function unreadCounts(prisma: PrismaService, userId: string) {
  const groups = await prisma.notification.groupBy({
    by: ['category'],
    where: { recipientId: userId, isRead: false },
    _count: { _all: true },
  });
  const counts: Record<'all' | 'activities' | 'mentions', number> = { all: 0, activities: 0, mentions: 0 };
  for (const group of groups) {
    counts[group.category] = group._count._all;
    counts.all += group._count._all;
  }
  return counts;
}
