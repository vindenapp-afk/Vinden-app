import { Module } from '@nestjs/common';
import { WorksModule } from '../works';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

/**
 * Vinden V1 — verification bounded context (boundary rules §0). Owns
 * `work_verifications`; reads posts/portfolios/media via Prisma directly but
 * never writes content-owned tables. Imports WorksModule solely for the
 * barrel-exported work-access helper. Prisma + EventDispatcher are global.
 *
 * Exports VerificationService: `getVerificationEmbed` feeds work-card
 * hydration (WS5) through the barrel.
 */
@Module({
  imports: [WorksModule],
  controllers: [VerificationController],
  providers: [VerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
