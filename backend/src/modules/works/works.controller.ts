import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ZodValidationPipe } from 'nestjs-zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { VouchesService } from './vouches.service';
import { WorkSocialService } from './work-social.service';
import { SharesService } from './shares.service';
import { WorkEngagementService } from './engagement.service';
import { WorkFeedService } from './work-feed.service';
import { WorkAnalyticsService } from './work-analytics.service';
import {
  createVouchSchema,
  CreateVouchDto,
  listVouchesSchema,
  ListVouchesDto,
} from './schemas/vouch.schema';
import {
  putWorkSkillsSchema,
  PutWorkSkillsDto,
  putWorkIntentsSchema,
  PutWorkIntentsDto,
  patchIntentStatusSchema,
  PatchIntentStatusDto,
} from './schemas/intent.schema';
import { shareWorkSchema, ShareWorkDto } from './schemas/share.schema';
import {
  recordViewSchema,
  RecordViewDto,
  recordLinkClickSchema,
  RecordLinkClickDto,
} from './schemas/engagement.schema';
import { workFeedQuerySchema, WorkFeedQueryDto } from './schemas/work-feed.schema';

/**
 * Stage 9 — Work Section social/engagement REST surface (behind global auth +
 * onboarding). No controller prefix: routes span `/works`,
 * `/users/:id/vouches-received`, and `/me/work-analytics`. Literal `works/feed`
 * is declared before the `works/:postId/...` routes (different segment depth, so
 * no real conflict — declared first defensively).
 */
@Controller()
export class WorksController {
  constructor(
    private readonly vouches: VouchesService,
    private readonly social: WorkSocialService,
    private readonly shares: SharesService,
    private readonly engagement: WorkEngagementService,
    private readonly workFeed: WorkFeedService,
    private readonly analytics: WorkAnalyticsService,
  ) {}

  // ---- Ranked feed ----
  @Get('works/feed')
  feed(
    @CurrentUser() user: Principal,
    @Query(new ZodValidationPipe(workFeedQuerySchema)) query: WorkFeedQueryDto,
  ) {
    return this.workFeed.feed(user.userId, query);
  }

  // ---- Profile analytics aggregate ----
  @Get('me/work-analytics')
  myAnalytics(@CurrentUser() user: Principal) {
    return this.analytics.getProfileAnalytics(user.userId);
  }

  // ---- Micro-references (public) ----
  @Get('users/:userId/vouches-received')
  vouchesReceived(@Param('userId') userId: string) {
    return this.vouches.vouchSummaryForUser(userId);
  }

  // ---- Vouches ----
  @Post('works/:postId/vouches')
  @RateLimit('vouch')
  vouch(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(createVouchSchema)) body: CreateVouchDto,
  ) {
    return this.vouches.vouch(user.userId, postId, body);
  }

  @Delete('works/:postId/vouches/:skill')
  withdrawVouch(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Param('skill') skill: string,
  ) {
    return this.vouches.withdraw(user.userId, postId, skill);
  }

  @Get('works/:postId/vouches')
  listVouches(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Query(new ZodValidationPipe(listVouchesSchema)) query: ListVouchesDto,
  ) {
    return this.vouches.list(user.userId, postId, query);
  }

  // ---- Skills & intents (post-window, owner-only, edit-window-EXEMPT) ----
  @Put('works/:postId/skills')
  setSkills(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(putWorkSkillsSchema)) body: PutWorkSkillsDto,
  ) {
    return this.social.setSkills(postId, user.userId, body);
  }

  @Put('works/:postId/intents')
  setIntents(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(putWorkIntentsSchema)) body: PutWorkIntentsDto,
  ) {
    return this.social.setIntents(postId, user.userId, body);
  }

  @Patch('works/:postId/intents/:intentId')
  setIntentStatus(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Param('intentId') intentId: string,
    @Body(new ZodValidationPipe(patchIntentStatusSchema)) body: PatchIntentStatusDto,
  ) {
    return this.social.setIntentStatus(postId, intentId, user.userId, body.status);
  }

  // ---- Community sharing ----
  @Post('works/:postId/share')
  share(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(shareWorkSchema)) body: ShareWorkDto,
  ) {
    return this.shares.share(user.userId, postId, body);
  }

  @Delete('works/:postId/share/:communityId')
  unshare(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Param('communityId') communityId: string,
  ) {
    return this.shares.unshare(user.userId, postId, communityId);
  }

  @Get('works/:postId/shares')
  listShares(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.shares.listShares(user.userId, postId);
  }

  // ---- Engagement capture (variable 201/204) ----
  @Post('works/:postId/view')
  @RateLimit('engagement')
  async view(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(recordViewSchema)) body: RecordViewDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.engagement.recordView(user.userId, postId, body);
    res.status(result.counted ? 201 : 204);
    return result.counted ? result : undefined;
  }

  @Post('works/:postId/link-click')
  @RateLimit('engagement')
  async linkClick(
    @CurrentUser() user: Principal,
    @Param('postId') postId: string,
    @Body(new ZodValidationPipe(recordLinkClickSchema)) body: RecordLinkClickDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.engagement.recordLinkClick(user.userId, postId, body);
    res.status(result.counted ? 201 : 204);
    return result.counted ? result : undefined;
  }

  // ---- Creator analytics (owner-only) ----
  @Get('works/:postId/analytics')
  workAnalytics(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.analytics.getWorkAnalytics(user.userId, postId);
  }
}
