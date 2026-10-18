import { Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';
import { MessagingModule } from '../messaging';

/**
 * Hosts the WS gateway. Imports MessagingModule so the gateway's socket
 * handlers can call MessagingService / MessageFlowService. RealtimeEmitter
 * lives in lib/realtime (RealtimeEmitterModule, import-free) to avoid a cycle
 * (MessagingModule injects the emitter; this module imports MessagingModule).
 */
@Module({
  imports: [MessagingModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
