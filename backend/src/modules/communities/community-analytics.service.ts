import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { MembershipService } from './membership.service';

/**
 * Stage 5 / WS8.2 — analyst panel reads. Pre-aggregated `community_analytics_daily`
 * rows only, plus two explicitly-bounded live queries (top posts / top
 * contributors). The panel NEVER aggregates transactional tables live for the
 * time-series metrics (arch §12.3).
 */
@Injectable()
export class CommunityAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
  ) {}

  async getAnalytics(userId: string, communityId: string, range: '7' | '30' | '90' | 'all') {
    await this.membership.assertCommunityRole(communityId, userId, 'analyst');

    const since = this.sinceDate(range);
    const rows = await this.prisma.communityAnalyticsDaily.findMany({
      where: { communityId, ...(since ? { date: { gte: since } } : {}) },
      orderBy: { date: 'asc' },
      take: 365,
    });

    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { memberCount: true },
    });

    const totals = rows.reduce(
      (acc, r) => {
        acc.membersJoined += r.membersJoined;
        acc.membersLeft += r.membersLeft;
        acc.postsCreated += r.postsCreated;
        acc.reactions += r.reactions;
        acc.comments += r.comments;
        acc.eventsCreated += r.eventsCreated;
        acc.rsvps += r.rsvps;
        return acc;
      },
      {
        membersJoined: 0,
        membersLeft: 0,
        postsCreated: 0,
        reactions: 0,
        comments: 0,
        eventsCreated: 0,
        rsvps: 0,
      },
    );

    // Weekly day-wise activity (0=Sun..6=Sat) + hourly buckets summed over range.
    const dayOfWeek = [0, 0, 0, 0, 0, 0, 0];
    const hourly: Record<string, number> = {};
    let mostActiveDay: { date: string; total: number } | null = null;
    const growthSeries = rows.map((r) => {
      const total =
        r.membersJoined + r.postsCreated + r.reactions + r.comments + r.eventsCreated + r.rsvps;
      const iso = r.date.toISOString().slice(0, 10);
      dayOfWeek[r.date.getUTCDay()] += total;
      const h = (r.hourlyActivity ?? {}) as Record<string, number>;
      for (const [k, v] of Object.entries(h)) hourly[k] = (hourly[k] ?? 0) + (v ?? 0);
      if (!mostActiveDay || total > mostActiveDay.total) mostActiveDay = { date: iso, total };
      return { date: iso, memberCount: r.memberCountSnapshot, activity: total };
    });

    // Peak hours: top 3 hour buckets by count.
    const peakHours = Object.entries(hourly)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([hour, count]) => ({ hour: Number(hour), count }));

    const [topPosts, topContributors] = await Promise.all([
      this.topPosts(communityId, since),
      this.topContributors(communityId, since),
    ]);

    return {
      range,
      formula: 'hour_buckets_v0', // peak-hours formula pending product sign-off
      memberMetrics: {
        currentMemberCount: community?.memberCount ?? 0,
        joined: totals.membersJoined,
        left: totals.membersLeft,
        growthSeries,
      },
      engagement: {
        postsCreated: totals.postsCreated,
        reactions: totals.reactions,
        comments: totals.comments,
        eventsCreated: totals.eventsCreated,
        rsvps: totals.rsvps,
      },
      mostActiveDay,
      peakHours,
      weeklyActivity: dayOfWeek,
      topPosts,
      topContributors,
    };
  }

  /** Live, bounded by the community_id index (documented exception, WS8.2). */
  private async topPosts(communityId: string, since: Date | null) {
    const rows = await this.prisma.post.findMany({
      where: {
        communityId,
        status: 'published',
        deletedAt: null,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      orderBy: [{ likeCount: 'desc' }, { commentCount: 'desc' }],
      take: 5,
      select: {
        id: true,
        contentText: true,
        likeCount: true,
        commentCount: true,
        authorId: true,
      },
    });
    return rows;
  }

  private async topContributors(communityId: string, since: Date | null) {
    const rows = await this.prisma.post.groupBy({
      by: ['authorId'],
      where: {
        communityId,
        status: 'published',
        deletedAt: null,
        ...(since ? { createdAt: { gte: since } } : {}),
      },
      _count: { _all: true },
      orderBy: { _count: { authorId: 'desc' } },
      take: 5,
    });
    return rows.map((r) => ({ userId: r.authorId, postCount: r._count._all }));
  }

  private sinceDate(range: '7' | '30' | '90' | 'all'): Date | null {
    if (range === 'all') return null;
    const days = Number(range);
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - days);
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }
}
