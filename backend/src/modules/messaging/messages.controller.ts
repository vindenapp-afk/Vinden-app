import { Controller, Get, Post, Delete, Param, Query, Body } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { MessageFlowService } from './message-flow.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Principal } from '../../common/guards/auth.guard';
import {
  sendMessageSchema,
  SendMessageInput,
  ListMessagesDto,
  MarkReadDto,
  SyncDto,
  DeleteMessageDto,
  ForwardMessageDto,
  SearchMessagesDto,
} from './schemas/message.schema';

@Controller()
export class MessagesController {
  constructor(private readonly flow: MessageFlowService) {}

  @Post('conversations/:id/messages')
  @RateLimit('messaging')
  async send(
    @CurrentUser() user: Principal,
    @Param('id') conversationId: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: SendMessageInput,
  ) {
    return this.flow.sendMessage(user.userId, conversationId, body);
  }

  @Get('conversations/:id/messages')
  async history(
    @CurrentUser() user: Principal,
    @Param('id') conversationId: string,
    @Query() query: ListMessagesDto,
  ) {
    return this.flow.listMessages(user.userId, conversationId, {
      before: query.before,
      limit: query.limit,
    });
  }

  @Get('conversations/:id/messages/search')
  async search(
    @CurrentUser() user: Principal,
    @Param('id') conversationId: string,
    @Query() query: SearchMessagesDto,
  ) {
    return this.flow.searchMessages(user.userId, conversationId, query.q);
  }

  @Post('conversations/:id/read')
  async markRead(
    @CurrentUser() user: Principal,
    @Param('id') conversationId: string,
    @Body() body: MarkReadDto,
  ) {
    return this.flow.markRead(user.userId, conversationId, body.lastReadMessageId);
  }

  @Get('messages/sync')
  async sync(@CurrentUser() user: Principal, @Query() query: SyncDto) {
    return this.flow.sync(user.userId, { since_id: query.since_id, limit: query.limit });
  }

  @Delete('messages/:id')
  async deleteMessage(
    @CurrentUser() user: Principal,
    @Param('id') messageId: string,
    @Query() query: DeleteMessageDto,
  ) {
    return this.flow.deleteMessage(user.userId, messageId, query.scope);
  }

  @Post('messages/:id/forward')
  @RateLimit('messaging')
  async forward(
    @CurrentUser() user: Principal,
    @Param('id') messageId: string,
    @Body() body: ForwardMessageDto,
  ) {
    return this.flow.forwardMessage(user.userId, messageId, body.targetConversationIds);
  }
}
