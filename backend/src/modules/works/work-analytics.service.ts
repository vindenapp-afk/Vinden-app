import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { DomainEvent } from '../../lib/domain/events/event-envelope';

const DAILY_SERIES_DAYS = 30;

/**
 * Stage 9 (WS8) — creator analytics. One coherent design: a single nightly
 * rollup (`work-analytics.rollup`, 03:30) computes yesterday's `work_daily_stats`
 * row per active work from the raw tables via an idempotent upsert (safely
 * re-runnable). No incremental ANALYTICS-queue arms — unique/recruiter views
 * can't be maintained incrementally without the raw table anyway, so all six
 * metrics come from one nightly pass (no split-brain). Free-tier reads only
 * (premium "who viewed"/percentiles are the V2 seam).
 */
@Injectable()
export class WorkAnalyticsService {
  private readonly logger = new Logger(WorkAnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  /**
   * Roll up one calendar day's stats for every work active that day. Idempotent
   * (`ON CONFLICT DO UPDATE`), so redelivery/manual re-runs converge. Then emits
   * `work.recruiter_viewed` for each work with recruiter_views > 0 (deterministic
   * event id per (post, statDate) ⇒ fan-out dedupe absorbs re-runs).
   */
  async rollupDaily(date: Date): Promise<{ statDate: string; rows: number }> {
    const statDate = date.toISOString().slice(0, 10); // YYYY-MM-DD (UTC calendar day)

    await this.prisma.$executeRaw`
      INSERT INTO work_daily_stats (
        post_id, stat_date, views, unique_views, recruiter_views,
        link_clicks, vouches_gained, comments_gained
      )
      SELECT ids.post_id,
             ${statDate}::date,
             COALESCE(v.views, 0),
             COALESCE(v.unique_views, 0),
             COALESCE(v.recruiter_views, 0),
             COALESCE(lc.link_clicks, 0),
             COALESCE(vo.vouches, 0),
             COALESCE(cm.comments, 0)
      FROM (
        SELECT post_id FROM work_views
          WHERE viewed_at >= ${statDate}::date AND viewed_at < ${statDate}::date + interval '1 day'
        UNION
        SELECT post_id FROM work_link_clicks
          WHERE clicked_at >= ${statDate}::date AND clicked_at < ${statDate}::date + interval '1 day'
        UNION
        SELECT post_id FROM work_vouches
          WHERE created_at >= ${statDate}::date AND created_at < ${statDate}::date + interval '1 day'
        UNION
        SELECT c.post_id FROM comments c
          JOIN posts p ON p.id = c.post_id AND p.post_type = 'work'
          WHERE c.deleted_at IS NULL
            AND c.created_at >= ${statDate}::date AND c.created_at < ${statDate}::date + interval '1 day'
      ) ids
      LEFT JOIN (
        SELECT post_id,
               COUNT(*) AS views,
               COUNT(DISTINCT viewer_id) AS unique_views,
               COUNT(*) FILTER (WHERE is_recruiter) AS recruiter_views
        FROM work_views
        WHERE viewed_at >= ${statDate}::date AND viewed_at < ${statDate}::date + interval '1 day'
        GROUP BY post_id
      ) v ON v.post_id = ids.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) AS link_clicks FROM work_link_clicks
        WHERE clicked_at >= ${statDate}::date AND clicked_at < ${statDate}::date + interval '1 day'
        GROUP BY post_id
      ) lc ON lc.post_id = ids.post_id
      LEFT JOIN (
        SELECT post_id, COUNT(*) AS vouches FROM work_vouches
        WHERE created_at >= ${statDate}::date AND created_at < ${statDate}::date + interval '1 day'
        GROUP BY post_id
      ) vo ON vo.post_id = ids.post_id
      LEFT JOIN (
        SELECT c.post_id, COUNT(*) AS comments FROM comments c
        JOIN posts p ON p.id = c.post_id AND p.post_type = 'work'
        WHERE c.deleted_at IS NULL
          AND c.created_at >= ${statDate}::date AND c.created_at < ${statDate}::date + interval '1 day'
        GROUP BY c.post_id
      ) cm ON cm.post_id = ids.post_id
      ON CONFLICT (post_id, stat_date) DO UPDATE SET
        views = EXCLUDED.views,
        unique_views = EXCLUDED.unique_views,
        recruiter_views = EXCLUDED.recruiter_views,
        link_clicks = EXCLUDED.link_clicks,
        vouches_gained = EXCLUDED.vouches_gained,
        comments_gained = EXCLUDED.comments_gained`;

    // Recruiter-view notifications — one per work/day when recruiter_views > 0.
    const recruiterRows = await this.prisma.$queryRaw<
      { post_id: string; author_id: string; recruiter_views: number }[]
    >`
      SELECT s.post_id, p.author_id, s.recruiter_views
      FROM work_daily_stats s
      JOIN posts p ON p.id = s.post_id AND p.deleted_at IS NULL
      WHERE s.stat_date = ${statDate}::date AND s.recruiter_views > 0`;

    for (const row of recruiterRows) {
      const event: DomainEvent = {
        event_id: `recruiterview-${row.post_id}-${statDate}`, // deterministic ⇒ dedupe on re-run
        type: 'work.recruiter_viewed',
        occurred_at: new Date().toISOString(),
        actor_id: null,
        entity_type: 'post',
        entity_id: row.post_id,
        payload: {
          targetUserId: row.author_id,
          count: Number(row.recruiter_views),
          statDate,
        },
      };
      await this.dispatcher.emit(event);
    }

    this.logger.log(`work-analytics.rollup ${statDate}: recruiter events=${recruiterRows.length}`);
    return { statDate, rows: recruiterRows.length };
  }

  /** GET /works/:postId/analytics — owner-only creator dashboard. */
  async getWorkAnalytics(userId: string, postId: string) {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: { postId, post: { postType: 'work', deletedAt: null } },
      select: {
        vouchCount: true,
        viewCount: true,
        post: { select: { authorId: true, commentCount: true } },
      },
    });
    if (!portfolio) throw new NotFoundException('Work not found');
    if (portfolio.post.authorId !== userId) {
      throw new ForbiddenException('You can only view analytics for your own work');
    }

    const [vouchesBySkill, linkClicks, statTotals, daily] = await Promise.all([
      this.prisma.workVouch.groupBy({
        by: ['skill'],
        where: { postId },
        _count: { skill: true },
        orderBy: { _count: { skill: 'desc' } },
      }),
      this.prisma.workLinkClick.count({ where: { postId } }),
      this.prisma.workDailyStat.aggregate({
        where: { postId },
        _sum: { uniqueViews: true, recruiterViews: true },
      }),
      this.prisma.workDailyStat.findMany({
        where: { postId },
        orderBy: { statDate: 'desc' },
        take: DAILY_SERIES_DAYS,
      }),
    ]);

    return {
      // "as of yesterday" for uniqueViews/recruiterViews (from the nightly rollup).
      totals: {
        views: portfolio.viewCount,
        vouchCount: portfolio.vouchCount,
        commentCount: portfolio.post.commentCount,
        linkClicks,
        uniqueViews: statTotals._sum.uniqueViews ?? 0,
        recruiterViews: statTotals._sum.recruiterViews ?? 0,
        vouchesBySkill: vouchesBySkill.map((v) => ({ skill: v.skill, count: v._count.skill })),
      },
      daily: daily.map((d) => ({
        statDate: d.statDate,
        views: d.views,
        uniqueViews: d.uniqueViews,
        recruiterViews: d.recruiterViews,
        linkClicks: d.linkClicks,
        vouchesGained: d.vouchesGained,
        commentsGained: d.commentsGained,
      })),
    };
  }

  /** GET /me/work-analytics — profile aggregate over the caller's works. */
  async getProfileAnalytics(userId: string) {
    const [week, month, trending] = await Promise.all([
      this.prisma.$queryRaw<{ views: bigint; recruiter_views: bigint }[]>`
        SELECT COALESCE(SUM(s.views), 0) AS views,
               COALESCE(SUM(s.recruiter_views), 0) AS recruiter_views
        FROM work_daily_stats s
        JOIN posts p ON p.id = s.post_id AND p.author_id = ${userId}::uuid AND p.deleted_at IS NULL
        WHERE s.stat_date >= (CURRENT_DATE - interval '7 day')`,
      this.prisma.$queryRaw<{ views: bigint }[]>`
        SELECT COALESCE(SUM(s.views), 0) AS views
        FROM work_daily_stats s
        JOIN posts p ON p.id = s.post_id AND p.author_id = ${userId}::uuid AND p.deleted_at IS NULL
        WHERE s.stat_date >= (CURRENT_DATE - interval '30 day')`,
      this.prisma.$queryRaw<{ skill: string }[]>`
        SELECT v.skill
        FROM work_vouches v
        JOIN posts p ON p.id = v.post_id AND p.author_id = ${userId}::uuid AND p.deleted_at IS NULL
        WHERE v.created_at >= (now() - interval '30 day')
        GROUP BY v.skill
        ORDER BY COUNT(*) DESC, v.skill ASC
        LIMIT 1`,
    ]);

    return {
      viewsThisWeek: Number(week[0]?.views ?? 0),
      viewsThisMonth: Number(month[0]?.views ?? 0),
      recruiterViewsThisWeek: Number(week[0]?.recruiter_views ?? 0),
      trendingSkill: trending[0]?.skill ?? null,
    };
  }
}
