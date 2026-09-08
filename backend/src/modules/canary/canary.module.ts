import { Module } from '@nestjs/common';
import { CanaryController } from './canary.controller';

@Module({
  controllers: [CanaryController],
})
export class CanaryModule {}
