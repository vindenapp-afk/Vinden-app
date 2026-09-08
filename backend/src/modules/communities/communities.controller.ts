import { Controller, Get, Post, Delete, Param, Query, Body } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SkipOnboardingCheck } from '../../common/decorators/skip-onboarding.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { CommunitiesService } from './communities.service';
import { MembershipService } from './membership.service';
import { InvitesService } from './invites.service';
import { ModerationService } from './moderation.service';
import { FeedService } from '../feed';
import { HomeFeedQueryDto } from '../feed/schemas/feed.schema';
import {
  createCommunitySchema,
  CreateCommunityInput,
  ListMembersDto,
} from './schemas/community.schema';
import { InviteDto, LeaveDto } from './schemas/membership.schema';
import { ReportMemberDto } from './schemas/moderation.schema';

/**
 * Stage 5 — public communities surface: discovery, membership, invites inbox.
 * Admin/moderator/analyst panel routes live in AdminController.
 *
 * Route order matters (Express matches in declaration order): the literal
 * `recommended` / `mine` / `invites` GETs are declared before `:id`.
 */
@Controller()
export class CommunitiesController {
  constructor(
    private readonly communities: CommunitiesService,
    private readonly membership: MembershipService,
    private readonly invites: InvitesService,
    private readonly moderation: ModerationService,
    private readonly feed: FeedService,
  ) {}

  @Post('communities')
  async create(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(createCommunitySchema)) body: CreateCommunityInput,
  ) {
    return this.communities.create(user.userId, body);
  }

  // Consumed by the onboarding "Join Communities" step (runs pre-completion).
  @Get('communities/recommended')
  @SkipOnboardingCheck()
  async recommended(@CurrentUser() user: Principal) {
    return this.communities.listRecommended(user.userId);
  }

  @Get('communities/mine')
  async mine(@CurrentUser() user: Principal) {
    return this.communities.listMine(user.userId);
  }

  @Get('communities/invites')
  async myInvites(@CurrentUser() user: Principal) {
    return this.invites.listMyInvites(user.userId);
  }

  @Post('communities/invites/:inviteId/accept')
  async acceptInvite(@CurrentUser() user: Principal, @Param('inviteId') inviteId: string) {
    return this.invites.accept(user.userId, inviteId);
  }

  @Post('communities/invites/:inviteId/decline')
  async declineInvite(@CurrentUser() user: Principal, @Param('inviteId') inviteId: string) {
    return this.invites.decline(user.userId, inviteId);
  }

  @Get('communities/:id')
  async detail(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.communities.getDetail(user.userId, id);
  }

  @Get('communities/:id/members')
  async members(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: ListMembersDto,
  ) {
    return this.communities.listMembers(user.userId, id, {
      role: query.role,
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  @Get('communities/:id/feed')
  async communityFeed(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: HomeFeedQueryDto,
  ) {
    // Private communities: content is member-only. Public: open read.
    await this.communities.assertFeedReadable(user.userId, id);
    return this.feed.communityFeed(user.userId, id, query);
  }

  @Post('communities/:id/join')
  async join(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.membership.join(user.userId, id);
  }

  @Post('communities/:id/leave')
  async leave(@CurrentUser() user: Principal, @Param('id') id: string, @Body() body: LeaveDto) {
    return this.membership.leave(user.userId, id, body.reason);
  }

  @Post('communities/:id/invites')
  async sendInvites(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: InviteDto,
  ) {
    return this.invites.invite(user.userId, id, body.inviteeIds);
  }

  @Post('communities/:id/report')
  async reportCommunity(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: ReportMemberDto,
  ) {
    return this.moderation.reportCommunity(user.userId, id, body);
  }

  @Post('communities/:id/members/:userId/report')
  async reportMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Body() body: ReportMemberDto,
  ) {
    return this.moderation.reportMember(user.userId, id, targetUserId, body);
  }
}
