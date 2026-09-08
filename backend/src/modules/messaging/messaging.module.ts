import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections';
import { ConversationsController } from './conversations.controller';
import { MessagesController } from './messages.controller';
import { DevicesController } from './devices.controller';
import { MessagingService } from './messaging.service';
import { MessageFlowService } from './message-flow.service';
import { DevicesService } from './devices.service';

/**
 * Stage 4: Messaging & Real-time. 1:1 DMs, group chats (≤100), and community
 * chats over the WS gateway + REST. RealtimeEmitter, EventDispatcher, Prisma,
 * config and the BullMQ queues are all available globally; this module only
 * needs ConnectionsModule for the block-pair checks.
 */
@Module({
  imports: [ConnectionsModule],
  controllers: [ConversationsController, MessagesController, DevicesController],
  providers: [MessagingService, MessageFlowService, DevicesService],
  exports: [MessagingService, MessageFlowService, DevicesService],
})
export class MessagingModule {}
