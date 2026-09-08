import { Global, Module } from '@nestjs/common';
import { RealtimeEmitter } from './realtime-emitter.service';

/**
 * Holds ONLY the RealtimeEmitter, with no imports of its own. Kept separate
 * from RealtimeModule (which imports MessagingModule for the gateway's message
 * handlers) so there's no cycle: MessagingModule → RealtimeEmitter (here),
 * RealtimeModule → MessagingModule. The emitter is a leaf global provider that
 * everyone — messaging, workers, the gateway — can inject.
 */
@Global()
@Module({
  providers: [RealtimeEmitter],
  exports: [RealtimeEmitter],
})
export class RealtimeEmitterModule {}
