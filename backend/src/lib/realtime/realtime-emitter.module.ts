import { Global, Module } from '@nestjs/common';
import { RealtimeEmitter } from './realtime-emitter.service';

/**
 * Holds ONLY the RealtimeEmitter, with no imports of its own: infrastructure
 * (Socket.IO server handle + Redis pub/sub), so it lives in lib/ and every
 * feature module — messaging, identity, settings, workers, the gateway —
 * depends on it one way. modules/realtime keeps the gateway, which imports
 * MessagingModule; nothing in lib/ imports a feature module, so no cycle.
 */
@Global()
@Module({
  providers: [RealtimeEmitter],
  exports: [RealtimeEmitter],
})
export class RealtimeEmitterModule {}
