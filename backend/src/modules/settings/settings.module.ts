import { Module } from '@nestjs/common';
import { BlocksController, SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

/**
 * Stage 10: the ACTIVITY_LOG queue registration is gone — it existed only for
 * the mock export enqueue. EventDispatcher + DelayedJobHelper come from the
 * global QueueModule.
 */
@Module({
  controllers: [SettingsController, BlocksController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
