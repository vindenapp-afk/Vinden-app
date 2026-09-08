import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging';
import { ContentModule } from '../content';
import { FeedModule } from '../feed';
import { EventsModule } from '../events';
import { CommunitiesController } from './communities.controller';
import { AdminController } from './admin.controller';
import { CommunitiesService } from './communities.service';
import { MembershipService } from './membership.service';
import { InvitesService } from './invites.service';
import { ModerationService } from './moderation.service';
import { CommunityAnalyticsService } from './community-analytics.service';

/**
 * Stage 5: Communities (full module). Built on Stage-2 Communities-core.
 * Imports MessagingModule (invites ride Hatch DMs) and ContentModule (moderator
 * removal reuses the content soft-delete path). Prisma, EventDispatcher, and
 * the BullMQ queues are global. FeedModule is imported for the community feed
 * (WS6.3).
 */
@Module({
  imports: [MessagingModule, ContentModule, FeedModule, EventsModule],
  controllers: [CommunitiesController, AdminController],
  providers: [
    CommunitiesService,
    MembershipService,
    InvitesService,
    ModerationService,
    CommunityAnalyticsService,
  ],
  exports: [CommunitiesService, MembershipService],
})
export class CommunitiesModule {}
