import { Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';

/**
 * Hosts the WS gateway: authenticated sockets, presence, and the notification
 * badge push. RealtimeEmitter lives in infra/realtime (RealtimeEmitterModule).
 */
@Module({
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
