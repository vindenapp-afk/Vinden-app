import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Principal } from '../../common/guards/auth.guard';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { VerificationService } from './verification.service';

/**
 * Vinden V1 — proof-of-work verification surface (behind global auth +
 * onboarding). Manual trigger only (§0-14); 5/day rate class (§0-12).
 */
@ApiTags('verification')
@Controller()
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Post('works/:postId/verification')
  // Re-runnable action, not a creation: the row is upserted per work and the
  // response is the current verification state. Matches the action-POST
  // convention elsewhere (events publish/rsvp, jobs, media presign).
  @HttpCode(200)
  @RateLimit('verification')
  @ApiOperation({
    summary:
      'Request verification of an own work (manual trigger; async pipeline; 409 while processing)',
  })
  request(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.verification.requestVerification(user.userId, postId);
  }

  @Get('works/:postId/verification')
  @ApiOperation({
    summary:
      'Get the verification report (public subset unless owner; scores only when verified)',
  })
  get(@CurrentUser() user: Principal, @Param('postId') postId: string) {
    return this.verification.getVerification(user.userId, postId);
  }
}
