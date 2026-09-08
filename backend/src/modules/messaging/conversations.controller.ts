import { Controller, Get, Post, Patch, Delete, Param, Query, Body } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { MessagingService } from './messaging.service';
import { MessageFlowService } from './message-flow.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import {
  createConversationSchema,
  CreateConversationInput,
  ListConversationsDto,
  PatchConversationDto,
  PatchMyParticipantDto,
  AddParticipantsDto,
  PatchParticipantRoleDto,
} from './schemas/conversation.schema';

@Controller()
export class ConversationsController {
  constructor(
    private readonly messaging: MessagingService,
    private readonly flow: MessageFlowService,
  ) {}

  @Post('conversations')
  async create(
    @CurrentUser() user: Principal,
    @Body(new ZodValidationPipe(createConversationSchema)) body: CreateConversationInput,
  ) {
    if (body.type === 'direct') {
      return this.messaging.startDirect(user.userId, body.targetUserId);
    }
    return this.messaging.createGroup(user.userId, body);
  }

  @Get('conversations')
  async inbox(@CurrentUser() user: Principal, @Query() query: ListConversationsDto) {
    return this.flow.listInbox(user.userId, { limit: query.limit, cursor: query.cursor });
  }

  @Get('conversations/unread-counts')
  async unreadCounts(@CurrentUser() user: Principal) {
    return this.flow.getUnreadCounts(user.userId);
  }

  @Get('communities/:id/conversation')
  async communityConversation(@CurrentUser() user: Principal, @Param('id') communityId: string) {
    return this.messaging.resolveCommunityConversation(user.userId, communityId);
  }

  @Patch('conversations/:id')
  async patch(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: PatchConversationDto,
  ) {
    return this.messaging.patchConversation(user.userId, id, body);
  }

  @Patch('conversations/:id/participants/me')
  async patchMyParticipant(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: PatchMyParticipantDto,
  ) {
    return this.messaging.patchMyParticipant(user.userId, id, body);
  }

  @Post('conversations/:id/participants')
  @RateLimit('messaging')
  async addParticipants(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Body() body: AddParticipantsDto,
  ) {
    return this.messaging.addParticipants(user.userId, id, body.userIds);
  }

  @Delete('conversations/:id/participants/:userId')
  async removeParticipant(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
  ) {
    const target = targetUserId === 'me' ? user.userId : targetUserId;
    return this.messaging.removeParticipant(user.userId, id, target);
  }

  @Patch('conversations/:id/participants/:userId/role')
  async setRole(
    @CurrentUser() user: Principal,
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @Body() body: PatchParticipantRoleDto,
  ) {
    return this.messaging.setParticipantRole(user.userId, id, targetUserId, body.role);
  }
}
