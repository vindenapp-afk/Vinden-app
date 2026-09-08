import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Query,
  Body,
  ForbiddenException,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { CommunitiesService } from './communities.service';
import { MembershipService } from './membership.service';
import { InvitesService } from './invites.service';
import { ModerationService } from './moderation.service';
import { CommunityAnalyticsService } from './community-analytics.service';
import { UpdateCommunityDto, GuidelinesDto, TagsDto } from './schemas/community.schema';
import { SetRolesDto, SetMemberRoleDto, PatchMemberDto } from './schemas/membership.schema';
import { ListReportsDto, ReportActionDto, AnalyticsQueryDto } from './schemas/moderation.schema';

/**
 * Stage 5 — the role-gated panel trio (Admin ⊃ Moderator ⊃ Analyst). Every
 * handler does a contextual role check inside its service (never a global
 * role). Admin edit + roles + members, moderator reports, analyst analytics.
 */
@Controller()
export class AdminController {
  constructor(
    private readonly communities: CommunitiesService,
    private readonly membership: MembershipService,
    private readonly invites: InvitesService,
    private readonly moderation: ModerationService,
    private readonly analytics: CommunityAnalyticsService,
  ) {}

  // ---- Admin: community edit --------------------------------------------

  @Patch('communities/:id')
  async update(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: UpdateCommunityDto,
  ) {
    return this.communities.update(user.userId, id, body);
  }

  @Delete('communities/:id')
  async remove(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.communities.softDelete(user.userId, id);
  }

  @Put('communities/:id/guidelines')
  async setGuidelines(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: GuidelinesDto,
  ) {
    return this.communities.setGuidelines(user.userId, id, body.guidelines);
  }

  @Put('communities/:id/tags')
  async setTags(@CurrentUser() user: Principal, @Param('id') id: string, @Body() body: TagsDto) {
    return this.communities.setTags(user.userId, id, body.tags);
  }

  // ---- Admin: roles & members -------------------------------------------

  @Put('communities/:id/roles')
  async setRoles(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: SetRolesDto,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'admin');
    return this.membership.setRoles(id, body.assignments);
  }

  @Patch('communities/:id/members/:userId/role')
  async setMemberRole(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Body() body: SetMemberRoleDto,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'admin');
    return this.membership.setMemberRole(id, targetUserId, body.role);
  }

  @Patch('communities/:id/members/:userId')
  async patchMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Body() body: PatchMemberDto,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'admin');
    await this.membership.setApprovedPoster(id, targetUserId, body.isApprovedPoster);
    return { ok: true };
  }

  @Post('communities/:id/members/:userId/ban')
  async ban(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
  ) {
    await this.assertCanModerateMember(id, user.userId, targetUserId);
    await this.membership.ban(user.userId, id, targetUserId);
    return { ok: true };
  }

  @Post('communities/:id/members/:userId/unban')
  async unban(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'admin');
    await this.membership.unban(user.userId, id, targetUserId);
    return { ok: true };
  }

  @Delete('communities/:id/members/:userId')
  async removeMember(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'admin');
    await this.membership.remove(user.userId, id, targetUserId);
    return { ok: true };
  }

  // ---- Admin/moderator: join requests -----------------------------------

  @Get('communities/:id/join-requests')
  async joinRequests(@CurrentUser() user: Principal, @Param('id') id: string) {
    await this.membership.assertCommunityRole(id, user.userId, 'moderator');
    return this.membership.listJoinRequests(id);
  }

  @Post('communities/:id/join-requests/:requestId/approve')
  async approve(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('requestId') requestId: string,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'moderator');
    await this.membership.approveJoinRequest(user.userId, id, requestId);
    return { ok: true };
  }

  @Post('communities/:id/join-requests/:requestId/decline')
  async decline(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('requestId') requestId: string,
  ) {
    await this.membership.assertCommunityRole(id, user.userId, 'moderator');
    await this.membership.declineJoinRequest(user.userId, id, requestId);
    return { ok: true };
  }

  // ---- Moderator/admin: invites list & revoke ---------------------------

  @Get('communities/:id/invites')
  async invitesList(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.invites.listCommunityInvites(user.userId, id);
  }

  @Delete('communities/:id/invites/:inviteId')
  async revokeInvite(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('inviteId') inviteId: string,
  ) {
    return this.invites.revoke(user.userId, id, inviteId);
  }

  // ---- Moderator: reports -----------------------------------------------

  @Get('communities/:id/reports')
  async reports(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: ListReportsDto,
  ) {
    return this.moderation.listReports(user.userId, id, {
      entityType: query.entityType,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  @Post('communities/:id/reports/:reportId/action')
  async actionReport(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('reportId') reportId: string,
    @Body() body: ReportActionDto,
  ) {
    return this.moderation.actionReport(user.userId, id, reportId, body.action);
  }

  // ---- Analyst: analytics -----------------------------------------------

  @Get('communities/:id/analytics')
  async analyticsPanel(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analytics.getAnalytics(user.userId, id, query.range);
  }

  // ---- helpers -----------------------------------------------------------

  /**
   * Moderators may ban/remove plain members only; admins may act on anyone
   * (except the last admin, guarded in the service). Self-target rejected.
   */
  private async assertCanModerateMember(
    communityId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<void> {
    if (actorId === targetUserId) {
      throw new ForbiddenException('Use leave to exit a community');
    }
    const actor = await this.membership.getMembership(communityId, actorId);
    if (!actor || actor.status !== 'active') {
      throw new ForbiddenException('You are not an active member of this community');
    }
    const target = await this.membership.getMembership(communityId, targetUserId);
    // Admins can moderate anyone; moderators only plain members.
    if (actor.role === 'admin') return;
    if (actor.role === 'moderator') {
      if (target && (target.role === 'admin' || target.role === 'moderator')) {
        throw new ForbiddenException('Moderators can only act on plain members');
      }
      return;
    }
    throw new ForbiddenException('Requires moderator role in this community');
  }
}
