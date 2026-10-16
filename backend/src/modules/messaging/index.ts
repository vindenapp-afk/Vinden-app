export { MessagingModule } from './messaging.module';
export { MessagingService } from './messaging.service';
export { MessageFlowService } from './message-flow.service';
export { DevicesService } from './devices.service';
// The socket gateway validates `message:send` with the same schema as REST.
export { sendMessageSchema } from './schemas/message.schema';
