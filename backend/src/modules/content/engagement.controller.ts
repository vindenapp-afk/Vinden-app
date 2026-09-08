import { Controller, Get, Post, Delete, Param, Query, Body } from '@nestjs/common';
import { EngagementService } from './engagement.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { ReactDto, CreateCommentDto, ReportPostDto, ListCommentsDto } from './schemas/post.schema';

/**
 * WS5 — engagement (reactions, comments, reposts, saves, share, report, mute).
 *
 * NOTE: this controller is registered BEFORE ContentController in the module's
 * `controllers` array so the static route `GET /posts/saved` is matched ahead of
 * the parameterized `GET /posts/:id` — otherwise Express would treat "saved" as
 * an id.
 */
@Controller()
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  // --- saved list (must precede posts/:id) ---
  @Get('posts/saved')
  async listSaved(@CurrentUser() user: Principal, @Query('cursor') cursor?: string) {
    return this.engagement.listSaved(user.userId, cursor);
  }

  // --- reactions ---
  @Post('posts/:id/react')
  async react(@CurrentUser() user: Principal, @Param('id') id: string, @Body() body: ReactDto) {
    return this.engagement.react(user.userId, id, body);
  }

  @Delete('posts/:id/react')
  async unreact(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.unreact(user.userId, id);
  }

  // --- comments ---
  @Post('posts/:id/comments')
  async addComment(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: CreateCommentDto,
  ) {
    return this.engagement.addComment(user.userId, id, body);
  }

  @Get('posts/:id/comments')
  async listComments(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Query() query: ListCommentsDto,
  ) {
    return this.engagement.listComments(user.userId, id, query);
  }

  @Delete('comments/:id')
  async deleteComment(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.deleteComment(user.userId, id);
  }

  @Post('comments/:id/like')
  async likeComment(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.likeComment(user.userId, id);
  }

  @Delete('comments/:id/like')
  async unlikeComment(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.unlikeComment(user.userId, id);
  }

  // --- repost / save / share ---
  @Post('posts/:id/repost')
  async repost(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.toggleRepost(user.userId, id);
  }

  @Post('posts/:id/save')
  async save(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.toggleSave(user.userId, id);
  }

  @Post('posts/:id/share')
  async share(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.share(user.userId, id);
  }

  // --- report / mute ---
  @Post('posts/:id/report')
  async report(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: ReportPostDto,
  ) {
    return this.engagement.report(user.userId, id, body);
  }

  @Post('comments/:id/report')
  async reportComment(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: ReportPostDto,
  ) {
    return this.engagement.reportComment(user.userId, id, body);
  }

  @Post('posts/:id/mute-author')
  async muteAuthor(@CurrentUser() user: Principal, @Param('id') id: string) {
    return this.engagement.muteAuthor(user.userId, id);
  }

  @Delete('users/:id/mute')
  async unmuteAuthor(@CurrentUser() user: Principal, @Param('id') authorId: string) {
    return this.engagement.unmuteAuthor(user.userId, authorId);
  }
}
