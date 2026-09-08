import { Module } from '@nestjs/common';
import { ContentModule } from '../content';
import { WorksController } from './works.controller';
import { VouchesService } from './vouches.service';
import { WorkSocialService } from './work-social.service';
import { SharesService } from './shares.service';
import { WorkEngagementService } from './engagement.service';
import { WorkFeedService } from './work-feed.service';
import { WorkAnalyticsService } from './work-analytics.service';

/**
 * Stage 9: Work Section (Social & Engagement Layer). The social layer *around*
 * works — owns writes to `work_vouches`, `work_community_shares`, `work_views`,
 * `work_link_clicks`, `work_daily_stats`. Works themselves stay content-owned
 * (create/edit/blocks); the metadata endpoints (skills/intents) delegate to the
 * content barrel (authz inside the barrel method — the Stage-8 authz-then-barrel
 * pattern), so this module imports ContentModule only. It imports NO other
 * domain module (profile/feed/events/company): recruiter detection reads
 * `company_members` via raw SQL in the capture service (worker-style read-model
 * exception). Prisma, EventDispatcher, and CACHE_REDIS are global.
 *
 * Exports: VouchesService (ProfileModule micro-references) + WorkAnalyticsService
 * (EventsModule's SchedulerWorker rollup delegation — the Stage-6 precedent).
 */
@Module({
  imports: [ContentModule],
  controllers: [WorksController],
  providers: [
    VouchesService,
    WorkSocialService,
    SharesService,
    WorkEngagementService,
    WorkFeedService,
    WorkAnalyticsService,
  ],
  exports: [VouchesService, WorkAnalyticsService],
})
export class WorksModule {}
